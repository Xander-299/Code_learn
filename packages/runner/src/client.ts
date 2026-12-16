import { connect, type Socket } from 'node:net'

import {
  DEFAULT_LIMITS,
  failureFeedback,
  type RunRequest,
  type SandboxRunRequest,
  type WorkerPoolRunInfo,
} from '@code-learn/executor'

import {
  encodeCancelLine,
  encodeRunLine,
  readRunnerReply,
} from './protocol.js'
import type { RunnerPoolPort } from './types.js'
import { errorText } from './util.js'

/** 回一行 **Feedback** 的理论上界远小于这个值；这是坏协议/坏 runner 的防护，不是输出截断。 */
const MAX_REPLY_BYTES = 4 * 1024 * 1024

export interface RunnerPoolOptions {
  /** runner 的 unix socket 绝对路径。 */
  socketPath: string
  /** 建立连接后等一行回复的上限。默认 40 秒（执行器两段预算 30 s + 5 s 之上留余量）。 */
  responseTimeoutMs?: number
  /** 传输层失败的落点；默认打到 stderr。 */
  log?: (line: string) => void
}

/**
 * Web 进程的 `WorkerPoolLike`：把每次 Run 经 **unix socket** 交给另一个进程的 runner。
 *
 * 这里没有任何 Docker、源码、编译器或学员文件的代码路径。连接在每次 Run 时新开，
 * 一行请求、一行回复，然后由两端关闭；取消走另一条短连接，所以长 Run 不会堵住取消。
 */
export class RunnerPool implements RunnerPoolPort {
  private readonly socketPath: string
  private readonly responseTimeoutMs: number
  private readonly log: (line: string) => void
  private readonly sockets = new Set<Socket>()
  private closed = false

  constructor(options: RunnerPoolOptions) {
    this.socketPath = options.socketPath
    this.responseTimeoutMs = options.responseTimeoutMs ?? 40_000
    this.log = options.log ?? ((line) => process.stderr.write(`[server] ${line}\n`))
  }

  async runWithInfo(request: SandboxRunRequest): Promise<WorkerPoolRunInfo> {
    const runId = request.runId
    if (runId === undefined || runId === '') {
      throw new Error('RunnerPool.runWithInfo 需要带学员标识前缀的 runId')
    }
    if (this.closed) {
      return { feedback: failureFeedback(runId, ''), coldStart: false }
    }

    const wire: RunRequest = {
      type: 'run',
      runId,
      source: request.source,
      tests: request.tests ?? null,
      limits: { ...DEFAULT_LIMITS, ...request.limits },
    }
    try {
      const line = await this.exchange(encodeRunLine(wire), this.responseTimeoutMs)
      const reply = readRunnerReply(line, runId)
      if (typeof reply === 'string') throw new Error(reply)
      return reply
    } catch (error) {
      this.log(`向 runner 提交 Run ${runId} 失败：${errorText(error)}`)
      return { feedback: failureFeedback(runId, ''), coldStart: false }
    }
  }

  /**
   * `RunExecutor.cancel` 是同步接口，所以这里发起一条不等待的取消连接。
   * 取消是尽力而为：连接失败只记日志，不能把已经交给请求的 `timeout` 改回去。
   */
  cancelRun(runId: string): void {
    if (this.closed) return
    void this.exchange(encodeCancelLine(runId), 2_000).catch((error: unknown) => {
      this.log(`向 runner 取消 Run ${runId} 失败：${errorText(error)}`)
    })
  }

  async close(): Promise<void> {
    this.closed = true
    for (const socket of this.sockets) socket.destroy()
    this.sockets.clear()
  }

  private exchange(payload: string, timeoutMs: number): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const socket = connect(this.socketPath)
      this.sockets.add(socket)
      let settled = false
      let buffer = ''

      const finish = (error: Error | null, line?: string): void => {
        if (settled) return
        settled = true
        socket.setTimeout(0)
        socket.destroy()
        this.sockets.delete(socket)
        if (error === null) resolve(line ?? '')
        else reject(error)
      }

      socket.setEncoding('utf8')
      socket.setTimeout(timeoutMs, () => {
        finish(new Error(`等 runner 回复超过 ${timeoutMs} ms`))
      })
      socket.on('connect', () => {
        socket.write(payload, (error) => {
          if (error !== null && error !== undefined) finish(error)
        })
      })
      socket.on('data', (chunk: string) => {
        buffer += chunk
        const end = buffer.indexOf('\n')
        if (end >= 0) {
          finish(null, buffer.slice(0, end).replace(/\r$/, ''))
          return
        }
        if (Buffer.byteLength(buffer, 'utf8') > MAX_REPLY_BYTES) {
          finish(new Error(`runner 回复超过 ${MAX_REPLY_BYTES} 字节还没有换行`))
        }
      })
      socket.on('error', (error) => finish(error))
      socket.on('close', () => {
        finish(new Error('runner 在回复一行之前关闭了连接'))
      })
    })
  }
}
