import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { loadCurriculum } from './loader.js'

const tempRoots: string[] = []

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function createTempRoot(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'code-learn-curriculum-'))
  tempRoots.push(root)
  for (const [relativePath, content] of Object.entries(files)) {
    const fullPath = join(root, relativePath)
    mkdirSync(dirname(fullPath), { recursive: true })
    writeFileSync(fullPath, content, 'utf8')
  }
  return root
}

function indexFile(
  chapters: Array<{ id: string; title: string; exercises: string[] }>,
): string {
  if (chapters.length === 0) {
    return 'chapters: []\n'
  }
  const lines = ['chapters:']
  for (const chapter of chapters) {
    lines.push(`  - id: ${chapter.id}`)
    lines.push(`    title: ${chapter.title}`)
    lines.push(`    exercises: [${chapter.exercises.join(', ')}]`)
  }
  return `${lines.join('\n')}\n`
}

type ExerciseFileParts = {
  judge: 'tests' | 'compile'
  goal: string
  startingCode: string
  tests: string | null
  labels: string | null
  hints: string | null
  solution: string | null
}

function exerciseFile(
  id: string,
  title = '示例题',
  overrides: Partial<ExerciseFileParts> = {},
): string {
  const parts: ExerciseFileParts = {
    judge: 'tests',
    goal: `实现 \`${id}\`。`,
    startingCode: `fn main() {\n    // TODO: ${id}\n}\n`,
    tests: '```rust\n#[test]\nfn secret_test() {\n    assert_eq!(1, 1);\n}\n```',
    labels: '```yaml\nsecret_test: 秘密标签\n```',
    hints: '- 提示一',
    solution: '```rust\nfn main() {}\n```',
    ...overrides,
  }

  const sections = [
    `---\nid: ${id}\ntitle: ${title}\nlanguage: rust\njudge: ${parts.judge}\n---`,
    `# --goal--\n\n${parts.goal}`,
    `# --starting-code--\n\n\`\`\`rust\n${parts.startingCode}\`\`\``,
  ]
  if (parts.tests !== null) sections.push(`# --tests--\n\n${parts.tests}`)
  if (parts.labels !== null) sections.push(`# --labels--\n\n${parts.labels}`)
  if (parts.hints !== null) sections.push(`# --hints--\n\n${parts.hints}`)
  if (parts.solution !== null) sections.push(`# --solution--\n\n${parts.solution}`)

  return `${sections.join('\n\n')}\n`
}

