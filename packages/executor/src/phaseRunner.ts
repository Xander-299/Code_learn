import { spawn } from 'node:child_process'
import type { ChildProcessByStdio } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { Readable } from 'node:stream'

import { TERM_GRACE_MS } from './budgets.js'
import type { Truncation } from './feedback.js'
import { LibtestOutputText } from './libtestOutput.js'
import { messageOf } from './text.js'

/**
 * 跑一个子进程，并把规格「资源上限」的三件事一起施加：
 *
 * - **墙钟**（`wallClockMs`）：到点给整个进程组发 `SIGTERM`，宽限期后再发 `SIGKILL`；
 * - **CPU**（`cpuBudgetMs`）：读 `/sys/fs/cgroup/cpu.stat` 的 `usage_usec` 增量，到预算就同样收掉；
 * - **单流输出**（`outputLimitBytes`）：每条流各自按**字节**截断，超出就把那一位截断标记置位。
 *
 * 超时以后仍把管道里剩下的数据读完再交回——否则子进程会卡在写管道上，而「保留已捕获的输出」
 * 也就无从谈起。但**不能等 `close` 才收尾**：`close` 要等所有 stdio 关闭，逃出进程组
 * （`setsid`）的后代只要还攥着管道就会把调用方挂住；所以直接子进程 `exit` 之后最多再等
 * `PIPE_DRAIN_AFTER_EXIT_MS` 就交出结果。
 */

export type ProcessLimit = 'wall_clock' | 'cpu'

/** 直接子进程退出后再等这么久让管道里的数据排空；过了就收尾（防止被后代攥住管道挂死）。 */
const PIPE_DRAIN_AFTER_EXIT_MS = 500

/** 一次受限子进程运行的结果。`limit` 非 null 表示它是被哪条预算收掉的。 */
export interface ProcessResult {
  stdout: string
  stderr: string
  truncated: Truncation
  exitCode: number | null
  signalCode: string | null
  ms: number
  limit: ProcessLimit | null
  /** 子进程压根没起来（`ENOENT` 之类）时的原因；正常退出/被杀时为 null。 */
  spawnError: string | null
}

export interface ProcessOptions {
  cwd: string
  /** 墙钟预算（毫秒）。 */
  wallClockMs: number
  /** CPU 预算（毫秒）；0 表示不施加（例如读工具链版本那种瞬时命令）。 */
  cpuBudgetMs: number
  /** 单流输出上限（字节）。 */
  outputLimitBytes: number
  /**
   * 运行阶段 stdout 按 libtest 输出做骨架保真收集：骨架全保留，学员段体与 panic 各有
   * `limitBytes` 上限。不给就用普通的 `BoundedText`（编译阶段与读工具链版本）。
   */
  libtestOutputLimitBytes?: number
  /** `SIGTERM` 到 `SIGKILL` 的宽限期；默认规格值。测试可覆盖。 */
  graceMs?: number
  /** CPU 采样间隔；默认 100 ms。测试可覆盖。 */
  pollIntervalMs?: number
  /** CPU 用量读取（微秒）；默认读本容器的 cgroup。测试可注入。 */
  cpuUsageUsec?: () => number | null
}

/** 读本容器的 CPU 累计用量（微秒）；读不到返回 null（此时只施加墙钟）。 */
export function readCgroupCpuUsec(): number | null {
  try {
    const text = readFileSync('/sys/fs/cgroup/cpu.stat', 'utf8')
    const match = /^usage_usec\s+(\d+)$/m.exec(text)
    return match === null ? null : Number(match[1])
  } catch {
    return null
  }
}

/**
 * 跑一个子进程并施加预算。不会 reject：子进程起不来也通过 `spawnError` 如实交回，
 * 由调用方决定落什么状态。
 */
