import type {
  Diagnostic,
  DiagnosticLevel,
  DiagnosticSpan,
  Feedback,
  RunStatus,
  TestResult,
  Truncation,
} from './feedback.js'
import { excerpt } from './text.js'

/**
 * 宿主与容器里的 worker 之间的行协议：**JSON Lines over stdin/stdout**，一行一条消息，
 * 一问一答按 `runId` 配对（[`executor-contract` 的「协议」一节](../../../.scratch/executor-contract/spec.md)）。
 *
 * 这个文件只认得**线上**的形状，不认得容器、cargo 或题库：宿主的驱动层与容器里的 worker
 * 共用它，所以「谁在解析」不会两处各写一套。诊断的语义（哪条算 **Diagnostic**）仍由
 * `parseCompile.ts` 判定；这里只做结构校验。
 *
 * 两条约定：
 *
 * - **stdout 只走协议。** cargo 的输出一律被 worker 收进自己手里，绝不落到容器的 stdout 上，
 *   否则诊断文本里随便一个换行就能插进一条假消息。
 * - **读不出来就是不认。** 半行、字段类型不对、`runId` 对不上，都返回人读的原因，由调用方
 *   落成 `test_error`；这里不猜一个判定出来。
 */

/** 请求里可带的一组 **Hidden Test**：模块名与测试代码。注入由 worker 在写 crate 时做（ADR 0006）。 */
export interface HiddenTests {
  module: string
  code: string
}

/** 两段预算（规格「资源上限」）。字段进协议，由 worker 施加（`src/phaseRunner.ts`）。 */
export interface Limits {
  compileMs: number
  runMs: number
}

/** 规格「资源上限」表里的编译 30 s / 运行 5 s。 */
export const DEFAULT_LIMITS: Limits = { compileMs: 30_000, runMs: 5_000 }

/** 一行 `run` 请求。 */
export interface RunRequest {
  type: 'run'
  runId: string
  source: string
  tests: HiddenTests | null
  limits: Limits
}

/** worker 启动后发的第一行：容器里的工具链版本。 */
export interface ReadyMessage {
  type: 'ready'
  toolchain: string
}

/** `worker` 消息里的一个文件：相对路径 + gzip 后 base64 的正文。 */
export interface WorkerFile {
  name: string
  body: string
}

/**
 * 容器启动后的**第一条 stdin 消息**：把 worker 的构建产物送进容器（`src/workerBundle.ts`）。
 *
 * 只读根文件系统让 02c 的 `docker cp` 失效，所以要有一条把 worker 送进去的路。它只在
 * 「驱动 → 容器」方向、会话最开始出现一次；之后仍是 `run` / `result` 的一问一答。
 */
export interface WorkerMessage {
  type: 'worker'
  files: WorkerFile[]
}

/**
 * 一行 `result` 响应：**Feedback** 加上 `type`，字段与执行器契约的响应行一一对应。
 *
 * 不做成 `interface ResultMessage extends Feedback`：那样 `type` 会混进 **Feedback** 的字段集，
 * 让「Feedback 是契约、type 是传输层的信封」这件事在类型上就看不见。
 */
export interface ResultMessage {
  type: 'result'
  runId: string
  status: RunStatus
  compileMs: number
  runMs: number | null
  toolchain: string
  diagnostics: Diagnostic[]
  stdout: string
  stderr: string
  tests: TestResult[]
  truncated: Truncation
}

/** 状态取值（规格「协议」）。**配额**不在这里——执行器不知道用户是谁。 */
export const RUN_STATUSES: readonly RunStatus[] = [
  'passed',
  'compile_error',
  'test_failed',
  'test_error',
  'timeout',
]

/** 诊断级别取值（**Diagnostic**）。响应行的诊断不经过 `parseCompile`，这道闸门只能在这里。 */
const DIAGNOSTIC_LEVELS: readonly DiagnosticLevel[] = ['error', 'warning', 'note', 'help']

/** 把一条消息编成一行。`JSON.stringify` 会把源码里的换行转义，所以一条消息永远只占一行。 */
export function encodeLine(
  message: ReadyMessage | RunRequest | ResultMessage | WorkerMessage,
): string {
  return `${JSON.stringify(message)}\n`
}

/**
 * 把一行读成消息：结构不对就返回人读的原因（给驱动层写日志、落 `test_error`），不抛异常。
 *
 * `expectedRunId` 是**配对**的判据：响应回的不是我们刚问的那一次，就是协议坏了，
 * 不能把别人的结果当成自己的。
 */
