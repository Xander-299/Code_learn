import {
  DEFAULT_LIMITS,
  readRequest,
  readResult,
  type Feedback,
  type HiddenTests,
  type Limits,
  type ResultMessage,
  type RunRequest,
} from '@code-learn/executor'

/**
 * Web 与 runner 之间的本机行协议（`docs/spec.md` §8）。
 *
 * 它只跑在 **unix socket** 上：连接建立后，客户端发一行，runner 回一行，然后关闭连接。
 * `run` 与 `cancel` 用同一份请求形状；一次请求只占一条连接，取消因此不用在一条被长 Run
 * 占住的连接上抢通道。
 *
 * Request:
 *   {"type":"run","runId":"<learner>:<run>","source":"...","tests":null|{"module":"...","code":"..."},"limits":{"compileMs":30000,"runMs":5000}}
 *   {"type":"cancel","runId":"<learner>:<run>"}
 *
 * Response:
 *   {"type":"result","runId":"...", ...执行器 Feedback 的字段, "coldStart":true|false}
 *   {"type":"error","message":"..."}
 *   {"type":"cancelled","runId":"..."}
 *
 * 这些消息不经过网络，但仍按不可信输入解析：字段类型不对就回错，不把半条消息猜成一次 Run。
 * `run` 的字段校验复用执行器的 `readRequest`/`readResult`，避免 Web→runner 与
 * runner→worker 两条接口各写一套结构判断。
 */

/** 单行上限（UTF-8 字节）。合法请求是 64 KiB 源码的最坏 JSON 转义加一份题库测试。 */
export const MAX_RUNNER_LINE_BYTES = 2 * 1024 * 1024

/** Web 的输入上限（`docs/spec.md` §5.1）：runner 不因为调用方是 Web 就跳过这层校验。 */
export const MAX_SOURCE_BYTES = 64 * 1024

/** Hidden Test 由题库提供；这个上限远大于现有题库，只用来挡住失控消息。 */
export const MAX_HIDDEN_TEST_BYTES = 512 * 1024

/** 学员标识最多 128 字符，转义 `%` 与 `:` 后最长三倍；再加上本次 Run 的编号。 */
export const MAX_RUN_ID_BYTES = 512

export type RunnerRequest =
  | { type: 'run'; runId: string; source: string; tests: HiddenTests | null; limits: Limits }
  | { type: 'cancel'; runId: string }

export interface RunnerReply {
  type: 'error'
  message: string
}

export interface RunnerCancelReply {
  type: 'cancelled'
  runId: string
}

export type RunnerResult = {
  feedback: Feedback
  coldStart: boolean
}

/** 解析一行客户端消息。返回字符串表示拒绝原因，调用方把它写回 `error` 行。 */
export function readRunnerRequest(line: string): RunnerRequest | string {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return `请求不是 JSON：${preview(line)}`
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return `请求不是 JSON 对象：${preview(line)}`
  }
  const value = parsed as Record<string, unknown>

  if (value['type'] === 'cancel') {
    return readCancel(value)
  }

  // `readRequest` 是执行器行协议的结构校验；这里再检查 Web 才有的输入上限。
  // 这会多解析一次 JSON，是复用同一份结构校验（而不是在 runner 再抄一套）的代价。
  const request = readRequest(line)
  if (typeof request === 'string') return request

  if (typeof request.runId !== 'string' || request.runId === '') return '请求行缺少 runId 字符串'
  if (Buffer.byteLength(request.runId, 'utf8') > MAX_RUN_ID_BYTES) {
    return `runId 超过 ${MAX_RUN_ID_BYTES} 字节`
  }
  if (Buffer.byteLength(request.source, 'utf8') > MAX_SOURCE_BYTES) {
    return `source 超过 ${MAX_SOURCE_BYTES} 字节`
  }
  if (request.tests !== null && Buffer.byteLength(request.tests.code, 'utf8') > MAX_HIDDEN_TEST_BYTES) {
    return `tests.code 超过 ${MAX_HIDDEN_TEST_BYTES} 字节`
  }
  if (!validLimits(request.limits)) {
    return `limits 超出规格上限：${JSON.stringify(request.limits)}`
  }
  return request
}

function readCancel(value: Record<string, unknown>): RunnerRequest | string {
  const runId = value['runId']
  if (typeof runId !== 'string' || runId === '') return 'cancel 行缺少 runId 字符串'
  if (Buffer.byteLength(runId, 'utf8') > MAX_RUN_ID_BYTES) {
    return `runId 超过 ${MAX_RUN_ID_BYTES} 字节`
  }
  return { type: 'cancel', runId }
}

function validLimits(limits: Limits): boolean {
  return (
    Number.isFinite(limits.compileMs) &&
    Number.isFinite(limits.runMs) &&
    limits.compileMs > 0 &&
    limits.runMs > 0 &&
    limits.compileMs <= DEFAULT_LIMITS.compileMs &&
    limits.runMs <= DEFAULT_LIMITS.runMs
  )
}

export function encodeRunLine(request: RunRequest): string {
  return `${JSON.stringify(request)}\n`
}

export function encodeCancelLine(runId: string): string {
  return `${JSON.stringify({ type: 'cancel', runId })}\n`
}

export function encodeErrorLine(message: string): string {
  return `${JSON.stringify({ type: 'error', message } satisfies RunnerReply)}\n`
}

export function encodeCancelReplyLine(runId: string): string {
  return `${JSON.stringify({ type: 'cancelled', runId } satisfies RunnerCancelReply)}\n`
}

export function encodeResultLine(feedback: Feedback, coldStart: boolean): string {
  const message: ResultMessage = { type: 'result', ...feedback }
  return `${JSON.stringify({ ...message, coldStart })}\n`
}

/** 读一行响应。`requestId` 就是这次请求的 `runId`，回错了对象不能当成自己的结果。 */
export function readRunnerReply(line: string, expectedRunId: string): RunnerResult | string {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    return `响应不是 JSON：${preview(line)}`
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return `响应不是 JSON 对象：${preview(line)}`
  }
  const value = parsed as Record<string, unknown>
  if (value['type'] === 'error') {
    return typeof value['message'] === 'string' ? `runner 拒绝请求：${value['message']}` : 'runner 返回了没有原因的 error'
  }
  if (value['type'] !== 'result') {
    return `响应的 type 不是 result：${preview(line)}`
  }
  const feedback = readResult(line, expectedRunId)
  if (typeof feedback === 'string') return feedback
  if (typeof value['coldStart'] !== 'boolean') return '响应行缺少 coldStart 布尔值'
  return { feedback, coldStart: value['coldStart'] }
}

function preview(line: string): string {
  return line.length <= 120 ? line : `${line.slice(0, 117)}...`
}
