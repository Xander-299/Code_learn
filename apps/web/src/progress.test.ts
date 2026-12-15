import { afterEach, describe, expect, it } from 'vitest'

import { loadProgress, progressKey, recordRunProgress } from './progress'

afterEach(() => {
  localStorage.clear()
})

describe('进度缓存', () => {
  it('存在 progress:<learnerId> 下，按 Exercise 记录 passed 或 attempted', () => {
    const learnerId = 'learner-1'
    expect(progressKey(learnerId)).toBe('progress:learner-1')

    expect(recordRunProgress(learnerId, 'basics-01', 'compile_error')).toEqual({
      'basics-01': 'attempted',
    })
    expect(recordRunProgress(learnerId, 'basics-02', 'test_failed')).toEqual({
      'basics-01': 'attempted',
      'basics-02': 'attempted',
    })
    expect(recordRunProgress(learnerId, 'ownership-01', 'timeout')).toEqual({
      'basics-01': 'attempted',
      'basics-02': 'attempted',
      'ownership-01': 'attempted',
    })
    expect(JSON.parse(localStorage.getItem('progress:learner-1') ?? 'null')).toEqual({
      'basics-01': 'attempted',
      'basics-02': 'attempted',
      'ownership-01': 'attempted',
    })
  })

  it('passed 是完成态，不被后续失败降级；平台错误与配额不改变进度', () => {
    const learnerId = 'learner-2'
    expect(recordRunProgress(learnerId, 'basics-01', 'passed')).toEqual({
      'basics-01': 'passed',
    })
    expect(recordRunProgress(learnerId, 'basics-01', 'test_failed')).toEqual({
      'basics-01': 'passed',
    })
    expect(recordRunProgress(learnerId, 'basics-01', 'timeout')).toEqual({
      'basics-01': 'passed',
    })
    expect(recordRunProgress(learnerId, 'basics-02', 'test_error')).toEqual({
      'basics-01': 'passed',
    })
    expect(recordRunProgress(learnerId, 'basics-02', 'quota')).toEqual({
      'basics-01': 'passed',
    })
  })

  it('损坏或形状不对的进度值被忽略，不拖垮界面', () => {
    localStorage.setItem('progress:learner-3', 'not json')
    expect(loadProgress('learner-3')).toEqual({})

    localStorage.setItem(
      'progress:learner-3',
      JSON.stringify({ 'basics-01': 'passed', 'basics-02': 'unknown', 'basics-03': 42 }),
    )
    expect(loadProgress('learner-3')).toEqual({ 'basics-01': 'passed' })
  })
})