describe('loadCurriculum', () => {
  it('章节与题目顺序来自 index.yaml，不依赖目录结构', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-02', 'basics-01'] },
      ]),
      // 文件故意放在与 Chapter 名不同的目录里：分组只认索引。
      'chapters/other/basics-01.md': exerciseFile('basics-01', '数单词'),
      'chapters/basics/basics-02.md': exerciseFile('basics-02', '温度转换'),
    })

    const curriculum = loadCurriculum(root)

    expect(curriculum.chapters).toHaveLength(1)
    expect(curriculum.chapters[0]?.id).toBe('basics')
    expect(curriculum.chapters[0]?.title).toBe('变量与类型')
    expect(curriculum.chapters[0]?.exercises.map((exercise) => exercise.id)).toEqual([
      'basics-02',
      'basics-01',
    ])
    expect(curriculum.exercises.get('basics-01')?.title).toBe('数单词')
  })

  it('正文按固定小节切开：Goal、Starting Code、Hint 解析出来，测试/标签/解答留在内部', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01'),
    })

    const document = loadCurriculum(root).exercises.get('basics-01')

    expect(document?.goal).toBe('实现 `basics-01`。')
    expect(document?.startingCode).toContain('fn main()')
    expect(document?.startingCode.endsWith('\n')).toBe(true)
    expect(document?.hints).toEqual(['提示一'])
    expect(document?.tests).toContain('secret_test')
    expect(document?.tests).not.toContain('```')
    expect(document?.labels).toEqual({ secret_test: '秘密标签' })
    expect(document?.solution).toBe('fn main() {}\n')
    expect(document?.solution).not.toContain('```')
  })

  it('--solution-- 的 fenced block 为空时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        solution: '```rust\n```',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--solution-- 不能为空/)
  })

  it('缺少 --solution-- 小节时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        solution: null,
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/缺少 --solution-- 小节/)
  })

  it('索引指向不存在的文件时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['missing-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01'),
    })

    expect(() => loadCurriculum(root)).toThrow(
      /题库索引引用了不存在的 Exercise 文件：missing-01/,
    )
  })

  it('磁盘上有索引未列出的文件时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01'),
      'chapters/basics/orphan-01.md': exerciseFile('orphan-01'),
    })

    expect(() => loadCurriculum(root)).toThrow(
      /磁盘上有索引未列出的 Exercise 文件：chapters\/basics\/orphan-01\.md/,
    )
  })

  it('索引重复引用同一个 Exercise 时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01', 'basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01'),
    })

    expect(() => loadCurriculum(root)).toThrow(/题库索引重复引用 Exercise：basics-01/)
  })

  it('frontmatter 的 id 与文件名不一致时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-02'),
    })

    expect(() => loadCurriculum(root)).toThrow(/与文件名（basics-01\.md）不一致/)
  })

  it('缺少 --goal-- 小节时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': `---
id: basics-01
title: 缺少 Goal
language: rust
judge: tests
---

# --starting-code--

\`\`\`rust
fn main() {}
\`\`\`

# --tests--

\`\`\`rust
#[test]
fn secret_test() {}
\`\`\`

# --labels--

\`\`\`yaml
secret_test: 秘密标签
\`\`\`
`,
    })

    expect(() => loadCurriculum(root)).toThrow(/缺少 --goal-- 小节/)
  })

  it('有未知小节时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': `${exerciseFile('basics-01')}
# --unknown--

不该被静默跳过。
`,
    })

    expect(() => loadCurriculum(root)).toThrow(/未知小节 --unknown--/)
  })

  it('judge: tests 缺少 --labels-- 时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', { labels: null }),
    })

    expect(() => loadCurriculum(root)).toThrow(
      /声明 judge: tests，但缺少 --tests-- 或 --labels--/,
    )
  })

  it('judge: tests 缺少 --tests-- 时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', { tests: null }),
    })

    expect(() => loadCurriculum(root)).toThrow(
      /声明 judge: tests，但缺少 --tests-- 或 --labels--/,
    )
  })

  it('--tests-- 的 fenced block 为空时明确报错，而不是忽略成「没有测试」', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        tests: '```rust\n```',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--tests-- 不能为空/)
  })

  it('--labels-- 不是 YAML 映射时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        labels: '```yaml\n- 不是映射\n```',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--labels-- 必须是 YAML 映射/)
  })

  it('--labels-- 里有空的 Test Label 时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        labels: '```yaml\nsecret_test: ""\n```',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/Test Label 必须是非空字符串/)
  })

  it('--labels-- 的键是 __proto__ / toString 这类名字时仍作为自己的标签保存', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        labels: '```yaml\n__proto__: 原型标签\ntoString: 字符串标签\nconstructor: 构造标签\n```',
      }),
    })

    const labels = loadCurriculum(root).exercises.get('basics-01')?.labels
    expect(labels).not.toBeNull()
    expect(Object.hasOwn(labels ?? {}, '__proto__')).toBe(true)
    expect(labels?.['__proto__']).toBe('原型标签')
    expect(labels?.['toString']).toBe('字符串标签')
    expect(labels?.['constructor']).toBe('构造标签')
  })

  it('judge: compile 却带着 --tests-- 时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        judge: 'compile',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(
      /声明 judge: compile，但出现了 --tests-- 或 --labels--/,
    )
  })

  it('judge: compile 且没有 --tests--/--labels-- 时通过', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        judge: 'compile',
        tests: null,
        labels: null,
      }),
    })

    expect(loadCurriculum(root).exercises.get('basics-01')?.judge).toBe('compile')
  })

  it('第一个小节标记之前有正文时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01').replace(
        '# --goal--',
        '这段正文没有归属\n\n# --goal--',
      ),
    })

    expect(() => loadCurriculum(root)).toThrow(/在第一个小节标记之前有正文/)
  })

  it('--hints-- 不是 Markdown 列表时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        hints: '这不是列表',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--hints-- 只能是 Markdown 列表/)
  })

  it('--hints-- 有空项时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        hints: '- \n- 提示二',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--hints-- 有空的 Hint/)
  })

  it('--hints-- 超过 3 条时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        hints: '- 一\n- 二\n- 三\n- 四',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--hints-- 最多 3 条/)
  })

  it('Goal 超过 200 字时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        goal: '字'.repeat(201),
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--goal-- 超过 200 字/)
  })

  it('Starting Code 缺少 fn main() 时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        startingCode: '// TODO: 缺少入口\n',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--starting-code-- 必须含 fn main\(\)/)
  })

  it('Starting Code 缺少 // TODO 时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([
        { id: 'basics', title: '变量与类型', exercises: ['basics-01'] },
      ]),
      'chapters/basics/basics-01.md': exerciseFile('basics-01', '示例题', {
        startingCode: 'fn main() {}\n',
      }),
    })

    expect(() => loadCurriculum(root)).toThrow(/--starting-code-- 必须以 \/\/ TODO 标注待改处/)
  })

  it('索引的 chapters 为空时明确报错', () => {
    const root = createTempRoot({
      'index.yaml': indexFile([]),
    })

    expect(() => loadCurriculum(root)).toThrow(/题库索引没有 Chapter/)
  })
})
