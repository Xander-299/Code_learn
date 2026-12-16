import { emptyFeedback, type Feedback } from './contract.js'

/** 规格：限流按 `learnerId` 每分钟 10 次。 */
export const DEFAULT_RUNS_PER_WINDOW = 10

/** 限流窗口。 */
export const DEFAULT_RATE_WINDOW_MS = 60_000

/** 单次同步 Run 的服务端总时限：排队与执行都算在内（`docs/spec.md` §2 / §5.2）。 */
export const DEFAULT_RUN_DEADLINE_MS = 30_000

/** 全局同时执行的 Run 数。一个 `learnerId` 最多占一个槽位，其余槽位留给其他 Learner。 */
export const DEFAULT_MAX_CONCURRENT_RUNS = 2

/** 单个 `learnerId` 同时最多占用的执行槽位。 */
export const DEFAULT_MAX_CONCURRENT_RUNS_PER_LEARNER = 1

export interface RunAdmissionOptions {
  /** 每个限流窗口内允许开始的 Run 数。默认 10。 */
  maxRunsPerWindow?: number
  /** 限流窗口（毫秒）。默认 60 秒。 */
  rateWindowMs?: number
  /** 从路由收到请求到交出 Feedback 的总时限（毫秒）。默认 30 秒。 */
  deadlineMs?: number
  /** 全局同时执行的 Run 上限。默认 2。 */
  maxConcurrent?: number
  /** 单个 `learnerId` 同时占用的执行槽位上限。默认 1。 */
  maxConcurrentPerLearner?: number
  /** 时钟；测试可注入。默认 `Date.now`。 */
  now?: () => number
  /** 取消执行时的失败落点（取消本身已在超时后发生，不能改变超时结果）。 */
  log?: (line: string) => void
}

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterMs: number }

export interface ScheduledRun {
  runId: string
  learnerId: string
  /** 路由收到合法请求的时刻；不传时取进入队列时的时钟。deadline 从这里算起。 */
  startedAt?: number
  execute: () => Promise<Feedback>
  /** 到点后尽力取消底层 worker；返回的 Promise 不阻塞超时响应。 */
  cancel?: () => void | Promise<void>
}

type JobState = 'queued' | 'running' | 'done'

interface Job {
  runId: string
  learnerId: string
  startedAt: number
  deadlineAt: number
  execute: () => Promise<Feedback>
  cancel?: () => void | Promise<void>
  state: JobState
  timer: NodeJS.Timeout | null
  resolve: (feedback: Feedback) => void
  reject: (reason: unknown) => void
}

function positiveInteger(value: number | undefined, fallback: number, name: string): number {
  const result = value ?? fallback
  if (!Number.isSafeInteger(result) || result <= 0) {
    throw new Error(`${name} 必须是正整数：${String(value)}`)
  }
  return result
}

function writeToStderr(line: string): void {
  process.stderr.write(`[server] ${line}\n`)
}

/**
 * `/api/run` 准入控制：按 `learnerId` 限流，并给排队的 Run 一个有界执行槽位。
 *
 * - 限流只保留匿名标识在滑动窗口内的开始时间，不保存代码、进度或其他用户记录；
 * - 超额请求由路由交回 `quota` Feedback，浏览器负责保留这次点击并重试；
 * - 执行槽位全局有上限，单 Learner 另有一份上限；队列扫描跳过已达到单 Learner 上限的请求，
 *   所以一个 Learner 的积压不能占满全部槽位；
 * - 从请求到达到交出结果只有一个 deadline。排队或执行到点都返回完整 `timeout` Feedback，
 *   执行中的底层 worker 会被尽力取消。
 */
export class RunAdmission {
  private readonly maxRunsPerWindow: number
  private readonly rateWindowMs: number
  private readonly deadlineMs: number
  private readonly maxConcurrent: number
  private readonly maxConcurrentPerLearner: number
  private readonly now: () => number
  private readonly log: (line: string) => void
  private readonly startsByLearner = new Map<string, number[]>()
  private readonly activeByLearner = new Map<string, number>()
  private readonly queue: Job[] = []
  private active = 0
  private nextSweepAt = 0

  constructor(options: RunAdmissionOptions = {}) {
    this.maxRunsPerWindow = positiveInteger(
      options.maxRunsPerWindow,
      DEFAULT_RUNS_PER_WINDOW,
      'maxRunsPerWindow',
    )
    this.rateWindowMs = positiveInteger(
      options.rateWindowMs,
      DEFAULT_RATE_WINDOW_MS,
      'rateWindowMs',
    )
    this.deadlineMs = positiveInteger(options.deadlineMs, DEFAULT_RUN_DEADLINE_MS, 'deadlineMs')
    this.maxConcurrent = positiveInteger(
      options.maxConcurrent,
      DEFAULT_MAX_CONCURRENT_RUNS,
      'maxConcurrent',
    )
    this.maxConcurrentPerLearner = positiveInteger(
      options.maxConcurrentPerLearner,
      DEFAULT_MAX_CONCURRENT_RUNS_PER_LEARNER,
      'maxConcurrentPerLearner',
    )
    this.now = options.now ?? Date.now
    this.log = options.log ?? writeToStderr
  }

