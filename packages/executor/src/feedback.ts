/**
 * 一次 **Run** 产生的 **Feedback**。
 *
 * 字段以执行器契约的响应行为准（[`.scratch/executor-contract/spec.md`](../../../.scratch/executor-contract/spec.md)
 * 的「协议」一节）：`compileMs` / `runMs` 是**分段耗时**，API 层那个 `durationMs` 由 03 合成；
 * **Test Label** 不在这里产生，06 才把它从题库附到 `tests` 上。
 *
 * [`docs/spec.md`](../../../docs/spec.md) §5.2 是**学员最终看到的那一层**，与本文件不是同一层：
 * 那一层的 `durationMs`、`label`、`sampleSolution` 都不是执行器能知道的。
 *
 * 失败测试的文本字段叫 `panic`（§5.2 的写法），契约示例行里叫 `message`；两份规格在这点上冲突，
 * 这里取更明确的那个。
 */
export interface Feedback {
  runId: string
  status: RunStatus
  toolchain: string
  /** 编译阶段耗时。解析缝不测时间，这个值由驱动层填。 */
  compileMs: number
  /** 运行阶段耗时；没跑运行阶段（编译失败、或请求没带测试）就是 null。 */
  runMs: number | null
  diagnostics: Diagnostic[]
  stdout: string
  stderr: string
  tests: TestResult[]
  truncated: Truncation
}

export type RunStatus = 'passed' | 'compile_error' | 'test_failed' | 'test_error' | 'timeout'

/** rustc 的级别原样保留：讲给学员的话由 rustc 团队打磨过。 */
export type DiagnosticLevel = 'error' | 'warning' | 'note' | 'help'

/** 一条 **Diagnostic**：结构化字段给 UI 做定位，`rendered` 给学员看原文。 */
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

/** 一条 **Hidden Test** 的判定。 */
export interface TestResult {
  name: string
  status: 'passed' | 'failed'
  /** 失败时的 panic 文本，来自 libtest 的 `---- <名字> stdout ----` 段。 */
  panic?: string
}

/** 输出按字节截断时的标记；哪一路被截断就置哪一位。 */
export interface Truncation {
  stdout: boolean
  stderr: boolean
}

/**
 * 平台自己出问题时的 **Feedback**：`status` 是 `test_error`，其余字段取契约的空值。
 * `test_error` 与 `test_failed` 混用是最伤信任的失败模式（规格「协议」），所以由平台判定的
 * 失败一律走这里；原因只进日志——响应行按契约不许多带字段。驱动层与 worker 共用这一份。
 */
export function failureFeedback(runId: string, toolchain: string): Feedback {
  return {
    runId,
    status: 'test_error',
    toolchain,
    compileMs: 0,
    runMs: null,
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
  }
}
