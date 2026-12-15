import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../app.js'
import { RUN_STATUSES, type Feedback, type RunStatus } from './contract.js'
import type { RunExecutor, RunInput } from './executor.js'
import { createFakeExecutor } from './fakeExecutor.js'
import { MAX_CODE_BYTES } from './route.js'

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
