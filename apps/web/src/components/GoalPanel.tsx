import Markdown from 'react-markdown'

import type { Exercise } from '../exercise/types'

type GoalPanelProps = {
  exercise: Exercise | null
}

/**
 * 左栏的 Goal 与 Hint（Chapter 导航在它上面，由 `ChapterNav` 渲染）。
 *
 * Goal 与 Hint 在题库里是 Markdown（见 docs/spec.md §3.4），这里用
 * `react-markdown` 渲染；默认不解释原始 HTML。
 */
export function GoalPanel({ exercise }: GoalPanelProps) {
  return (
    <section className="goal-panel" role="region" aria-label="Goal">
      {exercise === null ? (
        <p className="goal-panel__placeholder">正在加载 Exercise…</p>
      ) : (
        <>
          <h1 className="goal-panel__title">{exercise.title}</h1>
          <div className="goal-panel__goal">
            <Markdown>{exercise.goal}</Markdown>
          </div>
          {exercise.hints.length > 0 ? (
            <details className="goal-panel__hints" key={exercise.id}>
              <summary>Hint</summary>
              <ul>
                {exercise.hints.map((hint, index) => (
                  <li key={`${exercise.id}-hint-${index}`}>
                    <Markdown>{hint}</Markdown>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </section>
  )
}
