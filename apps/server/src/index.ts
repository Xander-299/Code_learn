import { resolve } from 'node:path'

import { RunnerPool, defaultRunnerSocketPath } from '@code-learn/runner'

import { buildApp } from './app.js'

const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? '127.0.0.1'
// Web 进程只在 unix socket 上找 runner；它自己不构造 WorkerPool、也不执行学员代码。
const runnerSocket = defaultRunnerSocketPath()
// NODE_ENV=production 时缺省相对 process.cwd()；systemd 单元同时显式设了 WorkingDirectory
// 与 WEB_ROOT，所以真机不依赖这个 cwd 约定（infra/hosted/README.md 也写明）。
const webRoot =
  process.env.WEB_ROOT ??
  (process.env.NODE_ENV === 'production' ? resolve(process.cwd(), 'apps/web/dist') : undefined)

const app = buildApp({
  logger: true,
  realExecutor: {
    pool: new RunnerPool({ socketPath: runnerSocket }),
  },
  ...(webRoot === undefined ? {} : { webRoot }),
})

try {
  await app.listen({ port, host })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
