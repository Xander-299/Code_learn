import type { ReactNode } from 'react'

import type {
  Diagnostic,
  DiagnosticLocation,
  Feedback,
  RunStatus,
  TestResult,
} from '../feedback/types'

type FeedbackPanelProps = {
  feedback?: Feedback | null
  error?: string | null
  /** 服务端限流、浏览器自动重试时的预计等待秒数；不是一次失败的 Feedback。 */
  queuedWaitSeconds?: number | null
  /** 点击 Diagnostic 里的源码位置时，把目标行交给编辑器。 */
  onDiagnosticLocation?: (location: DiagnosticLocation) => void
}

type StatusTone = 'success' | 'learner' | 'platform' | 'timeout' | 'notice'

interface StatusPresentation {
  title: string
  description: string
  tone: StatusTone
  mark: string
}

const STATUS_PRESENTATION: Record<RunStatus, StatusPresentation> = {
  passed: {
    title: '通过',
    description: '这次 Run 已通过全部判定。',
    tone: 'success',
    mark: '✓',
  },
  compile_error: {
    title: '编译失败',
    description: '你的代码没有通过编译。请按下面的 Diagnostic 修改代码后重新运行。',
    tone: 'learner',
    mark: '!',
  },
  test_failed: {
    title: '测试未通过',
    description:
      '你的代码已编译通过，但有 Hidden Test 未满足。请对照每条 Test Label、期望值和实际值检查逻辑。',
    tone: 'learner',
    mark: '!',
  },
  test_error: {
    title: '运行环境出错',
    description: '这是平台的问题，不是你的代码错误。请稍后重试。',
    tone: 'platform',
    mark: '×',
  },
  timeout: {
    title: '超时',
    description:
      '这次 Run 的排队、编译或运行超过了时间上限。平台繁忙时可能排队较久；也可能是代码里有死循环或死锁，请检查循环条件和锁的等待，或稍后重试。',
    tone: 'timeout',
    mark: '⏱',
  },
  quota: {
    title: '稍后再试',
    description: '请求过于频繁，请稍后再运行。',
    tone: 'notice',
    mark: '…',
  },
}

/**
 * 右栏：Feedback。默认显示每条 **Diagnostic** 的 `rendered` 原文、学员程序的标准输出，
 * 以及逐条 **Hidden Test** 的 **Test Label**、期望值与实际值。
 */
export function FeedbackPanel({
  feedback = null,
  error = null,
  queuedWaitSeconds = null,
  onDiagnosticLocation,
}: FeedbackPanelProps) {
  return (
    <section className="panel feedback-panel" role="region" aria-label="Feedback">
      <h2 className="feedback-panel__heading">Feedback</h2>
      {queuedWaitSeconds !== null ? (
        <p className="feedback-panel__queued" role="status">
          排队中：这一分钟的运行次数已达上限。这次运行不会丢失，大约 {queuedWaitSeconds}{' '}
          秒后会自动重试，请稍等。
        </p>
      ) : null}
      {error !== null ? (
        <p className="feedback-panel__error" role="alert">
          {error}
        </p>
      ) : null}
      {feedback === null ? (
        error === null ? (
          <p className="feedback-panel__placeholder">
            运行一次之后，编译器的 Diagnostic、你自己程序的标准输出，以及每条 Hidden Test
            的判定会出现在这里。
          </p>
        ) : null
      ) : (
        <FeedbackView feedback={feedback} onDiagnosticLocation={onDiagnosticLocation} />
      )}
    </section>
  )
}

