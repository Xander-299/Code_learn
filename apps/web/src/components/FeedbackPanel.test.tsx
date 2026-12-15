import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { Feedback, RunStatus } from '../feedback/types'
import { FeedbackPanel } from './FeedbackPanel'

afterEach(() => {
  cleanup()
})

function feedbackWith(status: RunStatus): Feedback {
  return {
    runId: '8d2f',
    status,
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    durationMs: 1,
    toolchain: 'rustc 1.83.0',
  }
}

describe('FeedbackPanel', () => {
  it.each<RunStatus>([
    'passed',
    'compile_error',
    'test_failed',
    'test_error',
    'timeout',
    'quota',
  ])('六种状态 %s 都能渲染出状态说明', (status) => {
    render(<FeedbackPanel feedback={feedbackWith(status)} />)

    const panel = screen.getByRole('region', { name: 'Feedback' })
    expect(panel.textContent).toContain('状态：')
    expect(panel.textContent).not.toContain('undefined')
  })

  it('渲染 Diagnostic 原文、stdout 与逐条测试结果（含 Test Label 与 panic）', () => {
    const feedback: Feedback = {
      ...feedbackWith('test_failed'),
      diagnostics: [
        {
          level: 'error',
          code: 'E0308',
          message: 'mismatched types',
          rendered: 'error[E0308]: mismatched types\n --> src/main.rs:6:5',
          spans: [{ lineStart: 6, columnStart: 5, lineEnd: 6, columnEnd: 24 }],
        },
      ],
      stdout: 'hello rust\n',
      tests: [
        {
          name: 'counts_three_words',
          label: '三个单词按空白切开，应返回 3',
          status: 'passed',
        },
        {
          name: 'collapses_runs_of_whitespace',
          label: '多个连续空格只算一个分隔，首尾空白不算单词',
          status: 'failed',
          panic: 'assertion `left == right` failed\n  left: 5\n right: 2',
        },
      ],
    }

    render(<FeedbackPanel feedback={feedback} />)

    const panel = screen.getByRole('region', { name: 'Feedback' })
    expect(panel.textContent).toContain('error[E0308]: mismatched types\n --> src/main.rs:6:5')
    expect(panel.textContent).toContain('hello rust')
    expect(panel.textContent).toContain('三个单词按空白切开，应返回 3')
    expect(panel.textContent).toContain('多个连续空格只算一个分隔，首尾空白不算单词')
    expect(panel.textContent).toContain('未通过')
    expect(panel.textContent).toContain('left: 5')
  })

  it('平台自身的失败与学员代码的失败用不同状态文案，超时有超时措辞', () => {
    const { rerender } = render(<FeedbackPanel feedback={feedbackWith('compile_error')} />)
    const compileError = screen.getByRole('region', { name: 'Feedback' }).textContent
    expect(compileError).toContain('编译失败')
    expect(compileError).not.toContain('运行环境出错')

    rerender(<FeedbackPanel feedback={feedbackWith('test_error')} />)
    const platformError = screen.getByRole('region', { name: 'Feedback' }).textContent
    expect(platformError).toContain('运行环境出错')
    expect(platformError).not.toContain('编译失败')

    rerender(<FeedbackPanel feedback={feedbackWith('timeout')} />)
    expect(screen.getByRole('region', { name: 'Feedback' }).textContent).toContain('超时')
  })
})
