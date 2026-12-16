import type { Feedback } from '../feedback/types'

const LEARNER_ID_KEY = 'learnerId'

/** 服务端没有给 `Retry-After` 时，排队重试的保守间隔。 */
const DEFAULT_RETRY_AFTER_MS = 1_000

/** 一次点击最多因 `quota` 自动重试几次。足够等过正常限流窗口，又不会让异常响应永久挂住。 */
export const DEFAULT_MAX_QUOTA_RETRIES = 6

/** 一次点击累计为 `quota` 等待的上限；覆盖一个 60 秒限流窗口，避免永久等待。 */
export const DEFAULT_MAX_QUEUE_WAIT_MS = 65_000

export interface RunExerciseOptions {
  /**
   * 服务端返回 `quota` 且这次点击还会自动重试时调用。返回 `false` 可停止重试（例如已切题）。
   */
  onQueued?: (retryAfterMs: number) => boolean | void
  /** 等待函数；测试可注入，默认 `setTimeout`。 */
  sleep?: (ms: number) => Promise<void>
  /** 已经切题或卸载时返回 `false`；它会在每次等待前后阻止继续重试。 */
  shouldContinue?: () => boolean
  /** 最多重试几次；默认 {@link DEFAULT_MAX_QUOTA_RETRIES}。 */
  maxQuotaRetries?: number
  /** 累计等待上限（毫秒）；默认 {@link DEFAULT_MAX_QUEUE_WAIT_MS}。 */
  maxQueueWaitMs?: number
}

/** 前端生成并持久化的匿名标识；服务端只用它做限流与缓存归属（`docs/spec.md` §5.1）。 */
export function getLearnerId(): string {
  const existing = localStorage.getItem(LEARNER_ID_KEY)
  if (existing !== null && existing !== '') return existing

  const created = randomId()
  localStorage.setItem(LEARNER_ID_KEY, created)
  return created
}

/**
 * 点一次「运行」。每个 HTTP 请求仍同步等待、最长 30 秒（`docs/spec.md` §2）。
 *
 * 服务端按每分钟 10 次限流，超额的响应是完整的 `quota` Feedback（不是失败）。这里保留
 * 这次点击，按 `Retry-After` 等待后自动重试同一份请求；等待期间用 `onQueued` 告诉界面显示
 * 「排队中」。正常限流最多等一个 60 秒窗口就会恢复；若重试次数或累计等待耗尽，交回最后一份
 * `quota` Feedback 让右栏显示「稍后再试」，而不是永久 pending。切题后 `shouldContinue`
 * 阻止旧点击继续重试。
 */
export async function runExercise(
  exerciseId: string,
  code: string,
  options: RunExerciseOptions = {},
): Promise<Feedback> {
  const body = JSON.stringify({ exerciseId, code, learnerId: getLearnerId() })
  const maxRetries = Math.max(0, Math.floor(options.maxQuotaRetries ?? DEFAULT_MAX_QUOTA_RETRIES))
  const maxQueueWaitMs = Math.max(0, options.maxQueueWaitMs ?? DEFAULT_MAX_QUEUE_WAIT_MS)
  const shouldContinue = options.shouldContinue ?? (() => true)
  let retries = 0
  let queuedWaitMs = 0

  for (;;) {
    const response = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    })

    if (!response.ok) {
      throw new Error(`运行请求失败（HTTP ${response.status}）`)
    }

    const feedback = (await response.json()) as Feedback
    if (feedback.status !== 'quota') return feedback
    if (!shouldContinue()) return feedback

    const retryAfterMs = retryAfterMilliseconds(response)
    if (retries >= maxRetries || queuedWaitMs + retryAfterMs > maxQueueWaitMs) return feedback

    if (options.onQueued?.(retryAfterMs) === false || !shouldContinue()) return feedback
    retries += 1
    await (options.sleep ?? delay)(retryAfterMs)
    queuedWaitMs += retryAfterMs
    if (!shouldContinue()) return feedback
  }
}

function retryAfterMilliseconds(response: Response): number {
  const raw = response.headers?.get('Retry-After')
  if (raw === null || raw === undefined || raw.trim() === '') return DEFAULT_RETRY_AFTER_MS
  const seconds = Number(raw)
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_RETRY_AFTER_MS
  return Math.max(1, Math.round(seconds * 1000))
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function randomId(): string {
  // 非安全上下文（例如 http 且不是 localhost）没有 crypto.randomUUID，留一个降级分支。
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}
