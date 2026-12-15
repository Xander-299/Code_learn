import { readFileSync, readdirSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parse } from 'yaml'

import type {
  ChapterSummary,
  Curriculum,
  ExerciseDocument,
  ExerciseSummary,
} from './types.js'

/**
 * 仓库里的题库根目录。从 `apps/server/src/curriculum/loader.ts`（构建后是
 * `apps/server/dist/curriculum/loader.js`）往上是仓库根，两种形态层级相同。
 */
export const DEFAULT_CURRICULUM_ROOT = fileURLToPath(
  new URL('../../../../curriculum/zh', import.meta.url),
)

/** 题库加载失败时抛出；消息要能直接告诉内容作者是哪一条索引或哪一个文件坏了。 */
export class CurriculumLoadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CurriculumLoadError'
  }
}

type ChapterDefinition = {
  id: string
  title: string
  exercises: string[]
}

/**
 * 从磁盘加载整个题库（`docs/spec.md` §3）。
 *
 * 顺序与分组只认 `index.yaml`；`chapters/` 下的目录结构不参与分组。索引与磁盘
 * 必须双向一致：索引指向不存在的文件、磁盘上有索引未列的文件、重复引用，都明确报错。
 *
 * 题库文件只认 `chapters/` 下的 `.md`（递归）；`index.yaml` 与 `chapters/` 之外的
 * 文件不参与加载。
 */
export function loadCurriculum(rootDir: string = DEFAULT_CURRICULUM_ROOT): Curriculum {
  const chapterDefinitions = readChapterDefinitions(rootDir)
  const chaptersDir = join(rootDir, 'chapters')
  const exerciseFiles = listMarkdownFiles(chaptersDir)

  const documents = new Map<string, ExerciseDocument>()
  const pathsById = new Map<string, string>()

  for (const filePath of exerciseFiles) {
    const idFromFilename = basename(filePath, '.md')
    const document = parseExerciseFile(filePath, idFromFilename)
    const previousPath = pathsById.get(document.id)
    if (previousPath !== undefined) {
      throw new CurriculumLoadError(
        `Exercise id 重复：${document.id}（${previousPath} 与 ${filePath}）`,
      )
    }
    documents.set(document.id, document)
    pathsById.set(document.id, filePath)
  }

  const referenced = new Set<string>()
  const chapters: ChapterSummary[] = []

  for (const definition of chapterDefinitions) {
    const exercises: ExerciseSummary[] = []
    for (const exerciseId of definition.exercises) {
      if (referenced.has(exerciseId)) {
        throw new CurriculumLoadError(`题库索引重复引用 Exercise：${exerciseId}`)
      }
      referenced.add(exerciseId)

      const document = documents.get(exerciseId)
      if (document === undefined) {
        throw new CurriculumLoadError(
          `题库索引引用了不存在的 Exercise 文件：${exerciseId}（应在 chapters/ 下找到 ${exerciseId}.md）`,
        )
      }
      exercises.push({ id: document.id, title: document.title })
    }
    chapters.push({ id: definition.id, title: definition.title, exercises })
  }

  for (const [id, filePath] of pathsById) {
    if (!referenced.has(id)) {
      const shownPath = relative(rootDir, filePath).split(sep).join('/')
      throw new CurriculumLoadError(`磁盘上有索引未列出的 Exercise 文件：${shownPath}`)
    }
  }

  return { chapters, exercises: documents }
}

