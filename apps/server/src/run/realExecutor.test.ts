import { describe, expect, it } from 'vitest'

import { learnerKeyOf } from '@code-learn/executor'
import type {
  Feedback as ExecutorFeedback,
  SandboxRunRequest,
  WorkerPoolRunInfo,
} from '@code-learn/executor'

import type { RunInput } from './executor.js'
import { createRealExecutor, type RunRecord, type WorkerPoolLike } from './realExecutor.js'

const INPUT: RunInput = {
  runId: '8d2f4c1e-6a4b-4c58-9d2a-3f6b7c8d9e0f',
  exerciseId: 'basics-01',
  code: 'fn main() {\n    println!("hello");\n}\n',
  learnerId: '1f0c2d9e-6a4b-4c58-9d2a-3f6b7c8d9e0f',
}

function executorFeedback(overrides: Partial<ExecutorFeedback> = {}): ExecutorFeedback {
  return {
    runId: '1f0c2d9e-6a4b-4c58-9d2a-3f6b7c8d9e0f:8d2f4c1e-6a4b-4c58-9d2a-3f6b7c8d9e0f',
    status: 'passed',
    toolchain: 'rustc 1.83.0 (90b35a623 2024-11-26)',
    compileMs: 200,
    runMs: null,
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    ...overrides,
  }
}

interface FakePool extends WorkerPoolLike {
  requests: SandboxRunRequest[]
}

function fakePool(results: WorkerPoolRunInfo[]): FakePool {
  const requests: SandboxRunRequest[] = []
  let index = 0
  return {
    requests,
    async runWithInfo(request) {
      requests.push(request)
      const result = results[index]
      index += 1
      if (result === undefined) throw new Error('假 worker 池没有更多回答')
      return result
    },
    async close() {},
  }
}

