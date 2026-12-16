import { randomUUID } from 'node:crypto'

import { openWorkerSession } from './driver.js'
import type { DriverOptions, SandboxRunRequest, WorkerSession } from './driver.js'
import { failureFeedback } from './feedback.js'
import type { Feedback } from './feedback.js'
import { messageOf } from './text.js'

/**
 * 规格「worker 生命周期」：每个学员标识一个常驻 worker，不是每次 Run 一个；空闲 60 秒回收，
 * 时长可配；跨 Run 保留构建目录，源码每次重置；保留的产物不跨标识复用。
 *
 * 工单 02 阶段用 `runId` 前缀模拟学员标识：`<学员标识>:<本次 Run 的编号>`，取第一个冒号
 * 之前的部分。池要求 `runId` 必须带这个前缀（缺失或没有正长度前缀会报错），标识只在宿主侧
 * 使用，不进协议。
 *
 * 每个标识独占一个 Execution Sandbox（`openWorkerSession` 起一个容器）。所以「互不可见」
 * 不靠应用层过滤，而是两个容器、两块 tmpfs：一个标识的 `/work` 里没有另一个标识的任何东西。
 */

/** 规格「worker 生命周期」的 60 秒空闲回收。 */
export const DEFAULT_IDLE_RECYCLE_MS = 60_000

/** 从 `runId` 取学员标识：第一个冒号之前的前缀；缺少正长度前缀是调用方的错，直接抛。 */
export function learnerKeyOf(runId: string): string {
  const end = runId.indexOf(':')
  if (end <= 0) {
    throw new Error(`runId 缺少学员标识前缀（应为 <学员标识>:<本次 Run 的编号>）：${runId}`)
  }
  return runId.slice(0, end)
}

export interface WorkerPoolOptions extends DriverOptions {
  /** 空闲回收时长（毫秒）。默认 {@link DEFAULT_IDLE_RECYCLE_MS}（规格的 60 s）。 */
  idleRecycleMs?: number
}

interface PoolEntry {
  session: Promise<WorkerSession>
  active: number
  timer: NodeJS.Timeout | null
}

/** 一次 Run 的结果，连同这次 Run 走的是冷路径还是热路径。 */
export interface WorkerPoolRunInfo {
  feedback: Feedback
  /**
   * `true`：这次 Run 为该学员标识新建了一个 worker（冷路径）；
   * `false`：复用了该标识已经常驻的 worker（热路径）。
   */
  coldStart: boolean
}

function writeToStderr(line: string): void {
  process.stderr.write(`[executor] ${line}\n`)
}

/**
 * 宿主侧的 worker 池：按学员标识复用 `WorkerSession`。
 *
 * `run` 串行地交给该标识的 worker（`WorkerSession.run` 自己也是一问一答的队列）。一个 worker
 * 从它的第一次 `run` 起常驻，最后一次 `run` 结束后 `idleRecycleMs` 没有新活就被删除并关闭。
 * 关闭之后同一个标识的下一次 `run` 会起新的 worker（构建目录随旧 worker 一起消失）。
 */
export class WorkerPool {
  /** 本池容器的唯一 Docker label（`key=value`），宿主侧测试/测量用它从 `docker ps` 过滤本池容器。 */
  readonly containerLabel: string
  private readonly options: WorkerPoolOptions
  private readonly idleRecycleMs: number
  private readonly log: (line: string) => void
  private readonly entries = new Map<string, PoolEntry>()
  private readonly closing = new Set<Promise<void>>()
  private closed = false

  constructor(options: WorkerPoolOptions = {}) {
    const idleRecycleMs = options.idleRecycleMs ?? DEFAULT_IDLE_RECYCLE_MS
    if (!Number.isFinite(idleRecycleMs) || idleRecycleMs <= 0) {
      throw new Error(`idleRecycleMs 必须是正数：${String(options.idleRecycleMs)}`)
    }
    this.containerLabel = options.label ?? `code-learn.executor-pool=${randomUUID()}`
    this.options = { ...options, label: this.containerLabel }
    this.idleRecycleMs = idleRecycleMs
    this.log = options.log ?? writeToStderr
  }

  /** 把这个 Run 交给该学员标识的常驻 worker；容器起不来时按契约返回一份 `test_error`。 */
  async run(request: SandboxRunRequest): Promise<Feedback> {
    return (await this.runWithInfo(request)).feedback
  }