function readChapterDefinitions(rootDir: string): ChapterDefinition[] {
  const indexPath = join(rootDir, 'index.yaml')
  const text = readText(indexPath, '题库索引')

  let parsed: unknown
  try {
    parsed = parse(text)
  } catch (error) {
    throw new CurriculumLoadError(
      `题库索引不是合法 YAML：${indexPath}（${describeError(error)}）`,
    )
  }

  if (!isRecord(parsed)) {
    throw new CurriculumLoadError(`题库索引顶层必须是对象：${indexPath}`)
  }
  if (!Array.isArray(parsed.chapters)) {
    throw new CurriculumLoadError(`题库索引缺少 chapters 数组：${indexPath}`)
  }
  if (parsed.chapters.length === 0) {
    throw new CurriculumLoadError(`题库索引没有 Chapter：${indexPath}`)
  }

  const chapterIds = new Set<string>()
  const definitions: ChapterDefinition[] = []

  parsed.chapters.forEach((rawChapter, chapterIndex) => {
    if (!isRecord(rawChapter)) {
      throw new CurriculumLoadError(
        `题库索引 chapters[${chapterIndex}] 必须是对象：${indexPath}`,
      )
    }

    const id = requireString(rawChapter.id, `index.yaml chapters[${chapterIndex}].id`)
    const title = requireString(rawChapter.title, `index.yaml chapters[${chapterIndex}].title`)
    if (chapterIds.has(id)) {
      throw new CurriculumLoadError(`题库索引的 Chapter id 重复：${id}`)
    }
    chapterIds.add(id)

    if (!Array.isArray(rawChapter.exercises)) {
      throw new CurriculumLoadError(
        `题库索引 chapters[${chapterIndex}].exercises 必须是数组：${indexPath}`,
      )
    }

    const exercises = rawChapter.exercises.map((rawId, exerciseIndex) =>
      requireString(
        rawId,
        `index.yaml chapters[${chapterIndex}].exercises[${exerciseIndex}]`,
      ),
    )

    definitions.push({ id, title, exercises })
  })

  return definitions
}

function parseExerciseFile(filePath: string, idFromFilename: string): ExerciseDocument {
  const text = readText(filePath, 'Exercise 文件').replace(/\r\n/g, '\n')
  const frontmatterMatch = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (frontmatterMatch === null) {
    throw new CurriculumLoadError(`Exercise 文件缺少 frontmatter：${filePath}`)
  }

  const frontmatterText = frontmatterMatch[1] ?? ''
  const body = text.slice(frontmatterMatch[0].length)

  let frontmatter: unknown
  try {
    frontmatter = parse(frontmatterText)
  } catch (error) {
    throw new CurriculumLoadError(
      `Exercise 的 frontmatter 不是合法 YAML：${filePath}（${describeError(error)}）`,
    )
  }
  if (!isRecord(frontmatter)) {
    throw new CurriculumLoadError(`Exercise 的 frontmatter 必须是对象：${filePath}`)
  }

  const id = requireString(frontmatter.id, `${filePath} 的 frontmatter.id`)
  if (id !== idFromFilename) {
    throw new CurriculumLoadError(
      `Exercise 的 id（${id}）与文件名（${idFromFilename}.md）不一致：${filePath}`,
    )
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    throw new CurriculumLoadError(`Exercise id 必须是 ASCII kebab-case：${id}（${filePath}）`)
  }

  const title = requireString(frontmatter.title, `${filePath} 的 frontmatter.title`)

  if (frontmatter.language !== 'rust') {
    throw new CurriculumLoadError(`Exercise 的 language 必须是 rust：${filePath}`)
  }

  const judge = frontmatter.judge
  if (judge !== 'tests' && judge !== 'compile') {
    throw new CurriculumLoadError(
      `Exercise 的 judge 必须是 tests 或 compile：${filePath}`,
    )
  }

  const sections = splitSections(body, filePath)

  const hasTestsSection = sections.has('tests')
  const hasLabelsSection = sections.has('labels')
  if (judge === 'tests') {
    if (!hasNonEmptySection(sections, 'tests') || !hasNonEmptySection(sections, 'labels')) {
      throw new CurriculumLoadError(
        `Exercise 声明 judge: tests，但缺少 --tests-- 或 --labels--：${filePath}`,
      )
    }
  } else if (hasTestsSection || hasLabelsSection) {
    throw new CurriculumLoadError(
      `Exercise 声明 judge: compile，但出现了 --tests-- 或 --labels--：${filePath}`,
    )
  }

  // 06 要把这两节真正交给执行器：测试去掉 fence 原样注入，标签解析成「测试函数名 → Test Label」。
  let tests: string | null = null
  let labels: Record<string, string> | null = null
  if (judge === 'tests') {
    tests = extractFencedBlock(sections.get('tests') ?? '', filePath, 'tests')
    if (tests.trim() === '') {
      throw new CurriculumLoadError(`Exercise 的 --tests-- 不能为空：${filePath}`)
    }
    labels = parseLabels(sections.get('labels') ?? '', filePath)
  }

  const goalSection = sections.get('goal')
  if (goalSection === undefined) {
    throw new CurriculumLoadError(`Exercise 缺少 --goal-- 小节：${filePath}`)
  }
  const goal = goalSection.trim()
  if (goal === '') {
    throw new CurriculumLoadError(`Exercise 的 --goal-- 不能为空：${filePath}`)
  }
  if ([...goal].length > 200) {
    throw new CurriculumLoadError(`Exercise 的 --goal-- 超过 200 字：${filePath}`)
  }

  const startingCodeSection = sections.get('starting-code')
  if (startingCodeSection === undefined) {
    throw new CurriculumLoadError(`Exercise 缺少 --starting-code-- 小节：${filePath}`)
  }
  const startingCode = extractFencedBlock(startingCodeSection, filePath, 'starting-code')
  if (startingCode.trim() === '') {
    throw new CurriculumLoadError(`Exercise 的 --starting-code-- 不能为空：${filePath}`)
  }
  if (!startingCode.includes('fn main()')) {
    throw new CurriculumLoadError(
      `Exercise 的 --starting-code-- 必须含 fn main()：${filePath}`,
    )
  }
  if (!startingCode.includes('// TODO')) {
    throw new CurriculumLoadError(
      `Exercise 的 --starting-code-- 必须以 // TODO 标注待改处：${filePath}`,
    )
  }

  const hintsSection = sections.get('hints')
  const solutionSection = sections.get('solution')
  if (solutionSection === undefined) {
    throw new CurriculumLoadError(`Exercise 缺少 --solution-- 小节：${filePath}`)
  }
  const solution = extractFencedBlock(solutionSection, filePath, 'solution')
  if (solution.trim() === '') {
    throw new CurriculumLoadError(`Exercise 的 --solution-- 不能为空：${filePath}`)
  }

  return {
    id,
    title,
    language: 'rust',
    judge,
    goal,
    startingCode,
    hints: hintsSection === undefined ? [] : parseHints(hintsSection, filePath),
    tests,
    labels,
    solution,
  }
}

