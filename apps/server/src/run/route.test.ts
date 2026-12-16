import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../app.js'
import { RUN_STATUSES, type Feedback, type RunStatus } from './contract.js'
import type { RunExecutor, RunInput } from './executor.js'
import { createFakeExecutor } from './fakeExecutor.js'
import { MAX_CODE_BYTES, MAX_LEARNER_ID_LENGTH } from './route.js'

const validBody = {
  exerciseId: 'basics-01',
  code: 'fn main() {\n    println!("hello");\n}\n',
  learnerId: '1f0c2d9e-6a4b-4c58-9d2a-3f6b7c8d9e0f',
}

describe('POST /api/run', () => {
  let app: ReturnType<typeof buildApp> | null = null

  afterEach(async () => {
    if (app !== null) {
      await app.close()
      app = null
    }
  })

  function appWith(status: RunStatus) {
    app = buildApp({ runExecutor: createFakeExecutor(status) })
    return app
  }

  it('驱一次真实请求，返回完整的 Feedback 形状', async () => {
    const response = await appWith('passed').inject({
      method: 'POST',
      url: '/api/run',
      payload: validBody,
    })

    expect(response.statusCode).toBe(200)
    const body = response.json() as Feedback

    expect(Object.keys(body).sort()).toEqual(
      [
        'diagnostics',
        'durationMs',
        'runId',
        'sampleSolution',
        'status',
        'stderr',
        'stdout',
        'tests',
        'toolchain',
        'truncated',
      ].sort(),
    )
    expect(body.status).toBe('passed')
    expect(body.runId).toMatch(/^[0-9a-f-]{36}$/)
    expect(body.toolchain).toBe('rustc 1.83.0')
    expect(typeof body.durationMs).toBe('number')
    expect(body.diagnostics).toEqual([])
    expect(typeof body.stdout).toBe('string')
    expect(typeof body.stderr).toBe('string')
    expect(body.truncated).toEqual({ stdout: false, stderr: false })
  })

  it.each(RUN_STATUSES)(
    '假执行器指定 %s 时，响应的 status 原样返回，sampleSolution 只在 passed 出现',
    async (status) => {
      const response = await appWith(status).inject({
        method: 'POST',
        url: '/api/run',
        payload: validBody,
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe(status)
      if (status === 'passed') {
        expect(body.sampleSolution).toContain('text.split_whitespace().count()')
        expect(body.sampleSolution).not.toContain('```')
      } else {
        expect(Object.hasOwn(body, 'sampleSolution')).toBe(false)
      }
    },
  )

  it.each(RUN_STATUSES.filter((status) => status !== 'passed'))(
    '%s 即使执行器误带 sampleSolution，HTTP 响应也剥掉它',
    async (status) => {
      const executor: RunExecutor = {
        execute: async (input) => ({
          ...(await createFakeExecutor(status).execute(input)),
          sampleSolution: '不该泄露的 Sample Solution',
        }),
      }
      app = buildApp({ runExecutor: executor })

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: validBody,
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe(status)
      expect(Object.hasOwn(body, 'sampleSolution')).toBe(false)
      expect(response.body).not.toContain('不该泄露的 Sample Solution')
    },
  )

  it('每次请求的 runId 不同', async () => {
    const target = appWith('passed')
    const first = await target.inject({ method: 'POST', url: '/api/run', payload: validBody })
    const second = await target.inject({ method: 'POST', url: '/api/run', payload: validBody })

    const a = (first.json() as Feedback).runId
    const b = (second.json() as Feedback).runId
    expect(a).not.toBe(b)
  })

  it('把请求里的题目、代码与匿名标识原样交给执行器，并让响应沿用同一个 runId', async () => {
    const received: RunInput[] = []
    const executor: RunExecutor = {
      execute: async (input) => {
        received.push(input)
        return createFakeExecutor('passed').execute(input)
      },
    }
    app = buildApp({ runExecutor: executor })

    const response = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: validBody,
    })

    expect(received).toHaveLength(1)
    expect(received[0]).toMatchObject({
      exerciseId: validBody.exerciseId,
      code: validBody.code,
      learnerId: validBody.learnerId,
    })
    expect((response.json() as Feedback).runId).toBe(received[0]?.runId)
  })

  it('compile_error 带编译器原文的 Diagnostic，且没有测试结果', async () => {
    const response = await appWith('compile_error').inject({
      method: 'POST',
      url: '/api/run',
      payload: validBody,
    })
    const body = response.json() as Feedback

    expect(body.status).toBe('compile_error')
    expect(body.diagnostics).toHaveLength(1)
    expect(body.diagnostics[0]?.rendered).toContain('error[E0308]: mismatched types')
    expect(body.diagnostics[0]?.spans[0]).toEqual({
      lineStart: 6,
      columnStart: 5,
      lineEnd: 6,
      columnEnd: 6,
    })
    expect(body.tests).toEqual([])
  })

  it('test_failed 带逐条测试结果、Test Label 与失败项的 panic 文本', async () => {
    const response = await appWith('test_failed').inject({
      method: 'POST',
      url: '/api/run',
      payload: validBody,
    })
    const body = response.json() as Feedback

    expect(body.status).toBe('test_failed')
    expect(body.tests).toHaveLength(2)
    expect(body.tests.map((test) => test.status)).toEqual(['passed', 'failed'])
    expect(body.tests[1]?.label).toBe('多个连续空格只算一个分隔，首尾空白不算单词')
    expect(body.tests[1]?.panic).toContain('left: 5')
    expect(body.tests[0]?.panic).toBeUndefined()
  })

  it('passed 带 stdout 与全部通过的测试', async () => {
    const response = await appWith('passed').inject({
      method: 'POST',
      url: '/api/run',
      payload: validBody,
    })
    const body = response.json() as Feedback

    expect(body.stdout).toBe('3\n')
    expect(body.tests.every((test) => test.status === 'passed')).toBe(true)
  })

  it('代码恰好 64 KiB 被接受，超过 1 字节被拒绝且不调用执行器', async () => {
    const execute = vi.fn<RunExecutor['execute']>()
    const spy: RunExecutor = {
      execute: async (input: RunInput) => {
        execute(input)
        return createFakeExecutor('passed').execute(input)
      },
    }
    app = buildApp({ runExecutor: spy })

    const atLimit = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, code: 'a'.repeat(MAX_CODE_BYTES) },
    })
    expect(atLimit.statusCode).toBe(200)
    expect(execute).toHaveBeenCalledTimes(1)

    const overLimit = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, code: 'a'.repeat(MAX_CODE_BYTES + 1) },
    })
    expect(overLimit.statusCode).toBe(413)
    expect(overLimit.json()).toEqual({ error: 'code_too_large' })
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('64 KiB 按字节算：32769 个双字节字符超限，32768 个恰好通过', async () => {
    const target = appWith('passed')

    const atLimit = await target.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, code: 'é'.repeat(32_768) },
    })
    expect(atLimit.statusCode).toBe(200)

    const overLimit = await target.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, code: 'é'.repeat(32_769) },
    })
    expect(overLimit.statusCode).toBe(413)
  })

  it('64 KiB 的控制字符经 JSON 转义后仍在请求体上限内，仍然被判为合法', async () => {
    const response = await appWith('passed').inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, code: '\u0001'.repeat(MAX_CODE_BYTES) },
    })

    expect(response.statusCode).toBe(200)
  })

  it('超过请求体上限的请求（约 1 MiB）也返回 413 code_too_large，而不是 Fastify 默认错误体', async () => {
    const response = await appWith('passed').inject({
      method: 'POST',
      url: '/api/run',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ ...validBody, code: 'a'.repeat(1024 * 1024) }),
    })

    expect(response.statusCode).toBe(413)
    expect(response.json()).toEqual({ error: 'code_too_large' })
  })

  it.each([
    ['缺少 exerciseId', { code: 'fn main() {}', learnerId: 'x' }],
    ['exerciseId 为空', { ...validBody, exerciseId: '' }],
    ['code 不是字符串', { ...validBody, code: 42 }],
    ['缺少 learnerId', { exerciseId: 'basics-01', code: 'fn main() {}' }],
    ['learnerId 为空白', { ...validBody, learnerId: '   ' }],
  ])('非法请求被拒绝：%s', async (_name, payload) => {
    const response = await appWith('passed').inject({
      method: 'POST',
      url: '/api/run',
      payload,
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ error: 'invalid_request' })
  })

  it('非法 JSON 也落成 400 invalid_request，不是 Fastify 的默认错误体', async () => {
    const response = await appWith('passed').inject({
      method: 'POST',
      url: '/api/run',
      headers: { 'content-type': 'application/json' },
      payload: 'not json',
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ error: 'invalid_request' })
  })

  it('执行器抛错时返回 test_error 而不是 500，也不冒充 test_failed', async () => {
    const broken: RunExecutor = {
      execute: async () => {
        throw new Error('执行器进程退出了')
      },
    }
    app = buildApp({ runExecutor: broken })

    const response = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: validBody,
    })

    expect(response.statusCode).toBe(200)
    const body = response.json() as Feedback
    expect(body.status).toBe('test_error')
    expect(body.runId).toMatch(/^[0-9a-f-]{36}$/)
    expect(body.tests).toEqual([])
    expect(body.diagnostics).toEqual([])
  })

  it('同一个匿名标识一分钟内前 10 次运行正常执行，第 11 次返回独立的 quota Feedback 与重试等待', async () => {
    let now = 1_000
    const execute = vi.fn<RunExecutor['execute']>()
    const spy: RunExecutor = {
      execute: async (input) => {
        execute(input)
        return createFakeExecutor('passed').execute(input)
      },
    }
    app = buildApp({
      runExecutor: spy,
      admission: { now: () => now, maxRunsPerWindow: 10, rateWindowMs: 60_000 },
    })

    for (let index = 0; index < 10; index += 1) {
      const response = await app.inject({ method: 'POST', url: '/api/run', payload: validBody })
      expect(response.statusCode).toBe(200)
      expect((response.json() as Feedback).status).toBe('passed')
    }
    expect(execute).toHaveBeenCalledTimes(10)

    now += 5_000
    const limited = await app.inject({ method: 'POST', url: '/api/run', payload: validBody })
    expect(limited.statusCode).toBe(200)
    expect(limited.headers['retry-after']).toBe('55')
    const body = limited.json() as Feedback
    expect(body.status).toBe('quota')
    expect(body.status).not.toBe('test_error')
    expect(body.status).not.toBe('test_failed')
    expect(Object.keys(body).sort()).toEqual(
      [
        'diagnostics',
        'durationMs',
        'runId',
        'status',
        'stderr',
        'stdout',
        'tests',
        'toolchain',
        'truncated',
      ].sort(),
    )
    expect(Object.hasOwn(body, 'sampleSolution')).toBe(false)
    expect(execute).toHaveBeenCalledTimes(10)

    // 同一时间再多两次被拒尝试：Retry-After 不递增，执行器仍不被调用，也不延长窗口。
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const again = await app.inject({ method: 'POST', url: '/api/run', payload: validBody })
      expect(again.statusCode).toBe(200)
      expect((again.json() as Feedback).status).toBe('quota')
      expect(again.headers['retry-after']).toBe('55')
    }
    expect(execute).toHaveBeenCalledTimes(10)

    // 被限流的是这个匿名标识，不是全局；它也不会因为重试而延长窗口。
    const other = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, learnerId: 'another-learner' },
    })
    expect((other.json() as Feedback).status).toBe('passed')
    expect(execute).toHaveBeenCalledTimes(11)

    now += 55_000
    const recovered = await app.inject({ method: 'POST', url: '/api/run', payload: validBody })
    expect((recovered.json() as Feedback).status).toBe('passed')
    expect(execute).toHaveBeenCalledTimes(12)
  })

  it('learnerId 最长 128 个字符；第 129 个字符起按 invalid_request 拒绝，不调用执行器', async () => {
    const execute = vi.fn<RunExecutor['execute']>()
    const spy: RunExecutor = {
      execute: async (input) => {
        execute(input)
        return createFakeExecutor('passed').execute(input)
      },
    }
    app = buildApp({ runExecutor: spy })

    const atLimit = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, learnerId: 'a'.repeat(MAX_LEARNER_ID_LENGTH) },
    })
    expect(atLimit.statusCode).toBe(200)
    expect(execute).toHaveBeenCalledTimes(1)

    const overLimit = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, learnerId: 'a'.repeat(MAX_LEARNER_ID_LENGTH + 1) },
    })
    expect(overLimit.statusCode).toBe(400)
    expect(overLimit.json()).toEqual({ error: 'invalid_request' })
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('执行器永不回话时在时限内返回完整 timeout Feedback，取消该 Run，并释放槽位给另一个 Learner', async () => {
    const cancel = vi.fn<(runId: string) => void>()
    const executor: RunExecutor = {
      execute: (input) => {
        if (input.learnerId === 'stuck-learner') return new Promise<Feedback>(() => {})
        return createFakeExecutor('passed').execute(input)
      },
      cancel,
    }
    app = buildApp({ runExecutor: executor, admission: { deadlineMs: 40 } })

    const startedAt = Date.now()
    const stuck = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, learnerId: 'stuck-learner' },
    })
    const elapsed = Date.now() - startedAt

    expect(stuck.statusCode).toBe(200)
    expect(elapsed).toBeLessThan(1_000)
    const body = stuck.json() as Feedback
    expect(body.status).toBe('timeout')
    expect(body.diagnostics).toEqual([])
    expect(body.stdout).toBe('')
    expect(body.stderr).toBe('')
    expect(body.tests).toEqual([])
    expect(body.truncated).toEqual({ stdout: false, stderr: false })
    expect(typeof body.durationMs).toBe('number')
    expect(typeof body.toolchain).toBe('string')
    expect(Object.hasOwn(body, 'sampleSolution')).toBe(false)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledWith(body.runId)

    const next = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, learnerId: 'healthy-learner' },
    })
    expect((next.json() as Feedback).status).toBe('passed')
  })

  it('并发槽位被占满时超额 Learner 进入有界队列；同一 deadline 到点返回 timeout 且从未启动执行器', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    try {
      vi.setSystemTime(1_000_000)
      const started: string[] = []
      const cancel = vi.fn<(runId: string) => void>()
      const executor: RunExecutor = {
        execute: (input) => {
          started.push(input.learnerId)
          return new Promise<Feedback>(() => {})
        },
        cancel,
      }
      const target = buildApp({
        runExecutor: executor,
        admission: { maxConcurrent: 1, maxConcurrentPerLearner: 1, deadlineMs: 100 },
      })
      app = target

      let busySettled = false
      let waitingSettled = false
      const busy = target.inject({
        method: 'POST',
        url: '/api/run',
        payload: { ...validBody, learnerId: 'busy-learner' },
      })
      const waiting = target.inject({
        method: 'POST',
        url: '/api/run',
        payload: { ...validBody, learnerId: 'waiting-learner' },
      })
      void busy.then(() => {
        busySettled = true
      })
      void waiting.then(() => {
        waitingSettled = true
      })

      await vi.advanceTimersByTimeAsync(0)
      await new Promise<void>((resolve) => setImmediate(resolve))
      expect(started).toEqual(['busy-learner'])
      expect(cancel).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(99)
      expect(busySettled).toBe(false)
      expect(waitingSettled).toBe(false)

      await vi.advanceTimersByTimeAsync(1)
      const [busyResponse, waitingResponse] = await Promise.all([busy, waiting])
      expect(busySettled).toBe(true)
      expect(waitingSettled).toBe(true)
      expect((busyResponse.json() as Feedback).status).toBe('timeout')
      const waitingBody = waitingResponse.json() as Feedback
      expect(waitingBody.status).toBe('timeout')
      expect(waitingBody).toMatchObject({
        diagnostics: [],
        stdout: '',
        stderr: '',
        tests: [],
        truncated: { stdout: false, stderr: false },
      })
      expect(started).toEqual(['busy-learner'])
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(cancel).toHaveBeenCalledWith((busyResponse.json() as Feedback).runId)
    } finally {
      vi.useRealTimers()
    }
  })

  it('一个 Learner 同时积压多次运行时只占一个槽位，另一个 Learner 在积压未清空时仍拿到 Feedback', async () => {
    const started: string[] = []
    const releases = new Map<string, Array<() => void>>()
    const executor: RunExecutor = {
      execute: (input) =>
        new Promise<Feedback>((resolve) => {
          started.push(input.learnerId)
          const list = releases.get(input.learnerId) ?? []
          list.push(() => {
            void createFakeExecutor('passed')
              .execute(input)
              .then(resolve)
          })
          releases.set(input.learnerId, list)
        }),
    }
    const target = buildApp({
      runExecutor: executor,
      admission: { maxConcurrent: 2, maxConcurrentPerLearner: 1, deadlineMs: 5_000 },
    })
    app = target

    const stress = Array.from({ length: 4 }, () =>
      target.inject({
        method: 'POST',
        url: '/api/run',
        payload: { ...validBody, learnerId: 'stress-learner' },
      }),
    )
    await vi.waitFor(() =>
      expect(started.filter((id) => id === 'stress-learner')).toHaveLength(1),
    )

    const calm = target.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, learnerId: 'calm-learner' },
    })
    await vi.waitFor(() => expect(started).toContain('calm-learner'))
    expect(started.filter((id) => id === 'stress-learner')).toHaveLength(1)

    releases.get('calm-learner')?.shift()?.()
    const calmResponse = await calm
    expect(calmResponse.statusCode).toBe(200)
    expect((calmResponse.json() as Feedback).status).toBe('passed')
    expect(started.filter((id) => id === 'stress-learner')).toHaveLength(1)

    for (let count = 2; count <= 4; count += 1) {
      releases.get('stress-learner')?.shift()?.()
      await vi.waitFor(() =>
        expect(started.filter((id) => id === 'stress-learner')).toHaveLength(count),
      )
    }
    releases.get('stress-learner')?.shift()?.()

    const responses = await Promise.all(stress)
    expect(responses.every((response) => (response.json() as Feedback).status === 'passed')).toBe(true)
  })

  it('exerciseId 不在题库时返回 404，且不调用执行器', async () => {
    const execute = vi.fn<RunExecutor['execute']>()
    const spy: RunExecutor = {
      execute: async (input: RunInput) => {
        execute(input)
        return createFakeExecutor('passed').execute(input)
      },
    }
    app = buildApp({ runExecutor: spy })

    const response = await app.inject({
      method: 'POST',
      url: '/api/run',
      payload: { ...validBody, exerciseId: 'missing-01' },
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({ error: 'exercise_not_found' })
    expect(execute).not.toHaveBeenCalled()
  })
})
