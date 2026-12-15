import { afterEach, describe, expect, it } from 'vitest'

import { draftKey, loadDraft, saveDraft } from './drafts'

afterEach(() => {
  localStorage.clear()
})

describe('草稿', () => {
  it('每个 Exercise 一份 draft:<exerciseId>，空字符串也是合法草稿', () => {
    expect(draftKey('basics-01')).toBe('draft:basics-01')

    saveDraft('basics-01', 'fn main() { /* basics-01 */ }')
    saveDraft('basics-02', 'fn main() { /* basics-02 */ }')

    expect(localStorage.getItem('draft:basics-01')).toBe('fn main() { /* basics-01 */ }')
    expect(localStorage.getItem('draft:basics-02')).toBe('fn main() { /* basics-02 */ }')
    expect(loadDraft('basics-01')).toBe('fn main() { /* basics-01 */ }')

    saveDraft('basics-01', '')
    expect(loadDraft('basics-01')).toBe('')
    expect(loadDraft('没有草稿的题')).toBeNull()
  })
})
