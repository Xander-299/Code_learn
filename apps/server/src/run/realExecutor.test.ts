import { describe, expect, it } from 'vitest'

import { learnerKeyOf } from '@code-learn/executor'
import type {
  Feedback as ExecutorFeedback,
  SandboxRunRequest,
  WorkerPoolRunInfo,
} from '@code-learn/executor'

import type { Curriculum, ExerciseDocument } from '../curriculum/types.js'
import type { Diagnostic } from './contract.js'
import type { RunInput } from './executor.js'
import {
  createRealExecutor,
  HIDDEN_TEST_MODULE,
  type RealExecutorOptions,
  type RunRecord,
  type WorkerPoolLike,
} from './realExecutor.js'

const INPUT: RunInput = {
  runId: '8d2f4c1e-6a4b-4c58-9d2a-3f6b7c8d9e0f',
  exerciseId: 'basics-01',
  code: 'fn main() {\n    println!("hello");\n}\n',
  learnerId: '1f0c2d9e-6a4b-4c58-9d2a-3f6b7c8d9e0f',
}

const HIDDEN_TESTS = `#[test]
fn counts_three_words() {
    assert_eq!(1, 1);
}

#[test]
fn collapses_runs_of_whitespace() {
    assert_eq!(1, 1);
}
`

const LABELS: Record<string, string> = {
  counts_three_words: '三个单词按空白切开，应返回 3',
  collapses_runs_of_whitespace: '多个连续空格只算一个分隔，首尾空白不算单词',
}

function exercise(id: string, overrides: Partial<ExerciseDocument> = {}): ExerciseDocument {
  return {
    id,
    title: '数单词',
    language: 'rust',
    judge: 'tests',
    goal: '实现 `count_words`。',
    startingCode: 'fn main() {\n    // TODO: 实现\n}\n',
    hints: [],
    tests: HIDDEN_TESTS,
    labels: LABELS,
    solution: 'fn main() {}\n',
    ...overrides,
  }
}

function curriculumOf(...exercises: ExerciseDocument[]): Curriculum {
  return {
    chapters: [
      {
        id: 'basics',
        title: '变量与类型',
        exercises: exercises.map((item) => ({ id: item.id, title: item.title })),
      },
    ],
    exercises: new Map(exercises.map((item) => [item.id, item])),
  }
}

const CURRICULUM = curriculumOf(
  exercise('basics-01'),
  exercise('compile-01', { title: '修好编译错误', judge: 'compile', tests: null, labels: null }),
)