export function readReady(line: string): ReadyMessage | string {
  const value = parseObject(line)
  if (value === null) return `不是 JSON 对象：${excerpt(line, 120)}`
  if (value['type'] !== 'ready') return `第一行不是 ready：${excerpt(line, 120)}`
  const toolchain = value['toolchain']
  if (typeof toolchain !== 'string' || toolchain === '') return 'ready 行没有工具链版本字符串'
  return { type: 'ready', toolchain }
}

export function readWorkerMessage(line: string): WorkerMessage | string {
  const value = parseObject(line)
  if (value === null) return `不是 JSON 对象：${excerpt(line, 120)}`
  if (value['type'] !== 'worker') return `消息的 type 不是 worker：${excerpt(line, 120)}`
  const files = value['files']
  if (!Array.isArray(files)) return 'worker 消息的 files 不是数组'
  const parsed: WorkerFile[] = []
  for (const item of files) {
    if (!isRecord(item)) return 'worker 消息的 files 里有非对象'
    const name = item['name']
    const body = item['body']
    if (typeof name !== 'string' || name === '') return 'worker 消息的文件缺 name 字符串'
    if (typeof body !== 'string') return 'worker 消息的文件缺 body 字符串'
    parsed.push({ name, body })
  }
  return { type: 'worker', files: parsed }
}

export function readRequest(line: string): RunRequest | string {
  const value = parseObject(line)
  if (value === null) return `不是 JSON 对象：${excerpt(line, 120)}`
  if (value['type'] !== 'run') return `请求行的 type 不是 run：${excerpt(line, 120)}`

  const runId = value['runId']
  if (typeof runId !== 'string' || runId === '') return '请求行缺少 runId 字符串'

  const source = value['source']
  if (typeof source !== 'string') return '请求行的 source 不是字符串'

  const tests = value['tests']
  let hidden: HiddenTests | null = null
  if (tests !== null) {
    if (!isRecord(tests)) return '请求行的 tests 既不是对象也不是 null'
    const moduleName = tests['module']
    const code = tests['code']
    if (typeof moduleName !== 'string' || typeof code !== 'string') {
      return '请求行的 tests 缺少 module 或 code 字符串'
    }
    hidden = { module: moduleName, code }
  }

  const limits = value['limits']
  if (!isRecord(limits)) return '请求行缺少 limits 对象'
  const compileMs = limits['compileMs']
  const runMs = limits['runMs']
  if (typeof compileMs !== 'number' || typeof runMs !== 'number') {
    return '请求行的 limits 缺少 compileMs 或 runMs 数字'
  }

  return { type: 'run', runId, source, tests: hidden, limits: { compileMs, runMs } }
}

/** 读一行 `result`：结构都对才还原成 **Feedback**，否则返回人读的原因。 */
export function readResult(line: string, expectedRunId: string): Feedback | string {
  const value = parseObject(line)
  if (value === null) return `不是 JSON 对象：${excerpt(line, 120)}`
  if (value['type'] !== 'result') return `响应行的 type 不是 result：${excerpt(line, 120)}`

  const runId = value['runId']
  if (typeof runId !== 'string') return '响应行缺少 runId 字符串'
  if (runId !== expectedRunId) return `响应行的 runId 是 ${runId}，问的是 ${expectedRunId}`

  const status = value['status']
  if (typeof status !== 'string' || !RUN_STATUSES.includes(status as RunStatus)) {
    return `响应行的 status 是未收录的 ${String(status)}`
  }

  const compileMs = value['compileMs']
  if (typeof compileMs !== 'number') return '响应行的 compileMs 不是数字'

  const runMs = value['runMs']
  if (runMs !== null && typeof runMs !== 'number') return '响应行的 runMs 既不是数字也不是 null'

  const toolchain = value['toolchain']
  if (typeof toolchain !== 'string') return '响应行的 toolchain 不是字符串'

  const diagnostics = readDiagnostics(value['diagnostics'])
  if (typeof diagnostics === 'string') return diagnostics

  const stdout = value['stdout']
  const stderr = value['stderr']
  if (typeof stdout !== 'string' || typeof stderr !== 'string') {
    return '响应行的 stdout 或 stderr 不是字符串'
  }

  const tests = readTests(value['tests'])
  if (typeof tests === 'string') return tests

  const truncated = readTruncation(value['truncated'])
  if (typeof truncated === 'string') return truncated

  return {
    runId,
    status: status as RunStatus,
    compileMs,
    runMs,
    toolchain,
    diagnostics,
    stdout,
    stderr,
    tests,
    truncated,
  }
}