describe('真执行器接缝', () => {
  it.each<ExecutorFeedback['status']>([
    'passed',
    'compile_error',
    'test_failed',
    'test_error',
    'timeout',
  ])('把执行器的状态 %s 原样映射进学员 Feedback 契约', async (status) => {
    const executor = createRealExecutor({
      pool: fakePool([{ feedback: executorFeedback({ status }), coldStart: true }]),
    })

    const feedback = await executor.execute(INPUT)

    expect(feedback.status).toBe(status)
  })

  it('响应沿用 API 层的 runId，不是 worker 池带学员标识前缀的 runId', async () => {
    const pool = fakePool([
      {
        feedback: executorFeedback({ runId: 'prefixed:another-run' }),
        coldStart: true,
      },
    ])
    const executor = createRealExecutor({ pool })

    const feedback = await executor.execute(INPUT)

    expect(feedback.runId).toBe(INPUT.runId)
    expect(pool.requests[0]?.runId).not.toBe(INPUT.runId)
    expect(pool.requests[0]?.runId).toBe(`${INPUT.learnerId}:${INPUT.runId}`)
  })

  it('把源码原样交给 worker 池；04 没有 Hidden Test，所以 tests 为 null', async () => {
    const pool = fakePool([{ feedback: executorFeedback(), coldStart: true }])
    const executor = createRealExecutor({ pool })

    await executor.execute(INPUT)

    expect(pool.requests).toHaveLength(1)
    expect(pool.requests[0]).toMatchObject({ source: INPUT.code, tests: null })
  })

  it('透传 Diagnostic、stdout、stderr、截断标记与工具链，逐条测试带 name/status/panic', async () => {
    const diagnostic = {
      level: 'error' as const,
      code: 'E0308',
      message: 'mismatched types',
      rendered: 'error[E0308]: mismatched types\n --> src/main.rs:6:5',
      spans: [{ lineStart: 6, columnStart: 5, lineEnd: 6, columnEnd: 24 }],
    }
    const executor = createRealExecutor({
      pool: fakePool([
        {
          feedback: executorFeedback({
            status: 'test_failed',
            runMs: 40,
            diagnostics: [diagnostic],
            stdout: 'hello\n',
            stderr: 'warn\n',
            truncated: { stdout: true, stderr: false },
            tests: [
              { name: 'counts_three_words', status: 'passed' },
              {
                name: 'collapses_runs_of_whitespace',
                status: 'failed',
                panic: 'assertion `left == right` failed\n  left: 5\n right: 2',
              },
            ],
          }),
          coldStart: true,
        },
      ]),
    })

    const feedback = await executor.execute(INPUT)

    expect(feedback.diagnostics).toEqual([diagnostic])
    expect(feedback.stdout).toBe('hello\n')
    expect(feedback.stderr).toBe('warn\n')
    expect(feedback.truncated).toEqual({ stdout: true, stderr: false })
    expect(feedback.toolchain).toBe('rustc 1.83.0 (90b35a623 2024-11-26)')
    expect(feedback.tests.map((test) => test.name)).toEqual([
      'counts_three_words',
      'collapses_runs_of_whitespace',
    ])
    expect(feedback.tests[0]?.label.length).toBeGreaterThan(0)
    expect(feedback.tests[0]?.status).toBe('passed')
    expect(feedback.tests[0]?.panic).toBeUndefined()
    expect(feedback.tests[1]?.panic).toContain('left: 5')
  })

  it('durationMs 用执行器的 compileMs + runMs 合成；没跑运行阶段只算编译', async () => {
    const withRun = createRealExecutor({
      pool: fakePool([
        { feedback: executorFeedback({ compileMs: 200, runMs: 40 }), coldStart: true },
      ]),
    })
    const compileOnly = createRealExecutor({
      pool: fakePool([
        { feedback: executorFeedback({ compileMs: 200, runMs: null }), coldStart: true },
      ]),
    })

    expect((await withRun.execute(INPUT)).durationMs).toBe(240)
    expect((await compileOnly.execute(INPUT)).durationMs).toBe(200)
  })

  it('学员标识里的冒号与百分号被转义，两个不同标识不会共享 worker 前缀', async () => {
    const pool = fakePool([
      { feedback: executorFeedback(), coldStart: true },
      { feedback: executorFeedback(), coldStart: true },
      { feedback: executorFeedback(), coldStart: true },
    ])
    const executor = createRealExecutor({ pool })

    await executor.execute({ ...INPUT, learnerId: 'a' })
    await executor.execute({ ...INPUT, learnerId: 'a:b' })
    await executor.execute({ ...INPUT, learnerId: 'a%3Ab' })

    const keys = pool.requests.map((request) => learnerKeyOf(request.runId ?? ''))
    expect(keys).toEqual(['a', 'a%3Ab', 'a%253Ab'])
    expect(new Set(keys).size).toBe(3)
  })

  it('每个 Run 都记录耗时与冷/热路径', async () => {
    const records: RunRecord[] = []
    const executor = createRealExecutor({
      pool: fakePool([
        { feedback: executorFeedback({ compileMs: 300, runMs: null }), coldStart: true },
        { feedback: executorFeedback({ compileMs: 150, runMs: null }), coldStart: false },
      ]),
      recordRun: (record) => records.push(record),
    })

    await executor.execute(INPUT)
    await executor.execute(INPUT)

    expect(records).toHaveLength(2)
    expect(records[0]).toMatchObject({
      runId: INPUT.runId,
      exerciseId: INPUT.exerciseId,
      learnerId: INPUT.learnerId,
      status: 'passed',
      compileMs: 300,
      runMs: null,
      durationMs: 300,
      worker: 'cold',
    })
    expect(records[1]).toMatchObject({
      compileMs: 150,
      durationMs: 150,
      worker: 'warm',
    })
    expect(records[0]?.elapsedMs).toBeGreaterThanOrEqual(0)
    expect(records[1]?.elapsedMs).toBeGreaterThanOrEqual(0)
  })

  it('耗时记录失败不会改变这次 Run 的结果', async () => {
    const executor = createRealExecutor({
      pool: fakePool([{ feedback: executorFeedback(), coldStart: true }]),
      recordRun: () => {
        throw new Error('日志系统挂了')
      },
    })

    await expect(executor.execute(INPUT)).resolves.toMatchObject({ status: 'passed' })
  })

  it('worker 起不来时（平台失败）落 test_error，不冒充学员代码失败', async () => {
    const executor = createRealExecutor({
      poolOptions: { docker: 'code-learn-no-such-docker', log: () => {} },
    })
    try {
      const feedback = await executor.execute(INPUT)

      expect(feedback.status).toBe('test_error')
      expect(feedback.diagnostics).toEqual([])
      expect(feedback.tests).toEqual([])
      expect(feedback.toolchain).toBe('')
    } finally {
      await executor.close()
    }
  })
})