function FeedbackView({
  feedback,
  onDiagnosticLocation,
}: {
  feedback: Feedback
  onDiagnosticLocation?: (location: DiagnosticLocation) => void
}) {
  const presentation = STATUS_PRESENTATION[feedback.status]
  return (
    <div className="feedback">
      <div
        className="feedback__status-card"
        data-status={feedback.status}
        data-tone={presentation.tone}
        aria-live="polite"
      >
        <span className="feedback__status-mark" aria-hidden="true">
          {presentation.mark}
        </span>
        <div>
          <p className="feedback__status-title">{presentation.title}</p>
          <p className="feedback__status-description">{presentation.description}</p>
        </div>
      </div>

      {feedback.status === 'passed' &&
      feedback.sampleSolution !== undefined &&
      feedback.sampleSolution !== '' ? (
        <section className="feedback__sample" aria-label="Sample Solution">
          <h3>Sample Solution</h3>
          <p className="feedback__sample-note">这只是其中一种写法。</p>
          <pre className="feedback__sample-code">
            <code>{feedback.sampleSolution}</code>
          </pre>
        </section>
      ) : null}

      {feedback.truncated.stdout || feedback.truncated.stderr ? (
        <p className="feedback__truncated" role="note">
          这次 Run 的输出超过上限，已被截断；反馈内容可能不完整。
        </p>
      ) : null}

      {feedback.diagnostics.length > 0 ? (
        <DiagnosticsSection
          diagnostics={feedback.diagnostics}
          onDiagnosticLocation={onDiagnosticLocation}
        />
      ) : null}
      {feedback.status === 'compile_error' &&
      !feedback.diagnostics.some((diagnostic) => diagnostic.level === 'error') ? (
        <p className="feedback__diagnostic-empty" role="note">
          编译未能通过，但没有可展示的编译错误 Diagnostic。请对照 Goal
          检查函数名、参数和返回类型；若题目使用 Hidden Test，也可能是 Hidden Test
          无法与当前代码一起编译。
        </p>
      ) : null}

      {feedback.stdout !== '' ? (
        <section className="feedback__output feedback__stdout" aria-label="标准输出">
          <h3>标准输出</h3>
          <pre>{feedback.stdout}</pre>
        </section>
      ) : null}

      {feedback.stderr !== '' ? (
        <section className="feedback__output feedback__stderr" aria-label="标准错误">
          <h3>标准错误</h3>
          <pre>{feedback.stderr}</pre>
        </section>
      ) : null}

      {feedback.tests.length > 0 ? (
        <section className="feedback__tests" aria-label="Hidden Test">
          <h3>Hidden Test</h3>
          <ul>
            {feedback.tests.map((test, index) => (
              <TestItem key={`${test.name}-${index}`} test={test} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function DiagnosticsSection({
  diagnostics,
  onDiagnosticLocation,
}: {
  diagnostics: Diagnostic[]
  onDiagnosticLocation?: (location: DiagnosticLocation) => void
}) {
  return (
    <section className="feedback__diagnostics" aria-label="Diagnostic">
      <h3>Diagnostic</h3>
      {diagnostics.map((diagnostic, index) => (
        <pre className="feedback__rendered" key={`${diagnostic.code ?? 'none'}-${index}`}>
          {renderDiagnosticLocations(diagnostic.rendered, onDiagnosticLocation)}
        </pre>
      ))}
    </section>
  )
}

function renderDiagnosticLocations(
  rendered: string,
  onDiagnosticLocation?: (location: DiagnosticLocation) => void,
): ReactNode {
  if (onDiagnosticLocation === undefined) return rendered

  const pattern = /src\/main\.rs:(\d+)(?::(\d+))?/g
  const parts: ReactNode[] = []
  let cursor = 0
  for (const match of rendered.matchAll(pattern)) {
    const index = match.index
    if (index === undefined) continue
    if (index > cursor) parts.push(rendered.slice(cursor, index))

    const line = Number(match[1])
    const column = match[2] === undefined ? undefined : Number(match[2])
    const text = match[0]
    parts.push(
      <button
        type="button"
        className="feedback__location"
        key={`${index}-${line}`}
        title={`跳到第 ${line} 行`}
        onClick={() =>
          onDiagnosticLocation({
            line,
            ...(column === undefined ? {} : { column }),
          })
        }
      >
        {text}
      </button>,
    )
    cursor = index + text.length
  }
  if (cursor < rendered.length) parts.push(rendered.slice(cursor))
  return parts
}

function TestItem({ test }: { test: TestResult }) {
  const body = test.panic === undefined ? '' : panicBody(test.panic)
  const values = body === '' ? null : assertionValues(body)

  return (
    <li data-status={test.status}>
      <div className="feedback__test-head">
        <span className="feedback__test-label">{test.label}</span>{' '}
        <span
          className={`feedback__test-status feedback__test-status--${test.status}`}
        >
          {test.status === 'passed' ? '通过' : '未通过'}
        </span>
      </div>
      {test.status === 'failed' ? (
        <>
          {values !== null ? (
            <dl className="feedback__assertion" aria-label="期望值与实际值">
              <div>
                <dt>期望值</dt>
                <dd>
                  <code>{values.expected}</code>
                </dd>
              </div>
              <div>
                <dt>实际值</dt>
                <dd>
                  <code>{values.actual}</code>
                </dd>
              </div>
            </dl>
          ) : null}
          {body !== '' ? (
            <pre className="feedback__panic" aria-label="panic 文本">
              {body}
            </pre>
          ) : null}
        </>
      ) : null}
    </li>
  )
}

/** 从 Rust `assert_eq!` 的 panic 文本取左右值：left 是实际值，right 是期望值。 */
function assertionValues(body: string): { expected: string; actual: string } | null {
  const left = /^\s*left:\s*(.*)$/m.exec(body)
  const right = /^\s*right:\s*(.*)$/m.exec(body)
  if (left === null || right === null) return null
  return {
    expected: (right[1] ?? '').trim(),
    actual: (left[1] ?? '').trim(),
  }
}

/**
 * 默认展示 panic 的断言正文。libtest 的 `thread '__hidden_tests::…' panicked at src/main.rs:…`
 * 外壳包含注入模块名与不在学员代码里的行号，不呈现给学员。
 */
function panicBody(panic: string): string {
  const lines = panic.replaceAll('\r\n', '\n').split('\n')
  let start = 0
  let end = lines.length

  if (
    lines[0] !== undefined &&
    lines[0].startsWith("thread '") &&
    lines[0].includes(' panicked at ')
  ) {
    start = 1
  }
  while (end > start && (lines[end - 1] ?? '').trim() === '') end -= 1
  if (
    end > start &&
    /^note: run with `RUST_BACKTRACE=1`/.test((lines[end - 1] ?? '').trim())
  ) {
    end -= 1
  }

  return lines
    .slice(start, end)
    .join('\n')
}