/**
 * 把字节流切成行。**跨块的半行必须留在缓冲区里**：一段 UTF-8 文本被 socket 切开是常态，
 * 按块直接 `split('\n')` 会把一行消息劈成两条假消息。
 */
export class LineSplitter {
  private buffer = ''

  push(chunk: string): string[] {
    this.buffer += chunk
    const lines: string[] = []
    let end = this.buffer.indexOf('\n')
    while (end >= 0) {
      lines.push(stripCarriageReturn(this.buffer.slice(0, end)))
      this.buffer = this.buffer.slice(end + 1)
      end = this.buffer.indexOf('\n')
    }
    return lines
  }

  /** 流结束时剩下的半行（没有换行的最后一行）。 */
  flush(): string[] {
    if (this.buffer === '') return []
    const line = stripCarriageReturn(this.buffer)
    this.buffer = ''
    return [line]
  }
}

/** 把一条流按行迭代。两端的驱动与 worker 都用它，免得各写一份排队逻辑。 */
export async function* linesOf(stream: AsyncIterable<string | Buffer>): AsyncGenerator<string> {
  const splitter = new LineSplitter()
  for await (const chunk of stream) {
    const lines = splitter.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'))
    for (const line of lines) yield line
  }
  for (const line of splitter.flush()) yield line
}

function readDiagnostics(value: unknown): Diagnostic[] | string {
  if (!Array.isArray(value)) return '响应行的 diagnostics 不是数组'
  const diagnostics: Diagnostic[] = []
  for (const item of value) {
    if (!isRecord(item)) return '响应行的 diagnostics 里有非对象'
    const level = item['level']
    const code = item['code']
    const message = item['message']
    const rendered = item['rendered']
    if (typeof level !== 'string' || !DIAGNOSTIC_LEVELS.includes(level as DiagnosticLevel)) {
      return `响应行的诊断 level 是未收录的 ${String(level)}`
    }
    if (typeof message !== 'string' || typeof rendered !== 'string') {
      return '响应行的诊断缺 level、message 或 rendered 字符串'
    }
    if (code !== null && typeof code !== 'string') return '响应行的诊断 code 既不是字符串也不是 null'
    const spans = readSpans(item['spans'])
    if (typeof spans === 'string') return spans
    diagnostics.push({ level: level as Diagnostic['level'], code, message, rendered, spans })
  }
  return diagnostics
}

function readSpans(value: unknown): DiagnosticSpan[] | string {
  if (!Array.isArray(value)) return '响应行的诊断 spans 不是数组'
  const spans: DiagnosticSpan[] = []
  for (const item of value) {
    if (!isRecord(item)) return '响应行的诊断里有非对象的 span'
    const lineStart = item['lineStart']
    const columnStart = item['columnStart']
    const lineEnd = item['lineEnd']
    const columnEnd = item['columnEnd']
    if (
      typeof lineStart !== 'number' ||
      typeof columnStart !== 'number' ||
      typeof lineEnd !== 'number' ||
      typeof columnEnd !== 'number'
    ) {
      return '响应行的诊断里有 span 缺行列数字'
    }
    spans.push({ lineStart, columnStart, lineEnd, columnEnd })
  }
  return spans
}

function readTests(value: unknown): TestResult[] | string {
  if (!Array.isArray(value)) return '响应行的 tests 不是数组'
  const tests: TestResult[] = []
  for (const item of value) {
    if (!isRecord(item)) return '响应行的 tests 里有非对象'
    const name = item['name']
    const status = item['status']
    if (typeof name !== 'string') return '响应行的 tests 里有条目缺 name 字符串'
    if (status !== 'passed' && status !== 'failed') {
      return `响应行的 tests 里有条目的 status 是 ${String(status)}`
    }
    const panic = item['panic']
    if (panic !== undefined && typeof panic !== 'string') return '响应行的 tests 里 panic 不是字符串'
    tests.push(panic === undefined ? { name, status } : { name, status, panic })
  }
  return tests
}

function readTruncation(value: unknown): Truncation | string {
  if (!isRecord(value)) return '响应行的 truncated 不是对象'
  const stdout = value['stdout']
  const stderr = value['stderr']
  if (typeof stdout !== 'boolean' || typeof stderr !== 'boolean') {
    return '响应行的 truncated 缺 stdout / stderr 布尔值'
  }
  return { stdout, stderr }
}

function parseObject(line: string): Record<string, unknown> | null {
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

function stripCarriageReturn(line: string): string {
  return line.endsWith('\r') ? line.slice(0, -1) : line
}
