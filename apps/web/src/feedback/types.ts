/**
 * 一次 **Run** 的 **Feedback**（[`docs/spec.md`](../../../../docs/spec.md) §5.2）。
 *
 * 与 `apps/server/src/run/contract.ts` 是同一条 HTTP 契约的两端；两个应用不共享包，
 * 所以形状各自声明一次，改协议时两边一起改。
 */

export const RUN_STATUSES = [
  'passed',
  'compile_error',
  'test_failed',
  'test_error',
  'timeout',
  'quota',
] as const

export type RunStatus = (typeof RUN_STATUSES)[number]

export type DiagnosticLevel = 'error' | 'warning' | 'note' | 'help'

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

/** 右栏 Diagnostic 上可点击的位置，交给编辑器跳转并高亮。 */
export interface DiagnosticLocation {
  line: number
  column?: number
}

export interface TestResult {
  name: string
  label: string
  status: 'passed' | 'failed'
  panic?: string
}

export interface Truncation {
  stdout: boolean
  stderr: boolean
}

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
  /** **Sample Solution**：只在 `passed` 的响应里出现，其它五种状态永不附带。 */
  sampleSolution?: string
}
