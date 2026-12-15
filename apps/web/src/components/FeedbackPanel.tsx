import type { Feedback, RunStatus } from '../feedback/types'

type FeedbackPanelProps = {
  feedback?: Feedback | null
  error?: string | null
}

const STATUS_TEXT: Record<RunStatus, string> = {
  passed: '通过',
  compile_error: '编译失败',
  test_failed: '测试未通过',
  test_error: '运行环境出错',
  timeout: '超时',
  quota: '稍后再试',
}

/**
 * 右栏：Feedback。默认显示每条 **Diagnostic** 的 `rendered` 原文、学员程序的标准输出，
 * 以及逐条 **Hidden Test** 的结果与 **Test Label**。
 *
 * 更细的文案与视觉区分（平台出错 vs 代码失败、超时说明、截断提示、通过态）属于 07。
 */
export function FeedbackPanel({ feedback = null, error = null }: FeedbackPanelProps) {
  return (
    <section className="panel feedback-panel" role="region" aria-label="Feedback">
      <h2 className="feedback-panel__heading">Feedback</h2>
      {error !== null ? (
        <p className="feedback-panel__error" role="alert">
          {error}
        </p>
      ) : null}
      {feedback === null ? (
        error === null ? (
          <p className="feedback-panel__placeholder">
            运行一次之后，编译器的 Diagnostic、你自己程序的输出，以及每条 Hidden Test
            的判定会出现在这里。
          </p>
        ) : null
      ) : (
        <FeedbackView feedback={feedback} />
      )}
    </section>
  )
}

function FeedbackView({ feedback }: { feedback: Feedback }) {
  return (
    <div className="feedback">
      <p className="feedback__status">状态：{STATUS_TEXT[feedback.status]}</p>

      {feedback.diagnostics.length > 0 ? (
        <section className="feedback__diagnostics" aria-label="Diagnostic">
          <h3>Diagnostic</h3>
          {feedback.diagnostics.map((diagnostic, index) => (
            <pre className="feedback__rendered" key={`${diagnostic.code ?? 'none'}-${index}`}>
              {diagnostic.rendered}
            </pre>
          ))}
        </section>
      ) : null}

      {feedback.stdout !== '' ? (
        <section className="feedback__stdout" aria-label="标准输出">
          <h3>标准输出</h3>
          <pre>{feedback.stdout}</pre>
        </section>
      ) : null}

      {feedback.tests.length > 0 ? (
        <section className="feedback__tests" aria-label="Hidden Test">
          <h3>Hidden Test</h3>
          <ul>
            {feedback.tests.map((test) => (
              <li key={test.name} data-status={test.status}>
                <span className="feedback__test-label">{test.label}</span>{' '}
                <span className="feedback__test-status">
                  {test.status === 'passed' ? '通过' : '未通过'}
                </span>
                {test.status === 'failed' && test.panic !== undefined ? (
                  <pre className="feedback__panic">{test.panic}</pre>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