  /**
   * 同 `run`，但把「这次 Run 是否新建了 worker」一起交回。
   *
   * 调用方用它给每次 Run 标注冷/热路径（工单 04 的耗时记录）；`run` 保持原来的返回形状。
   */
  async runWithInfo(request: SandboxRunRequest): Promise<WorkerPoolRunInfo> {
    const runId = request.runId
    if (runId === undefined) {
      throw new Error('WorkerPool.run 需要带学员标识前缀的 runId（<学员标识>:<本次 Run 的编号>）')
    }
    const learner = learnerKeyOf(runId)
    if (this.closed) {
      this.log(`worker 池已经关闭，不能跑 ${runId}`)
      return { feedback: failureFeedback(runId, ''), coldStart: false }
    }

    const { entry, created } = this.entryFor(learner)
    entry.active += 1
    this.clearIdleTimer(entry)
    try {
      let session: WorkerSession
      try {
        session = await entry.session
      } catch (error) {
        this.log(`Execution Sandbox 起不来：${messageOf(error)}`)
        return { feedback: failureFeedback(runId, ''), coldStart: created }
      }
      return { feedback: await session.run({ ...request, runId }), coldStart: created }
    } finally {
      entry.active -= 1
      if (entry.active === 0) this.scheduleIdle(learner, entry)
    }
  }

  /** 关掉所有常驻 worker（测试与进程退出时用）；关闭后这个池不再接新 Run。 */
  async close(): Promise<void> {
    this.closed = true
    const entries = [...this.entries.values()]
    this.entries.clear()
    for (const entry of entries) {
      this.clearIdleTimer(entry)
      this.retire(entry)
    }
    await Promise.all([...this.closing])
  }

  /**
   * 回收这个 Run 所属 Learner 的会话（服务端 30 秒 deadline 到点时用）。
   *
   * 直接把条目从池里摘掉，下一次同一 Learner 的 Run 会起新 worker；旧的 `session.run`
   * 因会话关闭而结束。卡在容器会话里的请求因此不会把后续 Run 永久堵在同一个 worker 后面。
   */
  cancelRun(runId: string): void {
    const learner = learnerKeyOf(runId)
    const entry = this.entries.get(learner)
    if (entry === undefined) return
    this.entries.delete(learner)
    this.clearIdleTimer(entry)
    this.retire(entry)
  }

  private entryFor(learner: string): { entry: PoolEntry; created: boolean } {
    const existing = this.entries.get(learner)
    if (existing !== undefined) return { entry: existing, created: false }

    const pending = openWorkerSession(this.options)
    const entry: PoolEntry = { session: pending, active: 0, timer: null }
    this.entries.set(learner, entry)
    // 起容器失败时把这个条目摘掉，下一次 Run 重试；同一个 Promise 的所有等待者都会拿到这次失败。
    void pending.catch(() => {
      if (this.entries.get(learner) === entry) this.entries.delete(learner)
    })
    return { entry, created: true }
  }

  private scheduleIdle(learner: string, entry: PoolEntry): void {
    if (this.closed || this.entries.get(learner) !== entry || entry.active > 0) return
    this.clearIdleTimer(entry)
    const timer = setTimeout(() => {
      if (this.entries.get(learner) !== entry || entry.active > 0) return
      this.entries.delete(learner)
      this.retire(entry)
    }, this.idleRecycleMs)
    // 池本身不该把 Node 进程吊在事件循环里等这 60 秒。代价是：空闲回收只在宿主进程存活期间
    // 生效（进程没有别的工作就会先退出，容器要靠调用方 close() 收），README 里点名了这条。
    timer.unref()
    entry.timer = timer
  }

  private clearIdleTimer(entry: PoolEntry): void {
    if (entry.timer === null) return
    clearTimeout(entry.timer)
    entry.timer = null
  }

  private retire(entry: PoolEntry): void {
    const promise = this.closeEntry(entry)
    this.closing.add(promise)
    void promise.finally(() => {
      this.closing.delete(promise)
    })
  }

  private async closeEntry(entry: PoolEntry): Promise<void> {
    try {
      const session = await entry.session
      await session.close()
    } catch (error) {
      this.log(`回收 worker 失败：${messageOf(error)}`)
    }
  }
}
