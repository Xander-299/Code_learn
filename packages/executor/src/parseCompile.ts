import type { PhaseCapture } from './capture.js'
import type { Diagnostic, DiagnosticLevel, DiagnosticSpan } from './feedback.js'
import { excerpt } from './text.js'

/** 编译阶段（`cargo test --no-run` 或 `cargo build` 的 `--message-format=json`）的判定。 */
export interface CompileOutcome {
  /**
   * 解析器自己只会给出 `ok` / `compile_error` / `test_error`；`timeout` 由 worker 在
   * 预算到点时覆盖（`src/phaseRunner.ts`），表示这段输出是被掐断的、没跑完。
   */
  status: 'ok' | 'compile_error' | 'test_error' | 'timeout'
  diagnostics: Diagnostic[]
  /**
   * `test_error` 时给人看的原因，只进日志、不进 **Feedback**（响应契约里没有这个字段）。
   * 其余状态为 null。
   */
  errorReason: string | null
}

const DIAGNOSTIC_LEVELS: readonly DiagnosticLevel[] = ['error', 'warning', 'note', 'help']

// cargo 在这一步会发的事件里，我们不读内容的几种。不在这里、也不是下面两种的，一律算
// 「解析不了」——工具链钉死了，事件种类变了说明解析器与镜像已经不同步，宁可判成 test_error 也不猜。
const IGNORED_REASONS: readonly string[] = ['compiler-artifact', 'build-script-executed']

/**
 * 把编译阶段（`cargo test --no-run` / `cargo build` 的 `--message-format=json`）的 JSON Lines
 * 输出变成 **Diagnostic** 列表。
 *
 * 判据是 cargo 自己说的 `build-finished.success`，不是退出码也不是「有没有 error 字样」：
 * 退出码会被 wrapper 与信号搅浑，而错认一次编译失败，学员就会为自己写对的代码道歉。
 */
export function parseCompileOutput(capture: PhaseCapture): CompileOutcome {
  if (capture.signalCode !== null) {
    return failed(`编译进程被信号 ${capture.signalCode} 杀死，cargo 输出不完整`)
  }

  const lines = capture.stdout.split('\n')
  const diagnostics: Diagnostic[] = []
  let buildSucceeded: boolean | null = null

  for (let index = 0; index < lines.length; index += 1) {
    const line = (lines[index] ?? '').trimEnd()
    if (line === '') continue

    const event = parseJsonObject(line)
    if (event === null) {
      return failed(`第 ${index + 1} 行不是 JSON 对象：${excerpt(line, 120)}`)
    }

    const reason = event['reason']
    if (typeof reason !== 'string') {
      return failed(`第 ${index + 1} 行没有 reason 字段：${excerpt(line, 120)}`)
    }

    if (reason === 'build-finished') {
      const success = event['success']
      if (typeof success !== 'boolean') {
        return failed(`第 ${index + 1} 行的 build-finished 没有 success 布尔值`)
      }
      buildSucceeded = success
      continue
    }

    if (reason === 'compiler-message') {
      const diagnostic = readDiagnostic(event['message'], index + 1)
      if (typeof diagnostic === 'string') return failed(diagnostic)
      // `failure-note` 丢掉（`readDiagnostic` 返回 null 就是这一种）：它是 rustc 的收尾提示
      // （「用 rustc --explain 看更多」），说的是这条错误本身，不针对学员写的哪一行。
      //
      // **但「没有行列的诊断」不能一起丢**：链接失败、`aborting due to previous error` 这类说的
      // 就是这段程序，只是没有位置可指；丢掉它等于让学员看不到失败原因。所以这里的判据是
      // 「是不是针对这段代码的诊断」，不是「有没有 span」——`code` 与 `spans` 允许为空。
      if (diagnostic !== null) diagnostics.push(diagnostic)
      continue
    }

    if (!IGNORED_REASONS.includes(reason)) {
      return failed(`第 ${index + 1} 行是未收录的 cargo 事件 ${reason}`)
    }
  }

  if (buildSucceeded === null) {
    return failed('输出里没有 build-finished，无法判断这次编译是否成功')
  }

  const exitFailed = capture.exitCode !== null && capture.exitCode !== 0
  if (buildSucceeded && exitFailed) {
    return failed(`cargo 报告编译成功，退出码却是 ${String(capture.exitCode)}`)
  }
  if (!buildSucceeded && capture.exitCode === 0) {
    return failed('cargo 报告编译失败，退出码却是 0')
  }

  if (buildSucceeded) {
    // 编译成功却带着 error 级别诊断，两边的说法互相矛盾，不猜哪个对。
    if (diagnostics.some((diagnostic) => diagnostic.level === 'error')) {
      return failed('cargo 报告编译成功，diagnostics 里却有 error 级别的一条')
    }
    return { status: 'ok', diagnostics, errorReason: null }
  }

  return { status: 'compile_error', diagnostics, errorReason: null }
}

