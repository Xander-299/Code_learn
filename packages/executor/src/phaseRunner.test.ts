import { describe, expect, it } from 'vitest'

import { runProcess } from './phaseRunner.js'

const base = {
  cwd: process.cwd(),
  wallClockMs: 5_000,
  cpuBudgetMs: 0,
  outputLimitBytes: 4_096,
}

describe('受限子进程（规格「资源上限」的三条）', () => {
  it('正常退出：stdout / stderr / 退出码原样交回，不置截断', async () => {
    const result = await runProcess('sh', ['-c', 'printf out; printf err >&2; exit 3'], base)

    expect(result.stdout).toBe('out')
    expect(result.stderr).toBe('err')
    expect(result.exitCode).toBe(3)
    expect(result.signalCode).toBeNull()
    expect(result.limit).toBeNull()
    expect(result.spawnError).toBeNull()
    expect(result.truncated).toEqual({ stdout: false, stderr: false })
  })

  it('两条流各自按字节截断，恰好到上限不算截断', async () => {
    const exact = await runProcess(
      process.execPath,
      ['-e', "process.stdout.write('x'.repeat(100)); process.stderr.write('y'.repeat(100))"],
      { ...base, outputLimitBytes: 100 },
    )
    expect(exact.stdout).toHaveLength(100)
    expect(exact.stderr).toHaveLength(100)
    expect(exact.truncated).toEqual({ stdout: false, stderr: false })

    const overflow = await runProcess(
      process.execPath,
      ['-e', "process.stdout.write('a'.repeat(4096)); process.stderr.write('b'.repeat(4096))"],
      { ...base, outputLimitBytes: 100 },
    )
    expect(overflow.stdout).toBe('a'.repeat(100))
    expect(overflow.stderr).toBe('b'.repeat(100))
    expect(overflow.truncated).toEqual({ stdout: true, stderr: true })
  })

  it('墙钟到点先 TERM：正常收到 TERM 的进程很快收场', async () => {
    const result = await runProcess('sh', ['-c', 'sleep 30'], {
      ...base,
      wallClockMs: 100,
      graceMs: 1_000,
    })

    expect(result.limit).toBe('wall_clock')
    expect(result.ms).toBeLessThan(900)
  })

  it('忽略 TERM 的进程在宽限期后被 KILL 收掉', async () => {
    const result = await runProcess('sh', ['-c', 'trap "" TERM; sleep 30'], {
      ...base,
      wallClockMs: 100,
      graceMs: 200,
    })

    expect(result.limit).toBe('wall_clock')
    // 宽限期前不能被 KILL 掉：至少等到 wall + grace 附近才 close。
    expect(result.ms).toBeGreaterThanOrEqual(250)
    expect(result.ms).toBeLessThan(3_000)
  })

  it('CPU 预算到了也收掉（用量来自注入的计数器）', async () => {
    let used = 0
    const result = await runProcess('sh', ['-c', 'sleep 30'], {
      ...base,
      wallClockMs: 5_000,
      cpuBudgetMs: 100,
      graceMs: 100,
      pollIntervalMs: 10,
      // 每读一次就涨 200 ms：基线之后第一次采样就超过 100 ms 预算。
      cpuUsageUsec: () => {
        used += 200_000
        return used
      },
    })

    expect(result.limit).toBe('cpu')
    expect(result.ms).toBeLessThan(2_000)
  })

  it('子进程起不来时通过 spawnError 交回，不抛异常', async () => {
    const result = await runProcess('/no-such-executor-binary', [], {
      ...base,
      wallClockMs: 1_000,
    })

    expect(result.spawnError).not.toBeNull()
    expect(result.limit).toBeNull()
  })

  it('后代攥着管道时，直接子进程退出后仍按时收尾（不等 close）', async () => {
    const started = Date.now()
    const result = await runProcess('sh', ['-c', 'sleep 5 & exit 0'], {
      ...base,
      wallClockMs: 5_000,
    })

    expect(result.limit).toBeNull()
    expect(result.exitCode).toBe(0)
    expect(Date.now() - started).toBeLessThan(3_000)
  })

  it('exit 前写出的内容仍保留：后代攥着管道也一样', async () => {
    const started = Date.now()
    const result = await runProcess('sh', ['-c', 'printf marker; sleep 5 & exit 0'], {
      ...base,
      wallClockMs: 5_000,
    })

    expect(result.stdout).toBe('marker')
    expect(result.exitCode).toBe(0)
    expect(result.limit).toBeNull()
    expect(Date.now() - started).toBeLessThan(3_000)
  })
})
