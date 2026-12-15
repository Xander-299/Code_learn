import type { RunStatus } from './feedback/types'

/**
 * 进度只是显示用的缓存（`docs/spec.md` §7），存在浏览器本地，键为
 * `progress:<learnerId>`，值是 `{ exerciseId: 'passed' | 'attempted' }`。
 */

export type ExerciseProgress = 'passed' | 'attempted'

export type Progress = Record<string, ExerciseProgress>

const PROGRESS_KEY_PREFIX = 'progress:'

export function progressKey(learnerId: string): string {
  return `${PROGRESS_KEY_PREFIX}${learnerId}`
}

export function loadProgress(learnerId: string): Progress {
  const raw = localStorage.getItem(progressKey(learnerId))
  if (raw === null) return {}

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return {}
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {}
  }

  const progress: Progress = {}
  for (const [exerciseId, value] of Object.entries(parsed)) {
    if (value === 'passed' || value === 'attempted') {
      progress[exerciseId] = value
    }
  }
  return progress
}

/**
 * 记录一次 Run 完成后的展示状态。
 *
 * - `passed` 是完成态：之后再来一次失败的 Run 也不会把它降成 `attempted`。
 * - `compile_error` / `test_failed` / `timeout` 是 Learner 的代码没有通过判定，记 `attempted`。
 * - `test_error` / `quota` 是平台的问题，不代表 Learner 尝试过这道题，保持原状。
 */
export function recordRunProgress(
  learnerId: string,
  exerciseId: string,
  status: RunStatus,
): Progress {
  const current = loadProgress(learnerId)
  const next = progressAfterRun(current[exerciseId], status)
  if (next === undefined || next === current[exerciseId]) return current

  const updated: Progress = { ...current, [exerciseId]: next }
  localStorage.setItem(progressKey(learnerId), JSON.stringify(updated))
  return updated
}

export function progressAfterRun(
  previous: ExerciseProgress | undefined,
  status: RunStatus,
): ExerciseProgress | undefined {
  if (status === 'passed') return 'passed'
  if (previous === 'passed') return 'passed'

  switch (status) {
    case 'compile_error':
    case 'test_failed':
    case 'timeout':
      return 'attempted'
    case 'test_error':
    case 'quota':
      return undefined
  }
}
