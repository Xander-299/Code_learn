import {
  DEFAULT_IDLE_RECYCLE_MS,
  DEFAULT_IMAGE,
  DEFAULT_RUNTIME,
  WorkerPool,
} from '@code-learn/executor'

import { startRunnerServer } from './server.js'
import { defaultRunnerSocketPath } from './util.js'

/**
 * runner 进程入口。它只启动一个 unix socket 监听，不创建任何 TCP server。
 *
 * 部署时 systemd 以 `runner` 用户、`code-learn` 组启动它，并通过
 * `CODE_LEARN_EXECUTOR_RUNTIME=runsc` 钉住 hosted 档的 gVisor runtime。
 */
const socketPath = defaultRunnerSocketPath()
const runtime = process.env.CODE_LEARN_EXECUTOR_RUNTIME ?? DEFAULT_RUNTIME
const image = process.env.CODE_LEARN_EXECUTOR_IMAGE ?? DEFAULT_IMAGE
const idleRecycleMs = positiveIntegerEnv(
  'CODE_LEARN_IDLE_RECYCLE_MS',
  DEFAULT_IDLE_RECYCLE_MS,
)

if (runtime.trim() === '') throw new Error('CODE_LEARN_EXECUTOR_RUNTIME 不能为空')

const pool = new WorkerPool({ runtime, image, idleRecycleMs })
const runner = await startRunnerServer({
  socketPath,
  pool,
  log: (line) => {
    process.stderr.write(`[runner] ${line}\n`)
  },
})

process.stderr.write(`[runner] unix socket ${runner.address}，runtime=${runtime}，image=${image}\n`)

let stopping = false
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (stopping) return
  stopping = true
  process.stderr.write(`[runner] ${signal}：正在关闭 worker 池\n`)
  try {
    await runner.close()
  } catch (error) {
    process.stderr.write(`[runner] 关闭失败：${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}

process.once('SIGTERM', () => void shutdown('SIGTERM'))
process.once('SIGINT', () => void shutdown('SIGINT'))

function positiveIntegerEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} 必须是正整数：${raw}`)
  }
  return value
}
