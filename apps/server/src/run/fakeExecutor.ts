import type { Diagnostic, Feedback, RunStatus, TestResult } from './contract.js'
import type { RunExecutor, RunInput } from './executor.js'

/**
 * 假执行器：确定性替身，不启动任何容器，也不依赖真实编译器。
 *
 * 它把 **Feedback** 的六种状态都做成可指定的场景，供后端契约测试与前端各状态驱动；
 * 生产入口（`src/index.ts`）不接它，接的是 04 的真执行器。
 * 题库在 05 才落地，所以测试名与 **Test Label** 先借用 `docs/spec.md` §3.3 的示例题。
 */
const TOOLCHAIN = 'rustc 1.83.0'

const PASSED_TESTS: TestResult[] = [
  { name: 'counts_three_words', label: '三个单词按空白切开，应返回 3', status: 'passed' },
  {
    name: 'collapses_runs_of_whitespace',
    label: '多个连续空格只算一个分隔，首尾空白不算单词',
    status: 'passed',
  },
]

const FAILED_TESTS: TestResult[] = [
  { name: 'counts_three_words', label: '三个单词按空白切开，应返回 3', status: 'passed' },
  {
    name: 'collapses_runs_of_whitespace',
    label: '多个连续空格只算一个分隔，首尾空白不算单词',
    status: 'failed',
    panic:
      'assertion `left == right` failed\n  left: 5\n right: 2',
  },
]

const TYPE_MISMATCH: Diagnostic = {
  level: 'error',
  code: 'E0308',
  message: 'mismatched types',
  rendered:
    'error[E0308]: mismatched types\n --> src/main.rs:6:5\n  |\n6 |     0\n  |     ^ expected `usize`, found integer',
  spans: [{ lineStart: 6, columnStart: 5, lineEnd: 6, columnEnd: 6 }],
}

/** 按状态造一份确定的 **Feedback**；`runId` 由调用方给，其余字段不随请求变化。 */
export function createFakeExecutor(status: RunStatus = 'passed'): RunExecutor {
  return {
    async execute(input: RunInput): Promise<Feedback> {
      return fakeFeedback(status, input.runId)
    },
  }
}

function fakeFeedback(status: RunStatus, runId: string): Feedback {
  const feedback: Feedback = {
    runId,
    status,
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    durationMs: 812,
    toolchain: TOOLCHAIN,
  }

  switch (status) {
    case 'passed':
      return { ...feedback, stdout: '3\n', tests: PASSED_TESTS }
    case 'compile_error':
      return { ...feedback, durationMs: 431, diagnostics: [TYPE_MISMATCH] }
    case 'test_failed':
      return { ...feedback, stdout: '3\n', tests: FAILED_TESTS }
    case 'test_error':
      return { ...feedback, durationMs: 0 }
    case 'timeout':
      return { ...feedback, durationMs: 30_000 }
    case 'quota':
      return { ...feedback, durationMs: 0 }
  }
}