export function runProcess(
  file: string,
  args: readonly string[],
  options: ProcessOptions,
): Promise<ProcessResult> {
  return new Promise<ProcessResult>((resolve) => {
    const started = performance.now()
    let finished = false
    let decided: ProcessLimit | null = null
    let child: ChildProcessByStdio<null, Readable, Readable> | undefined
    // 定时器放进一个对象：`finish` 可能早于某个定时器建立（例如 spawn 同步抛错）就要收尾。
    const timers: {
      wall?: NodeJS.Timeout
      kill?: NodeJS.Timeout
      poll?: NodeJS.Timeout
      drain?: NodeJS.Timeout
    } = {}

    const finish = (
      stdout: string,
      stderr: string,
      truncated: Truncation,
      exitCode: number | null,
      signalCode: string | null,
      spawnError: string | null,
    ): void => {
      if (finished) return
      finished = true
      if (timers.wall !== undefined) clearTimeout(timers.wall)
      if (timers.kill !== undefined) clearTimeout(timers.kill)
      if (timers.poll !== undefined) clearInterval(timers.poll)
      if (timers.drain !== undefined) clearTimeout(timers.drain)
      // 放开管道，不让逃出进程组的后代继续把我们的流挂住。
      child?.stdout.destroy()
      child?.stderr.destroy()
      resolve({
        stdout,
        stderr,
        truncated,
        exitCode,
        signalCode,
        ms: Math.round(performance.now() - started),
        limit: decided,
        spawnError,
      })
    }

    try {
      child = spawn(file, [...args], {
        cwd: options.cwd,
        // 自己一组的进程组：到点时 `kill(-pid)` 才能把 cargo 与它拉起的 rustc / 测试进程一起收掉。
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish('', '', { stdout: false, stderr: false }, null, null, messageOf(error))
      return
    }
    if (child === undefined) {
      finish('', '', { stdout: false, stderr: false }, null, null, 'spawn 没有返回子进程')
      return
    }
    const proc = child

    const out =
      options.libtestOutputLimitBytes !== undefined &&
      options.libtestOutputLimitBytes > 0
        ? new LibtestOutputText(options.libtestOutputLimitBytes)
        : new BoundedText(options.outputLimitBytes)
    const err = new BoundedText(options.outputLimitBytes)

    const signalGroup = (signal: NodeJS.Signals): void => {
      const pid = child?.pid
      if (pid === undefined || pid <= 0) return
      try {
        // 负数 pid 是「整组」。
        process.kill(-pid, signal)
      } catch {
        // 组已经没了：没什么可收的。
      }
    }

    const decide = (limit: ProcessLimit): void => {
      if (decided !== null) return
      decided = limit
      signalGroup('SIGTERM')
      timers.kill = setTimeout(() => signalGroup('SIGKILL'), options.graceMs ?? TERM_GRACE_MS)
    }

    proc.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    proc.stderr.on('data', (chunk: Buffer) => err.push(chunk))

    timers.wall = setTimeout(() => decide('wall_clock'), options.wallClockMs)

    if (options.cpuBudgetMs > 0) {
      const cpuUsage = options.cpuUsageUsec ?? readCgroupCpuUsec
      const baseline = cpuUsage()
      if (baseline !== null) {
        timers.poll = setInterval(() => {
          const now = cpuUsage()
          if (now === null) return
          if (now - baseline >= options.cpuBudgetMs * 1000) decide('cpu')
        }, options.pollIntervalMs ?? 100)
      }
    }

    proc.on('error', (error: Error) => {
      finish(
        out.text(),
        err.text(),
        { stdout: out.truncated, stderr: err.truncated },
        null,
        null,
        error.message,
      )
    })

    // `close` 可能在 `exit` 之后迟迟不来（后代攥着管道）；`exit` 后最多再等一小段就收尾。
    proc.on('exit', (code: number | null, signal: NodeJS.Signals | null) => {
      if (finished) return
      if (decided !== null) signalGroup('SIGKILL')
      if (timers.drain !== undefined) return
      timers.drain = setTimeout(() => {
        finish(
          out.text(),
          err.text(),
          { stdout: out.truncated, stderr: err.truncated },
          code,
          signal,
          null,
        )
      }, PIPE_DRAIN_AFTER_EXIT_MS)
    })

    proc.on('close', (code: number | null, signal: NodeJS.Signals | null) => {
      finish(
        out.text(),
        err.text(),
        { stdout: out.truncated, stderr: err.truncated },
        code,
        signal,
        null,
      )
    })
  })
}

/**
 * 一条流的按字节收集器：只留前 `limit` 个字节，后面的直接丢掉（但管道继续被读，免得子进程堵住）。
 * 被截断的那一位记下来，交回给 `truncated`。
 */
class BoundedText {
  private readonly chunks: Buffer[] = []
  private kept = 0
  private overflow = false

  constructor(private readonly limitBytes: number) {}

  push(chunk: Buffer): void {
    if (chunk.length === 0) return
    if (this.kept >= this.limitBytes) {
      this.overflow = true
      return
    }
    const room = this.limitBytes - this.kept
    if (chunk.length > room) {
      this.chunks.push(Buffer.from(chunk.subarray(0, room)))
      this.kept += room
      this.overflow = true
      return
    }
    this.chunks.push(chunk)
    this.kept += chunk.length
  }

  get truncated(): boolean {
    return this.overflow
  }

  text(): string {
    return Buffer.concat(this.chunks).toString('utf8')
  }
}