const KNOWN_SECTIONS = new Set([
  'goal',
  'starting-code',
  'tests',
  'labels',
  'hints',
  'solution',
])

const SECTION_MARKER = /^# --([a-z][a-z-]*)--\s*$/

function splitSections(body: string, filePath: string): Map<string, string> {
  const sections = new Map<string, string>()
  let current: string | null = null
  let buffer: string[] = []
  let seenSection = false

  const flush = () => {
    if (current !== null) {
      sections.set(current, buffer.join('\n'))
    }
  }

  for (const line of body.split('\n')) {
    const match = SECTION_MARKER.exec(line)
    if (match !== null) {
      const name = match[1] ?? ''
      flush()
      if (!KNOWN_SECTIONS.has(name)) {
        throw new CurriculumLoadError(`Exercise 有未知小节 --${name}--：${filePath}`)
      }
      if (sections.has(name)) {
        throw new CurriculumLoadError(`Exercise 有重复小节 --${name}--：${filePath}`)
      }
      current = name
      buffer = []
      seenSection = true
      continue
    }
    if (!seenSection) {
      if (line.trim() !== '') {
        throw new CurriculumLoadError(
          `Exercise 在第一个小节标记之前有正文：${filePath}`,
        )
      }
      continue
    }
    if (current !== null) {
      buffer.push(line)
    }
  }
  flush()

  return sections
}

