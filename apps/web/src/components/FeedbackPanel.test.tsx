import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DiagnosticLocation, Feedback, RunStatus } from '../feedback/types'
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

const PANIC_WITH_HARNESS_HEADER = `thread '__hidden_tests::collapses_runs_of_whitespace' panicked at src/main.rs:19:5:
assertion \`left == right\` failed
  left: 5
 right: 2
note: run with \`RUST_BACKTRACE=1\` environment variable to display a backtrace`

describe('FeedbackPanel', () => {
  it.each<[RunStatus, string, string]>([
    ['passed', '通过', 'success'],
    ['compile_error', '编译失败', 'learner'],
    ['test_failed', '测试未通过', 'learner'],
    ['test_error', '运行环境出错', 'platform'],
    ['timeout', '超时', 'timeout'],
    ['quota', '稍后再试', 'notice'],
  ])('状态 %s 渲染 %s 的标题与对应视觉语气', (status, title, tone) => {
    const { container } = render(<FeedbackPanel feedback={feedbackWith(status)} />)

    const panel = screen.getByRole('region', { name: 'Feedback' })
    expect(panel.textContent).toContain(title)
    expect(
      container.querySelector('.feedback__status-card')?.getAttribute('data-tone'),
    ).toBe(tone)
  })

  it('全部通过时即使没有 Diagnostic 与测试，也给出明确的「通过」状态', () => {
    const { container } = render(<FeedbackPanel feedback={feedbackWith('passed')} />)

    const card = container.querySelector('.feedback__status-card')
    expect(card?.getAttribute('data-status')).toBe('passed')
    expect(card?.getAttribute('data-tone')).toBe('success')
    expect(card?.textContent).toContain('通过')
    expect(card?.textContent).toContain('这次 Run 已通过全部判定')
    expect(screen.queryByRole('heading', { name: 'Diagnostic' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Hidden Test' })).toBeNull()
  })

  it('全部通过且响应附带 sampleSolution 时展示 Sample Solution，并标注这只是其中一种写法', () => {
    const sampleSolution = 'fn main() {\n    println!("one possible solution");\n}\n'
    render(
      <FeedbackPanel
        feedback={{ ...feedbackWith('passed'), sampleSolution }}
      />,
    )

    const panel = screen.getByRole('region', { name: 'Feedback' })
    expect(panel.textContent).toContain('Sample Solution')
    expect(panel.textContent).toContain('这只是其中一种写法')
    expect(panel.textContent).toContain('one possible solution')
  })

  it.each<RunStatus>([
    'compile_error',
    'test_failed',
    'test_error',
    'timeout',
    'quota',
  ])('未通过状态 %s 即使响应误带 sampleSolution 也永不展示', (status) => {
    render(
      <FeedbackPanel
        feedback={{
          ...feedbackWith(status),
          sampleSolution: 'LEAKED_SAMPLE_SOLUTION',
        }}
      />,
    )

    const panel = screen.getByRole('region', { name: 'Feedback' })
    expect(panel.textContent).not.toContain('Sample Solution')
    expect(panel.textContent).not.toContain('LEAKED_SAMPLE_SOLUTION')
    expect(panel.textContent).not.toContain('这只是其中一种写法')
  })

  it('平台出错与学员代码失败在措辞和视觉语气上明确区分', () => {
    const { container, rerender } = render(
      <FeedbackPanel feedback={feedbackWith('compile_error')} />,
    )
    const learnerCard = container.querySelector('.feedback__status-card')
    expect(learnerCard?.getAttribute('data-tone')).toBe('learner')
    expect(learnerCard?.textContent).toContain('你的代码没有通过编译')
    expect(learnerCard?.textContent).not.toContain('平台的问题')

    rerender(<FeedbackPanel feedback={feedbackWith('test_error')} />)
    const platformCard = container.querySelector('.feedback__status-card')
    expect(platformCard?.getAttribute('data-tone')).toBe('platform')
    expect(platformCard?.textContent).toContain('运行环境出错')
    expect(platformCard?.textContent).toContain('平台的问题，不是你的代码错误')
    expect(platformCard?.textContent).not.toContain('你的代码没有通过编译')
  })

  it('超时给出专门说明，指向死循环或死锁，而不是笼统的失败', () => {
    render(<FeedbackPanel feedback={feedbackWith('timeout')} />)

    const panel = screen.getByRole('region', { name: 'Feedback' })
    expect(panel.textContent).toContain('超时')
    expect(panel.textContent).toContain('编译或运行')
    expect(panel.textContent).toContain('排队')
    expect(panel.textContent).toContain('平台繁忙')
    expect(panel.textContent).toContain('死循环')
    expect(panel.textContent).toContain('死锁')
    expect(panel.textContent).not.toContain('测试未通过')
  })

  it('默认显示 Diagnostic 原文，并把源码位置变成可点击的跳转入口', () => {
    const rendered =
      'error[E0308]: mismatched types\n' +
      ' --> src/main.rs:6:5\n' +
      '  |\n' +
      '6 |     let total: u32 = "wrong";\n' +
      '  |                      ^^^^^^^ expected `u32`, found `&str`\n' +
      'help: see src/main.rs:2:1'
    const feedback: Feedback = {
      ...feedbackWith('compile_error'),
      diagnostics: [
        {
          level: 'error',
          code: 'E0308',
          message: 'mismatched types',
          rendered,
          spans: [{ lineStart: 6, columnStart: 5, lineEnd: 6, columnEnd: 24 }],
        },
      ],
    }
    const onLocation = vi.fn<(location: DiagnosticLocation) => void>()
    const { container } = render(
      <FeedbackPanel feedback={feedback} onDiagnosticLocation={onLocation} />,
    )

    expect(container.querySelector('pre.feedback__rendered')?.textContent).toBe(rendered)
    fireEvent.click(screen.getByRole('button', { name: 'src/main.rs:6:5' }))
    expect(onLocation).toHaveBeenLastCalledWith({ line: 6, column: 5 })

    fireEvent.click(screen.getByRole('button', { name: 'src/main.rs:2:1' }))
    expect(onLocation).toHaveBeenLastCalledWith({ line: 2, column: 1 })
    expect(onLocation).toHaveBeenCalledTimes(2)
  })

  it('展示学员程序的标准输出与标准错误，被截断时明确说明内容不完整', () => {
    const feedback: Feedback = {
      ...feedbackWith('timeout'),
      stdout: 'hello rust\n',
      stderr: 'thread warning\n',
      truncated: { stdout: true, stderr: true },
    }
    const { rerender } = render(<FeedbackPanel feedback={feedback} />)

    expect(screen.getByRole('region', { name: '标准输出' }).textContent).toContain(
      'hello rust',
    )
    expect(screen.getByRole('region', { name: '标准错误' }).textContent).toContain(
      'thread warning',
    )
    const notes = screen.getAllByRole('note')
    expect(notes).toHaveLength(1)
    expect(notes[0]?.textContent).toBe(
      '这次 Run 的输出超过上限，已被截断；反馈内容可能不完整。',
    )

    rerender(
      <FeedbackPanel
        feedback={{
          ...feedback,
          truncated: { stdout: false, stderr: false },
        }}
      />,
    )
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('截断标志为真但对应输出为空时，不渲染空的输出区块也不谎称学员打印超限', () => {
    const feedback: Feedback = {
      ...feedbackWith('timeout'),
      stdout: '',
      stderr: '',
      truncated: { stdout: true, stderr: true },
    }
    const { rerender } = render(<FeedbackPanel feedback={feedback} />)

    expect(screen.getByRole('note').textContent).toBe(
      '这次 Run 的输出超过上限，已被截断；反馈内容可能不完整。',
    )
    expect(screen.queryByRole('region', { name: '标准输出' })).toBeNull()
    expect(screen.queryByRole('region', { name: '标准错误' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Feedback' }).textContent).not.toContain(
      '标准输出超过',
    )

    rerender(
      <FeedbackPanel
        feedback={{
          ...feedback,
          truncated: { stdout: false, stderr: false },
        }}
      />,
    )
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('每条失败 Hidden Test 都显示 Test Label、期望值与实际值，并隐藏 harness 外壳', () => {
    const feedback: Feedback = {
      ...feedbackWith('test_failed'),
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
          panic: PANIC_WITH_HARNESS_HEADER,
        },
        {
          name: 'empty_text_is_zero',
          label: '空文本应返回 0',
          status: 'failed',
          panic:
            "thread '__hidden_tests::empty_text_is_zero' panicked at src/main.rs:25:5:\n" +
            'assertion `left == right` failed\n  left: 1\n right: 3',
        },
      ],
    }
    render(<FeedbackPanel feedback={feedback} />)

    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0]?.textContent).toContain('三个单词按空白切开，应返回 3')
    expect(items[0]?.textContent).toContain('通过')
    expect(items[0]?.querySelector('dl')).toBeNull()

    const firstFailed = items[1]
    expect(firstFailed?.textContent).toContain(
      '多个连续空格只算一个分隔，首尾空白不算单词',
    )
    expect(firstFailed?.textContent).toContain('未通过')
    expect(within(firstFailed as HTMLElement).getByText('期望值').nextElementSibling?.textContent).toBe(
      '2',
    )
    expect(within(firstFailed as HTMLElement).getByText('实际值').nextElementSibling?.textContent).toBe(
      '5',
    )
    expect(firstFailed?.textContent).toContain('assertion `left == right` failed')
    expect(firstFailed?.textContent).not.toContain('__hidden_tests')
    expect(firstFailed?.textContent).not.toContain('src/main.rs:19:5')
    expect(firstFailed?.textContent).not.toContain('RUST_BACKTRACE')

    const secondFailed = items[2]
    expect(secondFailed?.textContent).toContain('空文本应返回 0')
    expect(within(secondFailed as HTMLElement).getByText('期望值').nextElementSibling?.textContent).toBe(
      '3',
    )
    expect(within(secondFailed as HTMLElement).getByText('实际值').nextElementSibling?.textContent).toBe(
      '1',
    )
    expect(secondFailed?.textContent).not.toContain('__hidden_tests')
    expect(secondFailed?.textContent).not.toContain('src/main.rs:25:5')
  })

  it('judge: tests 注入模块编译失败而没有可见的 error 级 Diagnostic 时给出安全提示', () => {
    const feedback: Feedback = {
      ...feedbackWith('compile_error'),
      diagnostics: [
        {
          level: 'warning',
          code: 'unused_variables',
          message: 'unused variable: `x`',
          rendered: 'warning: unused variable: `x`\n --> src/main.rs:2:9',
          spans: [{ lineStart: 2, columnStart: 9, lineEnd: 2, columnEnd: 10 }],
        },
      ],
    }
    render(<FeedbackPanel feedback={feedback} />)

    const note = screen.getByRole('note')
    expect(note.textContent).toContain('Hidden Test')
    expect(note.textContent).toContain('函数名、参数和返回类型')
    expect(note.textContent).toContain('Goal')
  })
})
