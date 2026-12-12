/**
 * 右栏：Feedback。一次 Run 产生的 Feedback 由工单 03、07 接进来，这里是占位。
 * 占位文案只说「会发生什么」，不指向任何尚未存在的控件。
 */
export function FeedbackPanel() {
  return (
    <section className="panel feedback-panel" role="region" aria-label="Feedback">
      <h2 className="feedback-panel__heading">Feedback</h2>
      <p className="feedback-panel__placeholder">
        运行一次之后，编译器的 Diagnostic、你自己程序的输出，以及每条 Hidden Test
        的判定会出现在这里。
      </p>
    </section>
  )
}
