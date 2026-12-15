import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { App } from '../App'
import type { Curriculum } from '../curriculum/types'
import type { Exercise } from '../exercise/types'
import type { Feedback } from '../feedback/types'

// jsdom 的 Range 没有布局矩形；CodeMirror 在诊断跳转后测量滚动位置时会读它。
if (typeof Range !== 'undefined' && typeof Range.prototype.getClientRects !== 'function') {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const curriculum: Curriculum = {
  chapters: [
    {
      id: 'basics',
      title: '变量与类型',
      exercises: [
        { id: 'basics-01', title: '数单词' },
        { id: 'basics-02', title: '温度转换' },
      ],
    },
    {
      id: 'ownership',
      title: '所有权与借用',
      exercises: [{ id: 'ownership-01', title: '最长单词' }],
    },
  ],
}

const exercises: Record<string, Exercise> = {
  'basics-01': {
    id: 'basics-01',
    title: '数单词',
    language: 'rust',
    judge: 'tests',
    goal: '实现 `count_words`，返回按空白切分出的单词个数。',
    startingCode: 'fn main() {\n    // TODO: basics-01\n}\n',
    hints: ['用 `split_whitespace`。'],
  },
  'basics-02': {
    id: 'basics-02',
    title: '温度转换',
    language: 'rust',
    judge: 'tests',
    goal: '实现 `celsius_to_fahrenheit`。',
    startingCode: 'fn main() {\n    // TODO: basics-02\n}\n',
    hints: ['关于 basics-02 的 Hint'],
  },
  'ownership-01': {
    id: 'ownership-01',
    title: '最长单词',
    language: 'rust',
    judge: 'tests',
    goal: '实现 `longest_word`。',
    startingCode: 'fn main() {\n    // TODO: ownership-01\n}\n',
    hints: ['关于 ownership-01 的 Hint'],
  },
}

const testFailedFeedback: Feedback = {
  runId: '8d2f',
  status: 'test_failed',
  diagnostics: [
    {
      level: 'warning',
      code: 'unused_variables',
      message: 'unused variable: `x`',
      rendered: 'warning: unused variable: `x`\n --> src/main.rs:2:9',
      spans: [{ lineStart: 2, columnStart: 9, lineEnd: 2, columnEnd: 10 }],
    },
  ],
  stdout: '3\n',
  stderr: '',
  tests: [
    {
      name: 'collapses_runs_of_whitespace',
      label: '多个连续空格只算一个分隔，首尾空白不算单词',
      status: 'failed',
      panic: 'assertion `left == right` failed\n  left: 5\n right: 2',
    },
  ],
  truncated: { stdout: false, stderr: false },
  durationMs: 812,
  toolchain: 'rustc 1.83.0',
}

function jsonResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  }
}

