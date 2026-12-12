import type { Exercise } from './types'

/**
 * 本工单里唯一一道 Exercise，硬编码在前端——这是对 ADR 0004
 * （Exercise 以 Markdown 文件存在于仓库中）的**暂时**偏离。
 * 工单 05 会把它换成由题库索引文件驱动的多 Chapter、多 Exercise。
 */
export const firstExercise: Exercise = {
  id: 'basics-01',
  title: '数单词',
  language: 'rust',
  judge: 'tests',
  goal:
    '实现 count_words，返回 text 里按空白切分出的单词个数。注意 "  a   b " 应该返回 2，而不是 5。',
  startingCode: `fn main() {
    println!("{}", count_words("hello rust world"));
}

// TODO: 让 count_words 返回按空白切分出的单词个数
fn count_words(text: &str) -> usize {
    0
}
`,
}
