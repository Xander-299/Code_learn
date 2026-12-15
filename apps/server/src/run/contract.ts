/**
 * 学员最终看到的 **Feedback** 契约（[`docs/spec.md`](../../../../docs/spec.md) §5.2）。
 *
 * 这不是执行器契约（`packages/executor/src/feedback.ts`）那一层：执行器报分段耗时
 * `compileMs` / `runMs`，只有五种状态（配额不归它管）；这里合成总耗时 `durationMs`，
 * 状态多一个 `quota`，测试结果带 **Test Label**，全部通过时还可能有 `sampleSolution`。
 */

/** 响应里的状态取值。岗位分工见 `docs/spec.md` §5.2 的表。 */
export const RUN_STATUSES = [
  'passed',
  'compile_error',
  'test_failed',
  'test_error',
  'timeout',
  'quota',
] as const

export type RunStatus = (typeof RUN_STATUSES)[number]

/** rustc 的级别原样保留：讲给学员的话由 rustc 团队打磨过。 */
export type DiagnosticLevel = 'error' | 'warning' | 'note' | 'help'

/** 一条 **Diagnostic**：结构化字段供 UI 定位，`rendered` 是给学员看的编译器原文。 */
export interface Diagnostic {
  level: DiagnosticLevel
  code: string | null
  message: string
  rendered: string
  spans: DiagnosticSpan[]
}

export interface DiagnosticSpan {
  lineStart: number
  columnStart: number
  lineEnd: number
  columnEnd: number
}

/** 一条 **Hidden Test** 的判定。`label` 是它的 **Test Label**。 */
export interface TestResult {
  name: string
  label: string
  status: 'passed' | 'failed'
  /** 失败时的 panic 文本（含期望值与实际值）；通过时没有这个字段。 */
  panic?: string
}

/** 输出按字节截断时的标记；哪一路被截断就置哪一位。 */
export interface Truncation {
  stdout: boolean
  stderr: boolean
}

/** 一次 **Run** 的完整响应。 */
export interface Feedback {
  runId: string
  status: RunStatus
  diagnostics: Diagnostic[]
  stdout: string
  stderr: string
  tests: TestResult[]
  truncated: Truncation
  durationMs: number
  toolchain: string
  /**
   * 只在 `passed` 且题库能附上解答时出现（**Sample Solution**，`docs/spec.md` §5.2）。
   * 03 还没有题库与解答，所以字段在契约里有位置、响应里暂时缺席；08 才填它。
   */
  sampleSolution?: string
}
