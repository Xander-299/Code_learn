import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Windows 的本地 IPC 是命名管道（`\\.\pipe\name`），不是文件系统路径。 */
export function isNamedPipePath(path: string): boolean {
  return /^\\\\[?.]\\pipe\\/.test(path)
}

/**
 * Web 与 runner 共用的默认 IPC 地址。Linux/macOS 用 unix socket；Windows 用命名管道，
 * 因为 `net.listen('C:\\...\\x.sock')` 在 Windows 上会 EACCES。生产 systemd 单元显式设
 * `RUNNER_SOCKET=/run/code-learn/runner.sock`，这里只是缺省。
 */
export function defaultRunnerSocketPath(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  if (env.RUNNER_SOCKET !== undefined) return env.RUNNER_SOCKET
  if (platform === 'win32') {
    const user = (env.USERNAME ?? 'local').replace(/[^A-Za-z0-9_.-]/g, '_')
    return `\\\\.\\pipe\\code-learn-runner-${user}`
  }
  return env.NODE_ENV === 'production'
    ? '/run/code-learn/runner.sock'
    : join(tmpdir(), 'code-learn-runner.sock')
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
