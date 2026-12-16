import {
  chmodSync,
  lstatSync,
  mkdirSync,
  statSync,
  unlinkSync,
} from 'node:fs'
import { unlink } from 'node:fs/promises'
import { createServer, type Server, type Socket } from 'node:net'
import { dirname, isAbsolute } from 'node:path'

import {
  failureFeedback,
  type Feedback,
} from '@code-learn/executor'

import type { RunnerPoolPort } from './types.js'
import {
  encodeCancelReplyLine,
  encodeErrorLine,
  encodeResultLine,
  MAX_RUNNER_LINE_BYTES,
  readRunnerRequest,
} from './protocol.js'
import { errorText, isNamedPipePath } from './util.js'

export interface RunnerServerOptions {
  /** Linux/macOS：以 `/` 开头的 unix socket；Windows：`\\.\pipe\…` 命名管道。 */
  socketPath: string
  pool: RunnerPoolPort
  /** 一行失败原因的落点。不要传学员源码。默认不记。 */
  log?: (line: string) => void
  /** 还没到达的 Run 先被取消时，记住取消多久（毫秒）。 */
  pendingCancelTtlMs?: number
  /** 单行消息上限（字节）。默认 {@link MAX_RUNNER_LINE_BYTES}。 */
  maxLineBytes?: number
  /** 尚未到达的 runId 的取消记录上限；防止只有组内权限的调用方堆 timer。 */
  maxPendingCancels?: number
}

export interface RunnerServer {
  readonly socketPath: string
  /** 与 net.Server.address() 一致：unix socket 路径或命名管道名，绝不会是 `{ port }`。 */
  readonly address: string
  close(): Promise<void>
}

const DEFAULT_PENDING_CANCEL_TTL_MS = 30_000
const DEFAULT_MAX_PENDING_CANCELS = 1_024

/**
 * 起 runner 的本机服务：**只** `listen` 一个本地 IPC（Linux/macOS unix socket，Windows 命名
 * 管道），没有 TCP 端口。
 *
 * 每条连接只处理一行：`run` 把执行器池的结果原样写回，`cancel` 转给池。连接由调用方
 * 用完即关，runner 在每个回复后也会 end，避免跑偏的客户端长期占着 socket。
 */
