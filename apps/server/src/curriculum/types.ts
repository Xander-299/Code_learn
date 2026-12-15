/** 题库加载后的内部形状（`docs/spec.md` §3）。 */

export type Judge = 'tests' | 'compile'

export interface ExerciseMeta {
  id: string
  title: string
  language: 'rust'
  judge: Judge
}

export interface ExerciseSummary {
  id: string
  title: string
}

export interface ChapterSummary {
  id: string
  title: string
  exercises: ExerciseSummary[]
}

export interface ExerciseDocument extends ExerciseMeta {
  goal: string
  startingCode: string
  hints: string[]
  /**
   * 下面三节只供服务端内部使用：06 注入 **Hidden Test**、09 做门禁。
   * 它们永不出现在任何只读响应里（`docs/spec.md` §5.3）。
   *
   * `tests` 是去掉 Markdown fence 之后的 Rust 源码（`judge: compile` 时为 null）；
   * `labels` 是 YAML 映射解析出的「测试函数名 → **Test Label**」（`judge: compile` 时为 null）。
   * `solution` 是去掉 Markdown fence 之后的 **Reference Solution**（加载时要求必填非空）；
   * 只在 08 的 `passed` 响应里以 **Sample Solution** 的身份出现。
   */
  tests: string | null
  labels: Record<string, string> | null
  solution: string
}

export interface Curriculum {
  chapters: ChapterSummary[]
  exercises: Map<string, ExerciseDocument>
}

/** `GET /api/exercises/:id` 允许返回的字段：只有学员可见内容。 */
export interface PublicExercise extends ExerciseMeta {
  goal: string
  startingCode: string
  hints: string[]
}