/**
 * 从被预算掐断的编译输出里取出**已经完整到达**的 **Diagnostic**（规格「保留已捕获的输出」）。
 *
 * 只读完整行：没有换行的最后一段（被截断/掐断的半行）丢掉，遇到第一处读不出来的行就停，
 * 不猜后面的内容。不要求 `build-finished`——超时时它本来就不会出现，`status` 由 worker 落
 * `timeout`。
 */
export function readCompileDiagnosticsPrefix(stdout: string): Diagnostic[] {
  const lines = stdout.split('\n')
  if (lines.length > 0 && lines[lines.length - 1] !== '') lines.pop()

  const diagnostics: Diagnostic[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = (lines[index] ?? '').trimEnd()
    if (line === '') continue

    const event = parseJsonObject(line)
    if (event === null) break
    const reason = event['reason']
    if (typeof reason !== 'string') break
    if (reason !== 'compiler-message') continue

    const diagnostic = readDiagnostic(event['message'], index + 1)
    if (diagnostic === null) continue
    if (typeof diagnostic === 'string') break
    diagnostics.push(diagnostic)
  }
  return diagnostics
}

/** 读一条 cargo `message`；不是对象或不该算作 **Diagnostic** 时返回 null，字段不自洽时返回原因。 */
function readDiagnostic(message: unknown, lineNumber: number): Diagnostic | null | string {
  if (!isRecord(message)) return `第 ${lineNumber} 行的 compiler-message 没有 message 对象`

  const level = message['level']
  if (level === 'failure-note') return null
  if (typeof level !== 'string' || !DIAGNOSTIC_LEVELS.includes(level as DiagnosticLevel)) {
    return `第 ${lineNumber} 行的诊断级别是未收录的 ${String(level)}`
  }

  const rendered = message['rendered']
  const text = message['message']
  if (typeof rendered !== 'string' || typeof text !== 'string') {
    return `第 ${lineNumber} 行的诊断缺 rendered 或 message 字符串`
  }

  const spans = message['spans']
  if (!Array.isArray(spans)) return `第 ${lineNumber} 行的诊断缺 spans 数组`

  const mappedSpans: DiagnosticSpan[] = []
  for (const span of spans) {
    if (!isRecord(span)) return `第 ${lineNumber} 行的诊断里有非对象的 span`
    const spanOrReason = readSpan(span, lineNumber)
    if (typeof spanOrReason === 'string') return spanOrReason
    mappedSpans.push(spanOrReason)
  }

  const codeField = message['code']
  let code: string | null = null
  if (codeField !== null && codeField !== undefined) {
    if (!isRecord(codeField) || typeof codeField['code'] !== 'string') {
      return `第 ${lineNumber} 行的诊断 code 不是 {code: string}`
    }
    code = codeField['code']
  }

  return {
    level: level as DiagnosticLevel,
    code,
    message: text,
    rendered,
    spans: mappedSpans,
  }
}

function readSpan(span: Record<string, unknown>, lineNumber: number): DiagnosticSpan | string {
  const lineStart = span['line_start']
  const columnStart = span['column_start']
  const lineEnd = span['line_end']
  const columnEnd = span['column_end']
  if (
    typeof lineStart !== 'number' ||
    typeof columnStart !== 'number' ||
    typeof lineEnd !== 'number' ||
    typeof columnEnd !== 'number'
  ) {
    return `第 ${lineNumber} 行的诊断里有 span 缺行列数字`
  }
  return { lineStart, columnStart, lineEnd, columnEnd }
}

function parseJsonObject(line: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(line)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function failed(reason: string): CompileOutcome {
  return { status: 'test_error', diagnostics: [], errorReason: reason }
}
