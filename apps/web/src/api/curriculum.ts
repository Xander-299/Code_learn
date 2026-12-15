import type { Curriculum } from '../curriculum/types'
import type { Exercise } from '../exercise/types'

/** 题库列表：章节与题目，不含测试与解答。 */
export async function fetchCurriculum(): Promise<Curriculum> {
  const response = await fetch('/api/curriculum')
  if (!response.ok) {
    throw new Error(`题库加载失败（HTTP ${response.status}）`)
  }
  return (await response.json()) as Curriculum
}

/** 单题可见内容：Goal、Starting Code、Hint；不含测试、标签与解答。 */
export async function fetchExercise(exerciseId: string): Promise<Exercise> {
  const response = await fetch(`/api/exercises/${encodeURIComponent(exerciseId)}`)
  if (!response.ok) {
    throw new Error(`Exercise 加载失败（HTTP ${response.status}）`)
  }
  return (await response.json()) as Exercise
}
