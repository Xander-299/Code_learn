import { EditorView } from '@codemirror/view'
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
import { jsonResponse } from '../api/testSupport'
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

function editorDoc(container: HTMLElement): string {
  const dom = container.querySelector<HTMLElement>('.cm-editor')
  if (dom === null) throw new Error('编辑器尚未挂载')
  const view = EditorView.findFromDOM(dom)
  if (view === null) throw new Error('找不到 CodeMirror 的 EditorView')
  return view.state.doc.toString()
}

function replaceEditorDoc(container: HTMLElement, next: string) {
  const dom = container.querySelector<HTMLElement>('.cm-editor')
  if (dom === null) throw new Error('编辑器尚未挂载')
  const view = EditorView.findFromDOM(dom)
  if (view === null) throw new Error('找不到 CodeMirror 的 EditorView')
  act(() => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } })
  })
}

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

function stubApi(
  options: {
    feedback?: Feedback
    failCurriculum?: boolean
    run?: () => Promise<Feedback>
    runResponses?: Array<{ feedback: Feedback; retryAfter?: string }>
    exerciseResponses?: Record<string, Promise<Exercise>>
  } = {},
) {
  let runResponseIndex = 0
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
      if (options.runResponses !== undefined) {
        const next = options.runResponses[runResponseIndex]
        runResponseIndex += 1
        if (next === undefined) throw new Error('桩接口没有更多 /api/run 响应')
        return jsonResponse(next.feedback, next.retryAfter)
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

  it('quota 触发时显示「排队中」并自动重试；按钮保持禁用，拿到 Feedback 后提示消失且没有丢点击', async () => {
    const quotaFeedback: Feedback = {
      ...testFailedFeedback,
      runId: 'quota-run',
      status: 'quota',
      diagnostics: [],
      stdout: '',
      tests: [],
      durationMs: 0,
    }
    const passedFeedback: Feedback = {
      ...testFailedFeedback,
      runId: 'after-queue',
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
    const fetchMock = stubApi({
      runResponses: [
        { feedback: quotaFeedback, retryAfter: '0.25' },
        { feedback: passedFeedback },
      ],
    })
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))

    const panel = screen.getByRole('region', { name: 'Feedback' })
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('排队中')
    })
    expect(screen.getByRole('status').textContent).toContain('这一分钟的运行次数已达上限')
    expect(screen.getByRole('status').textContent).toContain('请稍等')
    expect(panel.textContent).not.toContain('稍后再试')
    expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).not.toBeNull()

    await waitFor(() => {
      expect(panel.textContent).toContain('通过')
    })
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).toBeNull()
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/run')).toHaveLength(2)
    expect(panel.textContent).not.toContain('稍后再试')
    expect(panel.textContent).not.toContain('运行环境出错')
  })

  it('quota 持续到重试预算耗尽时结束等待：提示消失、按钮恢复并展示「稍后再试」', async () => {
    const quotaFeedback: Feedback = {
      ...testFailedFeedback,
      runId: 'quota-run',
      status: 'quota',
      diagnostics: [],
      stdout: '',
      tests: [],
      durationMs: 0,
    }
    const fetchMock = stubApi({
      runResponses: Array.from({ length: 7 }, (_, index) => ({
        feedback: { ...quotaFeedback, runId: `quota-${index}` },
        retryAfter: '0.02',
      })),
    })
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))

    const panel = screen.getByRole('region', { name: 'Feedback' })
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('排队中')
    })
    await waitFor(() => {
      expect(panel.textContent).toContain('稍后再试')
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).toBeNull()
    })
    expect(screen.queryByRole('status')).toBeNull()
    expect(panel.textContent).toContain('请求过于频繁')
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/run')).toHaveLength(7)
  })

  it('排队等待中切题后不再重试旧点击，提示与按钮只服务新题', async () => {
    const quotaFeedback: Feedback = {
      ...testFailedFeedback,
      runId: 'old-quota',
      status: 'quota',
      diagnostics: [],
      stdout: '',
      tests: [],
      durationMs: 0,
    }
    const fetchMock = stubApi({
      runResponses: [
        { feedback: quotaFeedback, retryAfter: '0.15' },
        { feedback: testFailedFeedback },
      ],
    })
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('排队中'))

    const nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })
    await new Promise((resolve) => setTimeout(resolve, 250))

    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/run')).toHaveLength(1)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('button', { name: '运行' }).getAttribute('disabled')).toBeNull()
    expect(screen.getByRole('region', { name: 'Feedback' }).textContent).not.toContain('稍后再试')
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

  it('每个 Exercise 一份草稿：切走再切回来还在，刷新页面后也还在', async () => {
    stubApi()
    const first = render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(first.container)).toContain('TODO: basics-01')
    })
    replaceEditorDoc(first.container, 'fn main() {\n    // 草稿 basics-01\n}\n')
    expect(localStorage.getItem('draft:basics-01')).toBe('fn main() {\n    // 草稿 basics-01\n}\n')

    let nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })
    await waitFor(() => {
      expect(editorDoc(first.container)).toContain('TODO: basics-02')
    })
    replaceEditorDoc(first.container, 'fn main() {\n    // 草稿 basics-02\n}\n')
    expect(localStorage.getItem('draft:basics-02')).toBe('fn main() {\n    // 草稿 basics-02\n}\n')

    nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '数单词' }))
    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(first.container)).toContain('草稿 basics-01')
    })

    first.unmount()
    stubApi()
    const second = render(<App />)
    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(second.container)).toContain('草稿 basics-01')
    })

    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Chapter' })).getByRole('button', {
        name: '温度转换',
      }),
    )
    await screen.findByRole('heading', { name: '温度转换' })
    await waitFor(() => {
      expect(editorDoc(second.container)).toContain('草稿 basics-02')
    })
  })

  it('首次打开没有草稿的 Exercise 也会把 Starting Code 存为草稿，不编辑切走再回来与刷新后仍在', async () => {
    stubApi()
    const first = render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    const firstStartingCode = exercises['basics-01']?.startingCode
    await waitFor(() => {
      expect(editorDoc(first.container)).toBe(firstStartingCode)
    })
    expect(localStorage.getItem('draft:basics-01')).toBe(firstStartingCode)

    let nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })
    const secondStartingCode = exercises['basics-02']?.startingCode
    await waitFor(() => {
      expect(editorDoc(first.container)).toBe(secondStartingCode)
    })
    expect(localStorage.getItem('draft:basics-02')).toBe(secondStartingCode)

    nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '数单词' }))
    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(first.container)).toBe(firstStartingCode)
    })
    expect(localStorage.getItem('draft:basics-01')).toBe(firstStartingCode)

    first.unmount()
    stubApi()
    const second = render(<App />)
    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(second.container)).toBe(firstStartingCode)
    })
    expect(localStorage.getItem('draft:basics-01')).toBe(firstStartingCode)
  })

  it('空字符串草稿不被 Starting Code 覆盖，切走再回来仍是空', async () => {
    localStorage.setItem('draft:basics-01', '')
    stubApi()
    const { container } = render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(container)).toBe('')
    })
    expect(localStorage.getItem('draft:basics-01')).toBe('')

    let nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })
    await waitFor(() => {
      expect(editorDoc(container)).toContain('TODO: basics-02')
    })

    nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '数单词' }))
    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(container)).toBe('')
    })
    expect(localStorage.getItem('draft:basics-01')).toBe('')
  })

  it('一键恢复 Starting Code：编辑器和草稿一起恢复，切走再回来仍是起始代码', async () => {
    stubApi()
    const { container } = render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(container)).toContain('TODO: basics-01')
    })
    replaceEditorDoc(container, 'fn main() {\n    // 会被恢复掉\n}\n')
    expect(localStorage.getItem('draft:basics-01')).toContain('会被恢复掉')

    const restore = screen.getByRole('button', { name: '恢复 Starting Code' })
    expect(restore.getAttribute('disabled')).toBeNull()
    fireEvent.click(restore)

    const startingCode = exercises['basics-01']?.startingCode
    await waitFor(() => {
      expect(editorDoc(container)).toBe(startingCode)
    })
    expect(localStorage.getItem('draft:basics-01')).toBe(startingCode)

    let nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })
    await waitFor(() => {
      expect(editorDoc(container)).toContain('TODO: basics-02')
    })

    nav = screen.getByRole('navigation', { name: 'Chapter' })
    fireEvent.click(within(nav).getByRole('button', { name: '数单词' }))
    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(editorDoc(container)).toBe(startingCode)
    })
  })

  it('未通过时永不出现 Sample Solution，失败多次也不标为已完成', async () => {
    const leakedFailed: Feedback = {
      ...testFailedFeedback,
      sampleSolution: 'LEAKED_SAMPLE_SOLUTION',
    }
    stubApi({ feedback: leakedFailed })
    render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    for (let attempt = 0; attempt < 2; attempt += 1) {
      fireEvent.click(screen.getByRole('button', { name: '运行' }))
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: '运行' }).getAttribute('disabled'),
        ).toBeNull()
      })

      const panel = screen.getByRole('region', { name: 'Feedback' })
      expect(panel.textContent).toContain('测试未通过')
      expect(panel.textContent).not.toContain('Sample Solution')
      expect(panel.textContent).not.toContain('LEAKED_SAMPLE_SOLUTION')

      const nav = screen.getByRole('navigation', { name: 'Chapter' })
      expect(within(nav).queryByText('已完成')).toBeNull()
      expect(within(nav).getByText('已尝试')).toBeTruthy()
      for (const name of ['数单词', '温度转换', '最长单词']) {
        expect(within(nav).getByRole('button', { name }).getAttribute('disabled')).toBeNull()
      }
    }
  })

  it('通过后当前 Chapter 显示已完成、展示标注过的 Sample Solution，刷新后进度还在', async () => {
    const sampleSolution = 'fn main() {\n    // SAMPLE_SOLUTION_MARKER\n}\n'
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
      sampleSolution,
    }
    stubApi({ feedback: passedFeedback })
    const first = render(<App />)

    await screen.findByRole('heading', { name: '数单词' })
    fireEvent.click(screen.getByRole('button', { name: '运行' }))
    const panel = screen.getByRole('region', { name: 'Feedback' })
    await waitFor(() => {
      expect(panel.textContent).toContain('Sample Solution')
    })
    expect(panel.textContent).toContain('这只是其中一种写法')
    expect(panel.textContent).toContain('SAMPLE_SOLUTION_MARKER')

    const nav = screen.getByRole('navigation', { name: 'Chapter' })
    expect(within(nav).getByText('已完成')).toBeTruthy()
    for (const name of ['温度转换', '最长单词']) {
      expect(within(nav).getByRole('button', { name }).getAttribute('disabled')).toBeNull()
    }
    const learnerId = localStorage.getItem('learnerId')
    expect(learnerId).not.toBeNull()
    expect(JSON.parse(localStorage.getItem(`progress:${learnerId}`) ?? 'null')).toEqual({
      'basics-01': 'passed',
    })

    // 进度只是显示缓存，不锁定其他 Exercise；切题后旧题的 Sample Solution 不会跟过去。
    fireEvent.click(within(nav).getByRole('button', { name: '温度转换' }))
    await screen.findByRole('heading', { name: '温度转换' })
    expect(screen.getByRole('region', { name: 'Feedback' }).textContent).not.toContain(
      'Sample Solution',
    )

    first.unmount()
    stubApi()
    render(<App />)
    await screen.findByRole('heading', { name: '数单词' })
    await waitFor(() => {
      expect(
        within(screen.getByRole('navigation', { name: 'Chapter' })).getByText('已完成'),
      ).toBeTruthy()
    })
    expect(
      screen
        .getByRole('navigation', { name: 'Chapter' })
        .querySelector('[aria-current="true"]')
        ?.textContent,
    ).toBe('数单词')
  })
})
