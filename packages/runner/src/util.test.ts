import { join } from 'node:path'
import { tmpdir } from 'node:os'

import { describe, expect, it } from 'vitest'

import { defaultRunnerSocketPath, isNamedPipePath } from './util.js'

describe('runner 的本地 IPC 地址', () => {
  it('Windows 默认用命名管道，Linux/macOS 默认用绝对 unix socket 路径', () => {
    const windows = defaultRunnerSocketPath({ USERNAME: 'panda' }, 'win32')
    expect(windows).toBe('\\\\.\\pipe\\code-learn-runner-panda')
    expect(isNamedPipePath(windows)).toBe(true)

    const linux = defaultRunnerSocketPath({ NODE_ENV: 'development' }, 'linux')
    expect(linux).toBe(join(tmpdir(), 'code-learn-runner.sock'))
    expect(isNamedPipePath(linux)).toBe(false)
    expect(linux).toMatch(/^\//)
  })

  it('显式 RUNNER_SOCKET 优先于平台缺省', () => {
    expect(defaultRunnerSocketPath({ RUNNER_SOCKET: '/run/custom.sock' }, 'win32')).toBe(
      '/run/custom.sock',
    )
  })
})