  /**
   * 记一次限额内的运行开始；窗口已满时不记入，并返回距最早一次记录过期的时间。
   *
   * 被限流的请求不会延长窗口，所以浏览器按 `retryAfterMs` 重试时一定能等到一个槽位。
   */
  consumeRateLimit(learnerId: string): RateLimitDecision {
    const now = this.now()
    if (now >= this.nextSweepAt) {
      this.sweep(now)
      this.nextSweepAt = now + this.rateWindowMs
    }

    const cutoff = now - this.rateWindowMs
    const recent = (this.startsByLearner.get(learnerId) ?? []).filter((at) => at > cutoff)
    if (recent.length >= this.maxRunsPerWindow) {
      this.startsByLearner.set(learnerId, recent)
      const oldest = recent[0] ?? now
      return { allowed: false, retryAfterMs: Math.max(1, oldest + this.rateWindowMs - now) }
    }

    recent.push(now)
    this.startsByLearner.set(learnerId, recent)
    return { allowed: true }
  }

  /**
   * 在全局/单 Learner 并发上限与 deadline 下执行一次 Run。
   *
   * 队列按到达顺序扫描，但跳过该 Learner 已经有槽位的请求；因此一个 Learner 持续发请求时，
   * 其他 Learner 仍能使用剩余槽位。到点时，排队中的请求不调用执行器；执行中的请求先返回
   * `timeout`，再尽力取消底层 worker。
   */
  execute(request: ScheduledRun): Promise<Feedback> {
    return new Promise<Feedback>((resolve, reject) => {
      const startedAt = request.startedAt ?? this.now()
      const job: Job = {
        runId: request.runId,
        learnerId: request.learnerId,
        startedAt,
        deadlineAt: startedAt + this.deadlineMs,
        execute: request.execute,
        ...(request.cancel === undefined ? {} : { cancel: request.cancel }),
        state: 'queued',
        timer: null,
        resolve,
        reject,
      }
      this.queue.push(job)
      const delay = Math.max(0, job.deadlineAt - this.now())
      job.timer = setTimeout(() => this.expire(job), delay)
      this.pump()
    })
  }

  private sweep(now: number): void {
    const cutoff = now - this.rateWindowMs
    for (const [learnerId, starts] of this.startsByLearner) {
      const recent = starts.filter((at) => at > cutoff)
      if (recent.length === 0) this.startsByLearner.delete(learnerId)
      else this.startsByLearner.set(learnerId, recent)
    }
  }

  private pump(): void {
    while (this.active < this.maxConcurrent) {
      const now = this.now()
      const index = this.queue.findIndex(
        (job) =>
          job.state === 'queued' &&
          (this.activeByLearner.get(job.learnerId) ?? 0) < this.maxConcurrentPerLearner,
      )
      if (index < 0) return
      const [job] = this.queue.splice(index, 1)
      if (job === undefined) return
      if (job.deadlineAt <= now) {
        // 腾出槽位时已经到点的排队者不能开始执行；直接按超时收尾。
        this.expire(job)
        continue
      }
      this.start(job)
    }
  }

  private start(job: Job): void {
    job.state = 'running'
    this.active += 1
    this.activeByLearner.set(job.learnerId, (this.activeByLearner.get(job.learnerId) ?? 0) + 1)

    void Promise.resolve()
      .then(job.execute)
      .then(
        (feedback) => {
          if (job.state !== 'running') return
          this.release(job)
          this.pump()
          job.resolve(feedback)
        },
        (error: unknown) => {
          if (job.state !== 'running') return
          this.release(job)
          this.pump()
          job.reject(error)
        },
      )
  }

  private expire(job: Job): void {
    if (job.state === 'done') return
    if (job.state === 'queued') {
      const index = this.queue.indexOf(job)
      if (index >= 0) this.queue.splice(index, 1)
      job.state = 'done'
      if (job.timer !== null) clearTimeout(job.timer)
      job.resolve(emptyFeedback(job.runId, 'timeout', { durationMs: this.now() - job.startedAt }))
      return
    }

    this.release(job)
    this.pump()
    if (job.cancel !== undefined) {
      try {
        void Promise.resolve(job.cancel()).catch((error: unknown) => {
          this.log(
            `超时后取消 Run ${job.runId} 失败：${
              error instanceof Error ? error.message : String(error)
            }`,
          )
        })
      } catch (error) {
        this.log(
          `超时后取消 Run ${job.runId} 失败：${
            error instanceof Error ? error.message : String(error)
          }`,
        )
      }
    }
    job.resolve(emptyFeedback(job.runId, 'timeout', { durationMs: this.now() - job.startedAt }))
  }

  private release(job: Job): void {
    if (job.timer !== null) clearTimeout(job.timer)
    job.state = 'done'
    this.active -= 1
    const remaining = (this.activeByLearner.get(job.learnerId) ?? 1) - 1
    if (remaining <= 0) this.activeByLearner.delete(job.learnerId)
    else this.activeByLearner.set(job.learnerId, remaining)
  }
}