function extractFencedBlock(
  section: string,
  filePath: string,
  sectionName: string,
): string {
  const lines = section.split('\n')
  let start = -1
  for (let index = 0; index < lines.length; index += 1) {
    if (/^```[a-zA-Z0-9_-]*\s*$/.test(lines[index] ?? '')) {
      start = index
      break
    }
  }
  if (start === -1) {
    throw new CurriculumLoadError(
      `Exercise 的 --${sectionName}-- 缺少 fenced code block：${filePath}`,
    )
  }

  let end = -1
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^```\s*$/.test(lines[index] ?? '')) {
      end = index
      break
    }
  }
  if (end === -1) {
    throw new CurriculumLoadError(
      `Exercise 的 --${sectionName}-- 的 fenced code block 没有闭合：${filePath}`,
    )
  }

  const content = lines.slice(start + 1, end).join('\n')
  return content === '' ? '' : `${content}\n`
}

function parseHints(section: string, filePath: string): string[] {
  const hints: string[] = []
  let current: string[] | null = null

  const finish = () => {
    if (current !== null) {
      const hint = current.join('\n').trim()
      if (hint === '') {
        throw new CurriculumLoadError(`Exercise 的 --hints-- 有空的 Hint：${filePath}`)
      }
      hints.push(hint)
      current = null
    }
  }

  for (const line of section.split('\n')) {
    const item = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/.exec(line)
    if (item !== null) {
      finish()
      current = [item[1] ?? '']
      continue
    }
    if (line.trim() === '') {
      continue
    }
    if (current !== null && /^\s/.test(line)) {
      current.push(line.trim())
      continue
    }
    throw new CurriculumLoadError(
      `Exercise 的 --hints-- 只能是 Markdown 列表：${filePath}`,
    )
  }
  finish()

  if (hints.length > 3) {
    throw new CurriculumLoadError(`Exercise 的 --hints-- 最多 3 条：${filePath}`)
  }

  return hints
}

/** `--labels--` 是 YAML 映射：测试函数名 → **Test Label**（`docs/spec.md` §3.4）。 */
function parseLabels(section: string, filePath: string): Record<string, string> {
  const yamlText = extractFencedBlock(section, filePath, 'labels')

  let parsed: unknown
  try {
    parsed = parse(yamlText)
  } catch (error) {
    throw new CurriculumLoadError(
      `Exercise 的 --labels-- 不是合法 YAML：${filePath}（${describeError(error)}）`,
    )
  }
  if (!isRecord(parsed)) {
    throw new CurriculumLoadError(`Exercise 的 --labels-- 必须是 YAML 映射：${filePath}`)
  }

  // 用无原型对象：`__proto__` / `constructor` / `toString` 这类测试函数名是合法的 YAML 键，
  // 普通 `{}` 会把 `__proto__` 赋值吞成原型设置，或让运行时的 `labels[name]` 命中原型链。
  const labels: Record<string, string> = Object.create(null) as Record<string, string>
  for (const [testName, label] of Object.entries(parsed)) {
    if (testName.trim() === '') {
      throw new CurriculumLoadError(`Exercise 的 --labels-- 有空的测试函数名：${filePath}`)
    }
    if (typeof label !== 'string' || label.trim() === '') {
      throw new CurriculumLoadError(
        `Exercise 的 --labels-- 里 ${testName} 的 Test Label 必须是非空字符串：${filePath}`,
      )
    }
    labels[testName] = label
  }
  if (Object.keys(labels).length === 0) {
    throw new CurriculumLoadError(`Exercise 的 --labels-- 不能为空：${filePath}`)
  }
  return labels
}

function listMarkdownFiles(dir: string): string[] {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch (error) {
    throw new CurriculumLoadError(
      `题库章节目录无法读取：${dir}（${describeError(error)}）`,
    )
  }

  const files: string[] = []
  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...listMarkdownFiles(fullPath))
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(fullPath)
    }
  }
  return files.sort()
}

function readText(filePath: string, label: string): string {
  try {
    return readFileSync(filePath, 'utf8')
  } catch (error) {
    throw new CurriculumLoadError(`${label}无法读取：${filePath}（${describeError(error)}）`)
  }
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new CurriculumLoadError(`题库字段缺失或不是非空字符串：${label}`)
  }
  return value
}

function hasNonEmptySection(sections: Map<string, string>, name: string): boolean {
  const value = sections.get(name)
  return value !== undefined && value.trim() !== ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
