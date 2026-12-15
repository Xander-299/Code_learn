import type { ExerciseSummary } from '../exercise/types'

/** `GET /api/curriculum` 的响应形状（`docs/spec.md` §5.3）。 */
export type Chapter = {
  id: string
  title: string
  exercises: ExerciseSummary[]
}

export type Curriculum = {
  chapters: Chapter[]
}
