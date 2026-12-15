/**
 * Exercise 的形状。字段与 docs/spec.md §3.4 保持一致。
 *
 * `language` 与 `judge` 现在就带上，不是装饰：工单 06 要按 `judge` 分流两种
 * 判定方式。`hints` 是学员主动展开的 Hint（工单 05 起随单题内容返回）。
 */
export type ExerciseSummary = {
  id: string
  title: string
}

export type Exercise = ExerciseSummary & {
  /** Goal：承担全部讲解职责的那一段，不超过 200 字。 */
  goal: string
  /** Starting Code：Learner 打开这道题时看到的唯一代码。 */
  startingCode: string
  /** Hint：0–3 条，由 Learner 主动展开。 */
  hints: string[]
  /** 首版恒为 'rust'；它是未来多语言的落点。 */
  language: 'rust'
  /** tests：由 Hidden Test 判定；compile：只要求编译通过。 */
  judge: 'tests' | 'compile'
}