function stubApi(
  options: {
    feedback?: Feedback
    failCurriculum?: boolean
    run?: () => Promise<Feedback>
    exerciseResponses?: Record<string, Promise<Exercise>>
  } = {},
) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url

    if (url === '/api/curriculum') {
      if (options.failCurriculum === true) {
        return { ok: false, status: 500, json: async () => ({ error: 'boom' }) }
      }
      return jsonResponse(curriculum)
    }

    if (url.startsWith('/api/exercises/')) {
      const id = decodeURIComponent(url.slice('/api/exercises/'.length))
      const override = options.exerciseResponses?.[id]
      if (override !== undefined) {
        return jsonResponse(await override)
      }
      const exercise = exercises[id]
      if (exercise === undefined) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: 'exercise_not_found' }),
        }
      }
      return jsonResponse(exercise)
    }

    if (url === '/api/run' && init?.method === 'POST') {
      if (options.run !== undefined) {
        return jsonResponse(await options.run())
      }
      return jsonResponse(options.feedback ?? testFailedFeedback)
    }

    return { ok: false, status: 404, json: async () => ({ error: 'not_found' }) }
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('题库驱动的三栏界面', () => {
  it('题库加载后仍是三个独立的可命名区域', async () => {
    stubApi()
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })

    expect(screen.getByRole('region', { name: 'Goal' })).toBeTruthy()
    expect(screen.getByRole('region', { name: '代码编辑器' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Feedback' })).toBeTruthy()
    expect(screen.getAllByRole('region')).toHaveLength(3)
  })

  it('左栏按 Chapter 分组列出 Exercise', async () => {
    stubApi()
    render(<App />)

    const nav = await screen.findByRole('navigation', { name: 'Chapter' })
    expect(nav.textContent).toContain('变量与类型')
    expect(nav.textContent).toContain('所有权与借用')
    expect(within(nav).getByRole('button', { name: '数单词' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: '温度转换' })).toBeTruthy()
    expect(within(nav).getByRole('button', { name: '最长单词' })).toBeTruthy()
  })

  it('左栏显示 Goal 与可折叠的 Hint，默认不展开', async () => {
    stubApi()
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })

    const goalRegion = screen.getByRole('region', { name: 'Goal' })
    expect(goalRegion.textContent).toContain('实现 count_words，返回按空白切分出的单词个数。')

    const summary = screen.getByText('Hint')
    const details = summary.closest('details')
    expect(details).not.toBeNull()
    expect(details?.open).toBe(false)

    fireEvent.click(summary)
    expect(details?.open).toBe(true)
    expect(goalRegion.textContent).toContain('用 split_whitespace。')
  })

  it('切题后，新题的 Hint 默认收起', async () => {
    stubApi()
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    const firstDetails = screen.getByText('Hint').closest('details')
    expect(firstDetails?.open).toBe(false)
    fireEvent.click(screen.getByText('Hint'))
    expect(firstDetails?.open).toBe(true)

    const nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })

    const secondDetails = screen.getByText('Hint').closest('details')
    expect(secondDetails?.open).toBe(false)
  })

  it('切换题目后 Goal、Starting Code、Hint 都换成该题的内容', async () => {
    stubApi()
    const { container } = render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    const nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))

    await screen.findByRole('heading', { name: '温度转换' })
    const goalRegion = screen.getByRole('region', { name: 'Goal' })
    expect(goalRegion.textContent).toContain('实现 celsius_to_fahrenheit。')
    expect(goalRegion.textContent).not.toContain('count_words')
    expect(goalRegion.textContent).toContain('关于 basics-02 的 Hint')

    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain(
        'TODO: basics-02',
      )
    })
    expect(container.querySelector('.cm-content')?.textContent).not.toContain('basics-01')
  })

  it('点「运行」把当前题目的代码 POST 到 /api/run，并把 Feedback 渲染到右栏', async () => {
    const fetchMock = stubApi({ feedback: testFailedFeedback })
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))

    const panel = screen.getByRole('region', { name: 'Feedback' })
    await waitFor(() => {
      expect(panel.textContent).toContain('warning: unused variable: `x`')
    })
    expect(panel.textContent).toContain('3\n')
    expect(panel.textContent).toContain('多个连续空格只算一个分隔，首尾空白不算单词')
    expect(panel.textContent).toContain('left: 5')

    const runCall = fetchMock.mock.calls.find(([url]) => url === '/api/run')
    expect(runCall).toBeDefined()
    const [, init] = runCall as unknown as [string, RequestInit]
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })

    const payload = JSON.parse(String(init.body)) as {
      exerciseId: string
      code: string
      learnerId: string
    }
    expect(payload.exerciseId).toBe('basics-01')
    expect(payload.code).toBe(exercises['basics-01']?.startingCode)
    expect(payload.learnerId.length).toBeGreaterThan(0)
    expect(localStorage.getItem('learnerId')).toBe(payload.learnerId)
  })

  it('点 Diagnostic 的源码位置会跳到编辑器对应行并高亮', async () => {
    stubApi({ feedback: testFailedFeedback })
    const { container } = render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Feedback' }).textContent).toContain(
        'warning: unused variable: `x`',
      )
    })

    fireEvent.click(screen.getByRole('button', { name: 'src/main.rs:2:9' }))

    await waitFor(() => {
      const target = container.querySelector('.cm-diagnostic-target')
      expect(target?.textContent).toContain('// TODO: basics-01')
    })
    expect(
      screen.getByRole('region', { name: '代码编辑器' }).getAttribute('data-diagnostic-line'),
    ).toBe('2')
  })

  it('全部通过时右栏显示清晰的「通过」状态，而不是空面板', async () => {
    const passedFeedback: Feedback = {
      ...testFailedFeedback,
      status: 'passed',
      diagnostics: [],
      stdout: '',
      tests: [
        {
          name: 'counts_three_words',
          label: '三个单词按空白切开，应返回 3',
          status: 'passed',
        },
      ],
    }
    stubApi({ feedback: passedFeedback })
    const { container } = render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))

    await waitFor(() => {
      expect(container.querySelector('.feedback__status-card')?.textContent).toContain('通过')
    })
    expect(
      container.querySelector('.feedback__status-card')?.getAttribute('data-tone'),
    ).toBe('success')
    expect(screen.getByRole('region', { name: 'Feedback' }).textContent).toContain(
      '这次 Run 已通过全部判定',
    )
  })

  it('切题后，旧题在途的 Run 结果不会落到新题下面', async () => {
    let resolveFirst: (feedback: Feedback) => void = () => {}
    const firstRun = new Promise<Feedback>((resolve) => {
      resolveFirst = resolve
    })
    const secondFeedback: Feedback = {
      ...testFailedFeedback,
      runId: 'second',
      stdout: 'new-exercise-output\n',
    }
    let runCount = 0
    stubApi({
      run: async () => {
        runCount += 1
        return runCount === 1 ? firstRun : secondFeedback
      },
    })
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))

    const nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })

    resolveFirst(testFailedFeedback)
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: '运行' }).getAttribute('disabled'),
      ).toBeNull()
    })
    expect(screen.getByRole('region', { name: 'Feedback' }).textContent).not.toContain(
      'warning: unused variable: `x`',
    )

    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Feedback' }).textContent).toContain(
        'new-exercise-output',
      )
    })
  })

  it('旧题在途的 Run 收尾不会复位新题在途 Run 的按钮状态', async () => {
    let resolveFirst: (feedback: Feedback) => void = () => {}
    let resolveSecond: (feedback: Feedback) => void = () => {}
    const firstRun = new Promise<Feedback>((resolve) => {
      resolveFirst = resolve
    })
    const secondRun = new Promise<Feedback>((resolve) => {
      resolveSecond = resolve
    })
    let runCount = 0
    stubApi({
      run: async () => {
        runCount += 1
        return runCount === 1 ? firstRun : secondRun
      },
    })
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))

    const nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })

    expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).not.toBeNull()

    resolveFirst(testFailedFeedback)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).not.toBeNull()
    expect(screen.getByRole('region', { name: 'Feedback' }).textContent).not.toContain(
      'warning: unused variable: `x`',
    )

    resolveSecond({ ...testFailedFeedback, runId: 'second', stdout: 'second-output\n' })
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Feedback' }).textContent).toContain(
        'second-output',
      )
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).toBeNull()
    })
  })

  it('切题后的加载窗口内不能对旧题发起 Run', async () => {
    let resolveSecondExercise: (exercise: Exercise) => void = () => {}
    const secondExercise = new Promise<Exercise>((resolve) => {
      resolveSecondExercise = resolve
    })
    const fetchMock = stubApi({
      exerciseResponses: { 'basics-02': secondExercise },
    })
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    const nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))

    expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/run')).toBe(false)

    resolveSecondExercise(exercises['basics-02'] as Exercise)
    await screen.findByRole('heading', { name: '温度转换' })
    expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([url]) => url === '/api/run')).toBe(true)
    })
    const runCall = fetchMock.mock.calls.find(([url]) => url === '/api/run')
    expect(runCall).toBeDefined()
    const [, init] = runCall as unknown as [string, RequestInit]
    const payload = JSON.parse(String(init.body)) as { exerciseId: string }
    expect(payload.exerciseId).toBe('basics-02')
  })

  it('题库加载失败时在左栏给出错误提示', async () => {
    stubApi({ failCurriculum: true })
    render(<App />)

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('题库加载失败')
  })
})
