import type { Feedback } from '../feedback/types'

const LEARNER_ID_KEY = 'learnerId'

/** 前端生成并持久化的匿名标识；服务端只用它做限流与缓存归属（`docs/spec.md` §5.1）。 */
export function getLearnerId(): string {
  const existing = localStorage.getItem(LEARNER_ID_KEY)
  if (existing !== null && existing !== '') return existing

  const created = randomId()
  localStorage.setItem(LEARNER_ID_KEY, created)
  return created
}

/** 点一次「运行」：同步等待，最长 30 秒（`docs/spec.md` §2）。 */
export async function runExercise(exerciseId: string, code: string): Promise<Feedback> {
  const response = await fetch('/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ exerciseId, code, learnerId: getLearnerId() }),
  })

  if (!response.ok) {
    throw new Error(`运行请求失败（HTTP ${response.status}）`)
  }

  return (await response.json()) as Feedback
}

function randomId(): string {
  // 非安全上下文（例如 http 且不是 localhost）没有 crypto.randomUUID，留一个降级分支。
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}