function realExecutor(
  options: Omit<RealExecutorOptions, 'curriculum'> & { curriculum?: Curriculum } = {},
) {
  return createRealExecutor({ curriculum: CURRICULUM, ...options })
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

function diagnostic(overrides: Partial<Diagnostic> = {}): Diagnostic {
  return {
    level: 'error',
    code: 'E0425',
    message: 'cannot find value `x` in this scope',
    rendered: 'error[E0425]: cannot find value `x` in this scope\n --> src/main.rs:2:13',
    spans: [{ lineStart: 2, columnStart: 13, lineEnd: 2, columnEnd: 14 }],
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
    const executor = realExecutor({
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
    const executor = realExecutor({ pool })

    const feedback = await executor.execute(INPUT)

    expect(feedback.runId).toBe(INPUT.runId)
    expect(pool.requests[0]?.runId).not.toBe(INPUT.runId)
    expect(pool.requests[0]?.runId).toBe(`${INPUT.learnerId}:${INPUT.runId}`)
  })

  it('judge: tests：把题库的 --tests-- 作为 __hidden_tests 模块交给 worker，学员源码原样', async () => {
    const pool = fakePool([{ feedback: executorFeedback(), coldStart: true }])
    const executor = realExecutor({ pool })

    await executor.execute(INPUT)

    expect(pool.requests).toHaveLength(1)
    expect(pool.requests[0]).toMatchObject({
      source: INPUT.code,
      tests: { module: HIDDEN_TEST_MODULE, code: HIDDEN_TESTS },
    })
  })

  it('judge: compile：tests 为 null，不注入任何测试', async () => {
    const pool = fakePool([
      { feedback: executorFeedback({ status: 'passed', runMs: null, tests: [] }), coldStart: true },
    ])
    const executor = realExecutor({ pool })

    const feedback = await executor.execute({ ...INPUT, exerciseId: 'compile-01' })

    expect(pool.requests[0]?.tests).toBeNull()
    expect(feedback.status).toBe('passed')
    expect(feedback.tests).toEqual([])
  })

  it('逐条测试的 Test Label 来自题库的 --labels--，不是测试函数名', async () => {
    const executor = realExecutor({
      pool: fakePool([
        {
          feedback: executorFeedback({
            status: 'test_failed',
            runMs: 40,
            tests: [
              { name: 'counts_three_words', status: 'passed' },
              {
                name: 'collapses_runs_of_whitespace',
                status: 'failed',
                panic: 'assertion failed',
              },
            ],
          }),
          coldStart: true,
        },
      ]),
    })

    const feedback = await executor.execute(INPUT)

    expect(feedback.tests).toEqual([
      { name: 'counts_three_words', label: LABELS.counts_three_words, status: 'passed' },
      {
        name: 'collapses_runs_of_whitespace',
        label: LABELS.collapses_runs_of_whitespace,
        status: 'failed',
        panic: 'assertion failed',
      },
    ])
  })

  it('测试结果在题库里找不到 Test Label → test_error，不冒充学员的 test_failed', async () => {
    const executor = realExecutor({
      pool: fakePool([
        {
          feedback: executorFeedback({
            status: 'test_failed',
            tests: [{ name: 'not_in_labels', status: 'failed' }],
          }),
          coldStart: true,
        },
      ]),
    })

    const feedback = await executor.execute(INPUT)

    expect(feedback.status).toBe('test_error')
    expect(feedback.tests).toEqual([])
  })

  it('测试名是原型链上的键（toString）且题库没有自己的标签 → test_error，不把原型函数当 Test Label', async () => {
    const executor = realExecutor({
      pool: fakePool([
        {
          feedback: executorFeedback({
            status: 'test_failed',
            tests: [{ name: 'toString', status: 'failed' }],
          }),
          coldStart: true,
        },
      ]),
    })

    const feedback = await executor.execute(INPUT)

    expect(feedback.status).toBe('test_error')
    expect(feedback.tests).toEqual([])
  })

  it('judge: tests 的题库缺测试或标签 → test_error，且不调用 worker 池', async () => {
    const broken = curriculumOf(
      exercise('basics-01', { tests: null, labels: null }),
    )
    const pool = fakePool([])
    const executor = realExecutor({ curriculum: broken, pool })

    const feedback = await executor.execute(INPUT)

    expect(feedback.status).toBe('test_error')
    expect(pool.requests).toHaveLength(0)
  })

  it('透传 Diagnostic、stdout、stderr、截断标记与工具链，逐条测试带 name/status/panic', async () => {
    const diagnostic = {
      level: 'error' as const,
      code: 'E0308',
      message: 'mismatched types',
      rendered: 'error[E0308]: mismatched types\n --> src/main.rs:2:13',
      spans: [{ lineStart: 2, columnStart: 13, lineEnd: 2, columnEnd: 24 }],
    }
    const executor = realExecutor({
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
    expect(feedback.tests.map((test) => test.label)).toEqual([
      LABELS.counts_three_words,
      LABELS.collapses_runs_of_whitespace,
    ])
    expect(feedback.tests[0]?.status).toBe('passed')
    expect(feedback.tests[0]?.panic).toBeUndefined()
    expect(feedback.tests[1]?.panic).toContain('left: 5')
  })

  it('judge: tests 只保留完全落在学员源码行数内的 Diagnostic，注入模块的源码与行号被过滤', async () => {
    const learnerDiagnostic = diagnostic({
      level: 'warning',
      code: 'unused_variables',
      message: 'unused variable: `x`',
      rendered:
        'warning: unused variable: `x`\n --> src/main.rs:2:9\n  |\n2 |     let x = 1;\n  |         ^ help: if this is intentional, prefix it with an underscore: `_x`',
      spans: [{ lineStart: 2, columnStart: 9, lineEnd: 2, columnEnd: 10 }],
    })
    const hiddenError = diagnostic({
      rendered:
        'error[E0425]: cannot find function `count_words` in this scope\n' +
        '  --> src/main.rs:14:16\n' +
        '   |\n' +
        '14 |     assert_eq!(count_words("hello rust world"), 3);\n' +
        '   |                ^^^^^^^^^^^ not found in this scope',
      spans: [{ lineStart: 14, columnStart: 16, lineEnd: 14, columnEnd: 27 }],
    })
    const hiddenWarning = diagnostic({
      level: 'warning',
      code: 'unused_imports',
      message: 'unused import: `super::*`',
      rendered: 'warning: unused import: `super::*`\n --> src/main.rs:4:9',
      spans: [{ lineStart: 4, columnStart: 9, lineEnd: 4, columnEnd: 17 }],
    })
    const mixedSpan = diagnostic({
      rendered:
        'error[E0308]: mismatched types\n --> src/main.rs:2:5\n' +
        'note: required by call in hidden module\n  --> src/main.rs:14:16',
      spans: [{ lineStart: 2, columnStart: 5, lineEnd: 2, columnEnd: 9 }],
    })
    const linkerDiagnostic = diagnostic({
      code: null,
      message: 'linking with `cc` failed',
      rendered: 'error: linking with `cc` failed: exit status: 1',
      spans: [],
    })
    const executor = realExecutor({
      pool: fakePool([
        {
          feedback: executorFeedback({
            status: 'compile_error',
            diagnostics: [
              learnerDiagnostic,
              hiddenError,
              hiddenWarning,
              mixedSpan,
              linkerDiagnostic,
            ],
          }),
          coldStart: true,
        },
      ]),
    })

    const feedback = await executor.execute(INPUT)

    expect(feedback.status).toBe('compile_error')
    expect(feedback.diagnostics).toEqual([learnerDiagnostic, linkerDiagnostic])
    expect(JSON.stringify(feedback.diagnostics)).not.toContain('assert_eq!(count_words')
    expect(JSON.stringify(feedback.diagnostics)).not.toContain('src/main.rs:14')
  })

  it('注入模块自身编译失败且过滤后没有可见 Diagnostic 时，状态仍是 compile_error', async () => {
    const hiddenOnly = diagnostic({
      rendered:
        'error[E0425]: cannot find function `count_words` in this scope\n' +
        '  --> src/main.rs:14:16\n' +
        '14 |     assert_eq!(count_words("hello rust world"), 3);',
      spans: [{ lineStart: 14, columnStart: 16, lineEnd: 14, columnEnd: 27 }],
    })
    const executor = realExecutor({
      pool: fakePool([
        {
          feedback: executorFeedback({
            status: 'compile_error',
            diagnostics: [hiddenOnly],
          }),
          coldStart: true,
        },
      ]),
    })

    const feedback = await executor.execute(INPUT)

    expect(feedback.status).toBe('compile_error')
    expect(feedback.status).not.toBe('test_error')
    expect(feedback.diagnostics).toEqual([])
    expect(feedback.tests).toEqual([])
  })

  it('passed 的 Run 也过滤注入模块的 unused import warning，不把隐藏测试行号带进 Feedback', async () => {
    const hiddenWarning = diagnostic({
      level: 'warning',
      code: 'unused_imports',
      message: 'unused import: `super::*`',
      rendered:
        'warning: unused import: `super::*`\n --> src/main.rs:4:9\n  |\n4 |     use super::*;\n  |         ^^^^^^^^',
      spans: [{ lineStart: 4, columnStart: 9, lineEnd: 4, columnEnd: 17 }],
    })
    const executor = realExecutor({
      pool: fakePool([
        {
          feedback: executorFeedback({
            status: 'passed',
            diagnostics: [hiddenWarning],
          }),
          coldStart: true,
        },
      ]),
    })

    const feedback = await executor.execute(INPUT)

    expect(feedback.status).toBe('passed')
    expect(feedback.diagnostics).toEqual([])
  })

  it('durationMs 用执行器的 compileMs + runMs 合成；没跑运行阶段只算编译', async () => {
    const withRun = realExecutor({
      pool: fakePool([
        { feedback: executorFeedback({ compileMs: 200, runMs: 40 }), coldStart: true },
      ]),
    })
    const compileOnly = realExecutor({
      pool: fakePool([
        { feedback: executorFeedback({ compileMs: 200, runMs: null }), coldStart: true },
      ]),
    })

    expect((await withRun.execute(INPUT)).durationMs).toBe(240)
    expect((await compileOnly.execute({ ...INPUT, exerciseId: 'compile-01' })).durationMs).toBe(200)
  })

  it('学员标识里的冒号与百分号被转义，两个不同标识不会共享 worker 前缀', async () => {
    const pool = fakePool([
      { feedback: executorFeedback(), coldStart: true },
      { feedback: executorFeedback(), coldStart: true },
      { feedback: executorFeedback(), coldStart: true },
    ])
    const executor = realExecutor({ pool })

    await executor.execute({ ...INPUT, learnerId: 'a' })
    await executor.execute({ ...INPUT, learnerId: 'a:b' })
    await executor.execute({ ...INPUT, learnerId: 'a%3Ab' })

    const keys = pool.requests.map((request) => learnerKeyOf(request.runId ?? ''))
    expect(keys).toEqual(['a', 'a%3Ab', 'a%253Ab'])
    expect(new Set(keys).size).toBe(3)
  })

  it('每个 Run 都记录耗时与冷/热路径', async () => {
    const records: RunRecord[] = []
    const executor = realExecutor({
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
    const executor = realExecutor({
      pool: fakePool([{ feedback: executorFeedback(), coldStart: true }]),
      recordRun: () => {
        throw new Error('日志系统挂了')
      },
    })

    await expect(executor.execute(INPUT)).resolves.toMatchObject({ status: 'passed' })
  })

  it('cancel 只一次把取消发给带学员前缀的会话；被取消的 Run 回来时落 timeout，不冒充 test_error', async () => {
    const cancelled: string[] = []
    const records: RunRecord[] = []
    let resolvePool: ((info: WorkerPoolRunInfo) => void) | undefined
    const pool: WorkerPoolLike = {
      runWithInfo: () =>
        new Promise<WorkerPoolRunInfo>((resolve) => {
          resolvePool = resolve
        }),
      cancelRun: (runId) => {
        cancelled.push(runId)
        resolvePool?.({
          feedback: executorFeedback({ status: 'test_error' }),
          coldStart: false,
        })
      },
      close: async () => {},
    }
    const executor = realExecutor({ pool, recordRun: (record) => records.push(record) })

    const pending = executor.execute(INPUT)
    executor.cancel(INPUT.runId)
    executor.cancel(INPUT.runId)

    expect(cancelled).toEqual([`${INPUT.learnerId}:${INPUT.runId}`])
    await expect(pending).resolves.toMatchObject({
      status: 'timeout',
      diagnostics: [],
      tests: [],
    })
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ status: 'timeout', runId: INPUT.runId })
  })

  it('worker 起不来时（平台失败）落 test_error，不冒充学员代码失败', async () => {
    const executor = realExecutor({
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
