/**
 * 每道 **Exercise** 一份草稿，存在浏览器本地（`docs/spec.md` §7）。
 * 键固定为 `draft:<exerciseId>`。
 */

const DRAFT_KEY_PREFIX = 'draft:'

export function draftKey(exerciseId: string): string {
  return `${DRAFT_KEY_PREFIX}${exerciseId}`
}

/** 没有草稿返回 null；空字符串是 Learner 删光代码后的合法草稿，不能用真值判断。 */
export function loadDraft(exerciseId: string): string | null {
  return localStorage.getItem(draftKey(exerciseId))
}

export function saveDraft(exerciseId: string, code: string): void {
  localStorage.setItem(draftKey(exerciseId), code)
}
