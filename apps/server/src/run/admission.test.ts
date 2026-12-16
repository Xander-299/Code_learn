import { describe, expect, it, vi } from 'vitest'

import { RunAdmission } from './admission.js'
import type { Feedback } from './contract.js'

function passed(runId: string): Feedback {
  return {
    runId,
    status: 'passed',
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    durationMs: 1,
    toolchain: 'rustc 1.83.0',
  }
}

describe('RunAdmission', () => {
  it('默认每匿名标识每分钟 10 次：第 11 次在窗口内被限流，窗口到点恢复，被拒尝试不延长窗口', () => {
    let now = 1_000
    const admission = new RunAdmission({ now: () => now })

    for (let index = 0; index < 10; index += 1) {
      expect(admission.consumeRateLimit('learner-a')).toEqual({ allowed: true })
    }

    now += 5_000
    const denied = admission.consumeRateLimit('learner-a')
    expect(denied).toEqual({ allowed: false, retryAfterMs: 55_000 })
    expect(admission.consumeRateLimit('learner-a')).toEqual({
      allowed: false,
      retryAfterMs: 55_000,
    })
    expect(admission.consumeRateLimit('learner-b')).toEqual({ allowed: true })

    now += 54_999
    expect(admission.consumeRateLimit('learner-a')).toEqual({ allowed: false, retryAfterMs: 1 })

    now += 1
    expect(admission.consumeRateLimit('learner-a')).toEqual({ allowed: true })
  })

  it('默认全局 2 个槽、单 Learner 最多 1 个：积压不挤掉另一个 Learner 的 Feedback', async () => {
    const admission = new RunAdmission({ deadlineMs: 5_000 })
    const started: string[] = []
    const releases = new Map<string, Array<() => void>>()

    function task(runId: string, learnerId: string): Promise<Feedback> {
      return new Promise<Feedback>((resolve) => {
        started.push(runId)
        const list = releases.get(learnerId) ?? []
        list.push(() => resolve(passed(runId)))
        releases.set(learnerId, list)
      })
    }

    const a1 = admission.execute({ runId: 'a1', learnerId: 'stress', execute: () => task('a1', 'stress') })
    const a2 = admission.execute({ runId: 'a2', learnerId: 'stress', execute: () => task('a2', 'stress') })
    const a3 = admission.execute({ runId: 'a3', learnerId: 'stress', execute: () => task('a3', 'stress') })
    const b = admission.execute({ runId: 'b1', learnerId: 'calm', execute: () => task('b1', 'calm') })

    await vi.waitFor(() => {
      expect(started).toContain('a1')
      expect(started).toContain('b1')
    })
    expect(started).toEqual(['a1', 'b1'])
    expect(started).not.toContain('a2')

    releases.get('calm')?.shift()?.()
    expect((await b).status).toBe('passed')
    expect(started).not.toContain('a2')

    releases.get('stress')?.shift()?.()
    expect((await a1).status).toBe('passed')
    await vi.waitFor(() => expect(started).toContain('a2'))
    expect(started).not.toContain('a3')

    releases.get('stress')?.shift()?.()
    expect((await a2).status).toBe('passed')
    await vi.waitFor(() => expect(started).toContain('a3'))
    releases.get('stress')?.shift()?.()
    expect((await a3).status).toBe('passed')
  })

  it('默认总时限 30 秒：到点前仍挂起，满 30 秒返回 timeout 并取消 worker', async () => {
    vi.useFakeTimers()
    try {
      const cancelled: string[] = []
      let settled: Feedback | null = null
      const pending = new RunAdmission()
        .execute({
          runId: 'stuck',
          learnerId: 'learner-a',
          execute: () => new Promise<Feedback>(() => {}),
          cancel: () => {
            cancelled.push('stuck')
          },
        })
        .then((feedback) => {
          settled = feedback
          return feedback
        })

      await vi.advanceTimersByTimeAsync(29_999)
      expect(settled).toBeNull()
      expect(cancelled).toEqual([])

      await vi.advanceTimersByTimeAsync(1)
      expect(await pending).toMatchObject({ status: 'timeout', durationMs: 30_000 })
      expect(settled).not.toBeNull()
      expect(cancelled).toEqual(['stuck'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('排队与执行共用同一个 deadline；执行中到点先返回 timeout 再取消 worker', async () => {
    const cancelled: string[] = []
    const admission = new RunAdmission({ deadlineMs: 30 })
    const started = Date.now()
    const feedback = await admission.execute({
      runId: 'stuck',
      learnerId: 'learner-a',
      execute: () => new Promise<Feedback>(() => {}),
      cancel: () => {
        cancelled.push('stuck')
      },
    })
    const elapsed = Date.now() - started

    expect(feedback).toMatchObject({
      runId: 'stuck',
      status: 'timeout',
      diagnostics: [],
      stdout: '',
      stderr: '',
      tests: [],
      truncated: { stdout: false, stderr: false },
    })
    expect(elapsed).toBeLessThan(1_000)
    expect(cancelled).toEqual(['stuck'])
  })
})
