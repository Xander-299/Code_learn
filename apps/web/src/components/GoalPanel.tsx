import type { Exercise } from '../exercise/types'

type GoalPanelProps = {
  exercise: Exercise
}

/**
 * 左栏：Goal。Hint 与 Chapter 导航属于工单 05、08。
 *
 * Goal 在题库里是 Markdown（见 docs/spec.md §3.4），这里先按纯文本渲染：
 * 当前这道题的 Goal 不含 Markdown 语法。工单 05 引入真实题库时再上渲染器。
 */
export function GoalPanel({ exercise }: GoalPanelProps) {
  return (
    <section className="panel goal-panel" role="region" aria-label="Goal">
      <h1 className="goal-panel__title">{exercise.title}</h1>
      <p className="goal-panel__goal">{exercise.goal}</p>
    </section>
  )
}
