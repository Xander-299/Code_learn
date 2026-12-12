/**
 * Exercise 的形状。字段与 docs/spec.md §3.4 保持一致。
 *
 * `language` 与 `judge` 现在就带上，不是装饰：工单 05 要按 Chapter 组织多题、
 * 工单 06 要按 `judge` 分流两种判定方式，两者都会读这两个字段。
 */
export type Exercise = {
  id: string
  title: string
  /** Goal：承担全部讲解职责的那一段，不超过 200 字。 */
  goal: string
  /** Starting Code：Learner 打开这道题时看到的唯一代码。 */
  startingCode: string
  /** 首版恒为 'rust'；它是未来多语言的落点。 */
  language: 'rust'
  /** tests：由 Hidden Test 判定；compile：只要求编译通过。 */
  judge: 'tests' | 'compile'
}
