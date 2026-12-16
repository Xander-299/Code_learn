import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Web 与 runner 共用的默认 unix socket 路径；生产单元显式设 `RUNNER_SOCKET`，这里只是缺省。 */
export function defaultRunnerSocketPath(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env.RUNNER_SOCKET ??
    (env.NODE_ENV === 'production'
      ? '/run/code-learn/runner.sock'
      : join(tmpdir(), 'code-learn-runner.sock'))
  )
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
