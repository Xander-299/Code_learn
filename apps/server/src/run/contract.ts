/**
 * 学员最终看到的 **Feedback** 契约（[`docs/spec.md`](../../../../docs/spec.md) §5.2）。
 *
 * 这不是执行器契约（`packages/executor/src/feedback.ts`）那一层：执行器报分段耗时
 * `compileMs` / `runMs`，只有五种状态（配额不归它管）；这里合成总耗时 `durationMs`，
 * 状态多一个 `quota`，测试结果带 **Test Label**；`passed` 的 HTTP 响应必带 `sampleSolution`，
 * 执行器层不附带，由 HTTP 边界从题库补上。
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
   * **Sample Solution**：只在 `passed` 的响应里出现，其它五种状态永不带这个字段
   * （`docs/spec.md` §5.2、`docs/specs/0001-first-release.md`「Feedback 契约」）。
   * 它随全部通过的那次 Run 由 HTTP 边界从题库附上，不设单独端点。
   */
  sampleSolution?: string
}

/** 平台侧产生、没有 Diagnostic／测试／输出内容的 **Feedback**（`test_error`、`timeout`、`quota`）。 */
export function emptyFeedback(
  runId: string,
  status: Extract<RunStatus, 'test_error' | 'timeout' | 'quota'>,
  options: { durationMs?: number; toolchain?: string } = {},
): Feedback {
  return {
    runId,
    status,
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    durationMs: Math.max(0, Math.round(options.durationMs ?? 0)),
    toolchain: options.toolchain ?? '',
  }
}
