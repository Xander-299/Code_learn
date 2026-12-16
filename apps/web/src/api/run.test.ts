import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Feedback } from '../feedback/types'
import { getLearnerId, runExercise } from './run'
import { jsonResponse } from './testSupport'

function feedback(status: Feedback['status']): Feedback {
  return {
    runId: '8d2f',
    status,
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    durationMs: 1,
    toolchain: 'rustc 1.83.0',
  }
}

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('runExercise 的浏览器侧排队', () => {
  it('quota 不是终点：按 Retry-After 等待并自动重试同一份请求，最后返回真正的 Feedback', async () => {
    const calls: Array<{ body: string; method: string | undefined }> = []
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ body: String(init?.body), method: init?.method })
      if (calls.length === 1) return jsonResponse(feedback('quota'), '2')
      if (calls.length === 2) return jsonResponse(feedback('quota'), '0.5')
      return jsonResponse(feedback('passed'))
    })
    vi.stubGlobal('fetch', fetchMock)

    const queued: number[] = []
    const slept: number[] = []
    const result = await runExercise('basics-01', 'fn main() {}', {
      onQueued: (retryAfterMs) => {
        queued.push(retryAfterMs)
      },
      sleep: async (ms) => {
        slept.push(ms)
      },
    })

    expect(result.status).toBe('passed')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(queued).toEqual([2_000, 500])
    expect(slept).toEqual([2_000, 500])
    expect(calls.every((call) => call.method === 'POST')).toBe(true)
    expect(new Set(calls.map((call) => call.body)).size).toBe(1)

    const payload = JSON.parse(calls[0]?.body ?? '{}') as {
      exerciseId: string
      code: string
      learnerId: string
    }
    expect(payload.exerciseId).toBe('basics-01')
    expect(payload.code).toBe('fn main() {}')
    expect(payload.learnerId.length).toBeGreaterThan(0)
    expect(payload.learnerId.length).toBeLessThanOrEqual(128)
    expect(localStorage.getItem('learnerId')).toBe(payload.learnerId)
    expect(getLearnerId()).toBe(payload.learnerId)
  })

  it('没有 Retry-After 时用保守的 1 秒间隔，非 quota 的 Feedback 一次就返回', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(feedback('quota')))
      .mockResolvedValueOnce(jsonResponse(feedback('test_error')))
    vi.stubGlobal('fetch', fetchMock)

    const queued: number[] = []
    const result = await runExercise('basics-01', 'fn main() {}', {
      onQueued: (retryAfterMs) => {
        queued.push(retryAfterMs)
      },
      sleep: async () => {},
    })

    expect(result.status).toBe('test_error')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(queued).toEqual([1_000])
  })

  it('异常 Retry-After（0、负数、缺失）退化为保守等待；重试次数耗尽后交回最后一份 quota，不永久挂起', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(feedback('quota'), '0'))
      .mockResolvedValueOnce(jsonResponse(feedback('quota'), '-3'))
      .mockResolvedValueOnce(jsonResponse(feedback('quota')))
    vi.stubGlobal('fetch', fetchMock)

    const queued: number[] = []
    const slept: number[] = []
    const result = await runExercise('basics-01', 'fn main() {}', {
      maxQuotaRetries: 2,
      onQueued: (retryAfterMs) => {
        queued.push(retryAfterMs)
      },
      sleep: async (ms) => {
        slept.push(ms)
      },
    })

    expect(result.status).toBe('quota')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(queued).toEqual([1_000, 1_000])
    expect(slept).toEqual([1_000, 1_000])
  })

  it('累计等待上限与切题信号都能在有界的一刻停止重试，返回可展示的 quota Feedback', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(feedback('quota'), '2'))
    vi.stubGlobal('fetch', fetchMock)
    const slept: number[] = []

    const overBudget = await runExercise('basics-01', 'fn main() {}', {
      maxQueueWaitMs: 1_500,
      sleep: async (ms) => {
        slept.push(ms)
      },
    })
    expect(overBudget.status).toBe('quota')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(slept).toEqual([])

    let stillCurrent = true
    const switchedAway = await runExercise('basics-01', 'fn main() {}', {
      shouldContinue: () => stillCurrent,
      sleep: async (ms) => {
        slept.push(ms)
        stillCurrent = false
      },
    })
    expect(switchedAway.status).toBe('quota')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(slept).toEqual([2_000])
  })
})