export async function startRunnerServer(options: RunnerServerOptions): Promise<RunnerServer> {
  const namedPipe = process.platform === 'win32'
  if (namedPipe) {
    if (!isNamedPipePath(options.socketPath)) {
      throw new Error(`Windows 上的 runner 需要命名管道（\\\\.\\pipe\\…）：${options.socketPath}`)
    }
  } else if (!isAbsolute(options.socketPath)) {
    throw new Error(`runner socket 路径必须是绝对路径：${options.socketPath}`)
  }
  const socketPath = options.socketPath
  const log = options.log ?? (() => undefined)
  const maxLineBytes = options.maxLineBytes ?? MAX_RUNNER_LINE_BYTES
  const pendingTtl = options.pendingCancelTtlMs ?? DEFAULT_PENDING_CANCEL_TTL_MS
  const maxPendingCancels = options.maxPendingCancels ?? DEFAULT_MAX_PENDING_CANCELS
  if (!Number.isSafeInteger(maxPendingCancels) || maxPendingCancels <= 0) {
    throw new Error(`maxPendingCancels 必须是正整数：${String(options.maxPendingCancels)}`)
  }
  const pendingCancels = new Map<string, NodeJS.Timeout>()
  const activeRuns = new Set<string>()
  const sockets = new Set<Socket>()
  let closing = false

  if (!namedPipe) {
    mkdirSync(dirname(socketPath), { recursive: true })
    removeStaleSocket(socketPath)
  }

  const server: Server = createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => undefined)
    let buffer = ''
    let handled = false

    const reject = (message: string): void => {
      if (handled) return
      handled = true
      socket.end(encodeErrorLine(message))
    }

    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      if (handled) return
      buffer += chunk
      const end = buffer.indexOf('\n')
      if (end < 0) {
        if (Buffer.byteLength(buffer, 'utf8') > maxLineBytes) {
          reject(`一行消息超过 ${maxLineBytes} 字节`)
        }
        return
      }
      const line = buffer.slice(0, end).replace(/\r$/, '')
      buffer = ''
      if (Buffer.byteLength(line, 'utf8') > maxLineBytes) {
        reject(`一行消息超过 ${maxLineBytes} 字节`)
        return
      }
      handled = true
      socket.pause()
      void handleLine(line, socket)
    })
  })

  const send = (socket: Socket, line: string): void => {
    if (socket.destroyed || !socket.writable) return
    socket.end(line)
  }

  const handleLine = async (line: string, socket: Socket): Promise<void> => {
    const message = readRunnerRequest(line)
    if (typeof message === 'string') {
      send(socket, encodeErrorLine(message))
      return
    }

    if (message.type === 'cancel') {
      if (
        !activeRuns.has(message.runId) &&
        !pendingCancels.has(message.runId) &&
        pendingCancels.size >= maxPendingCancels
      ) {
        send(socket, encodeErrorLine(`待处理取消已达上限 ${maxPendingCancels}`))
        return
      }
      cancel(message.runId)
      send(socket, encodeCancelReplyLine(message.runId))
      return
    }

    const runId = message.runId
    if (pendingCancels.delete(runId)) {
      // 取消先到、run 后到：不启动沙箱，回一份 test_error 占位。Web 侧已把这次 Run
      // 记成 timeout，忽略这份迟到的结果；这里不留给池一个已经取消的 runId 去新建 worker。
      send(socket, encodeResultLine(failureFeedback(runId, ''), false))
      return
    }

    activeRuns.add(runId)
    let feedback: Feedback
    let coldStart = false
    try {
      const result = await options.pool.runWithInfo({
        runId,
        source: message.source,
        tests: message.tests,
        limits: message.limits,
      })
      feedback = result.feedback
      coldStart = result.coldStart
    } catch (error) {
      log(`Run ${runId} 失败：${errorText(error)}`)
      feedback = failureFeedback(runId, '')
    } finally {
      activeRuns.delete(runId)
    }
    send(socket, encodeResultLine(feedback, coldStart))
  }

  const cancel = (runId: string): void => {
    if (activeRuns.has(runId)) {
      try {
        options.pool.cancelRun(runId)
      } catch (error) {
        log(`取消 Run ${runId} 失败：${errorText(error)}`)
      }
      return
    }
    const previous = pendingCancels.get(runId)
    if (previous !== undefined) clearTimeout(previous)
    const timer = setTimeout(() => {
      pendingCancels.delete(runId)
    }, pendingTtl)
    timer.unref()
    pendingCancels.set(runId, timer)
  }

  try {
    await listen(server, socketPath)
  } catch (error) {
    server.close()
    throw error
  }
  const socketIdentity = namedPipe ? null : statSync(socketPath)
  if (!namedPipe) chmodSync(socketPath, 0o660)
  const address = server.address()
  if (typeof address !== 'string') {
    server.close()
    await unlink(socketPath).catch(() => undefined)
    throw new Error('runner 监听的不是 unix socket')
  }

  let closePromise: Promise<void> | null = null
  return {
    socketPath,
    address,
    close(): Promise<void> {
      closePromise ??= (async () => {
        if (closing) return
        closing = true
        for (const timer of pendingCancels.values()) clearTimeout(timer)
        pendingCancels.clear()
        for (const socket of sockets) socket.destroy()
        await new Promise<void>((resolve) => {
          server.close(() => resolve())
        })
        await options.pool.close()
        if (socketIdentity !== null) {
          // 只删自己创建的那个 socket。测试/重启时可能有新进程已经接管同名路径；
          // inode 不同就不是我们的，不能把它 unlink 掉。命名管道由 Node 在 close 时清理。
          try {
            const current = lstatSync(socketPath)
            if (
              current.isSocket() &&
              current.ino === socketIdentity.ino &&
              current.dev === socketIdentity.dev
            ) {
              await unlink(socketPath)
            }
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
          }
        }
      })()
      return closePromise
    },
  }
}

function listen(server: Server, socketPath: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const onError = (error: Error): void => {
      server.removeListener('listening', onListening)
      reject(error)
    }
    const onListening = (): void => {
      server.removeListener('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    // net.Server.listen(path) 在 Linux/macOS 是 AF_UNIX socket，在 Windows 是命名管道；
    // 这里没有 host/port 参数。
    server.listen(socketPath)
  })
}

/**
 * systemd 重启进程时，上一次崩溃留下的套接字文件会让 listen 抛 EADDRINUSE。
 * 只删除已经确认是 socket 的条目；同名普通文件可能是配置错了，绝不顺手覆盖。
 */
function removeStaleSocket(socketPath: string): void {
  try {
    const stat = lstatSync(socketPath)
    if (!stat.isSocket()) {
      throw new Error(`runner socket 路径已被非 socket 文件占用：${socketPath}`)
    }
    unlinkSync(socketPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}
