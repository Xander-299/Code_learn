import { readFileSync, readdirSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'

import { parse } from 'yaml'

import type { Feedback } from '@code-learn/executor'

import type { Curriculum, ExerciseDocument } from './types.js'

export const GATE_IDS = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'] as const
export type GateId = (typeof GATE_IDS)[number]

export const GATE_TITLES: Record<GateId, string> = {
  G1: '索引与磁盘双向一致',
  G2: 'Reference Solution 通过自己的判定',
  G3: '判定声明与内容双向匹配',
  G4: 'Hidden Test 与 Test Label 双向匹配',
  G5: 'Hint 非空',
  G6: 'Starting Code 未解',
  G7: 'Reference Solution 通过 lint 与格式化',
}

/** 镜像 `rust:1.83-slim-bookworm` 里的实际版本（ADR 0005）。 */
export const PINNED_RUST_TOOLCHAIN = 'rustc 1.83.0'

export interface GateFailure {
  gate: GateId
  exerciseId?: string
  /** 具体是哪一条：`--labels--`、`Hint #1`、`cargo fmt --check` 等。 */
  item: string
  message: string
}

export interface GateResult {
  id: GateId
  title: string
  failures: GateFailure[]
  /** 例如题库无法加载时，依赖加载结果的执行类门禁不能假装通过。 */
  skipped?: string
}

export interface ToolCheck {
  passed: boolean
  output: string
}

export interface QualityCheckResult {
  toolchain: string
  fmt: ToolCheck
  clippy: ToolCheck
}

/** 门禁与执行环境之间的缝：单测可以注入确定性替身，真跑用 `SandboxGateRunner`。 */
export interface GateRunner {
  judge(exercise: ExerciseDocument, source: string): Promise<Feedback>
  quality(exercise: ExerciseDocument): Promise<QualityCheckResult>
  close(): Promise<void>
}

interface IndexReference {
  exerciseId: string
  chapterIndex: number
  exerciseIndex: number
}

interface RawExercise {
  relativePath: string
  idFromFilename: string
  frontmatter: Record<string, unknown> | null
  frontmatterError: string | null
  sections: Map<string, string>
}

interface RawSnapshot {
  files: RawExercise[]
  references: IndexReference[]
  indexFailures: GateFailure[]
  chaptersReadError: string | null
}

/**
 * 静态门禁直接读原始 Markdown，而不是先调用 `loadCurriculum`：loader 遇到第一条格式/判定
 * 错误就抛异常，无法让 G1 / G3 / G4 / G5 各自收集并指出问题。真正执行判定的门禁仍用 loader
 * 产出的 `ExerciseDocument`，运行时加载规则也保持不变。
 */
export function evaluateStaticGates(rootDir: string): GateResult[] {
  const snapshot = readSnapshot(rootDir)
  return [
    result('G1', checkIndexAndDisk(snapshot)),
    result('G3', checkJudgeSections(snapshot)),
    result('G4', checkTestLabels(snapshot)),
    result('G5', checkHints(snapshot)),
  ]
}

export async function evaluateReferenceSolutions(
  curriculum: Curriculum,
  runner: GateRunner,
  expectedToolchain: string = PINNED_RUST_TOOLCHAIN,
): Promise<GateResult> {
  const failures: GateFailure[] = []
  for (const exercise of orderedExercises(curriculum)) {
    let feedback: Feedback
    try {
      feedback = await runner.judge(exercise, exercise.solution)
    } catch (error) {
      failures.push(
        failure(
          'G2',
          exercise.id,
          'Reference Solution',
          `无法执行判定：${error instanceof Error ? error.message : String(error)}`,
        ),
      )
      continue
    }

    if (!matchesToolchain(feedback.toolchain, expectedToolchain)) {
      failures.push(
        failure(
          'G2',
          exercise.id,
          '锁定工具链',
          `期望 ${expectedToolchain}，实际 ${feedback.toolchain || '空'}`,
        ),
      )
    }
    if (feedback.status !== 'passed') {
      failures.push(
        failure(
          'G2',
          exercise.id,
          'Reference Solution',
          `未通过自己的判定：status=${feedback.status}${feedbackDetail(feedback)}`,
        ),
      )
      continue
    }
    if (exercise.judge === 'tests') {
      if (feedback.tests.length === 0) {
        failures.push(
          failure(
            'G2',
            exercise.id,
            'Reference Solution',
            'judge: tests 的判定没有返回任何 Hidden Test 结果',
          ),
        )
      } else if (feedback.tests.some((test) => test.status !== 'passed')) {
        failures.push(
          failure(
            'G2',
            exercise.id,
            'Reference Solution',
            `status=passed 但仍有未通过的 Hidden Test：${feedback.tests
              .filter((test) => test.status !== 'passed')
              .map((test) => test.name)
              .join('、')}`,
          ),
        )
      }
    }
  }
  return result('G2', failures)
}

export async function evaluateStartingCodes(
  curriculum: Curriculum,
  runner: GateRunner,
  expectedToolchain: string = PINNED_RUST_TOOLCHAIN,
): Promise<GateResult> {
  const failures: GateFailure[] = []
  for (const exercise of orderedExercises(curriculum)) {
    if (containsCopiedSolution(exercise.startingCode, exercise.solution)) {
      failures.push(
        failure(
          'G6',
          exercise.id,
          'Starting Code',
          '包含 Reference Solution 的正文（忽略空白、注释与标识符改名；应保持未解状态）',
        ),
      )
    }

    let feedback: Feedback
    try {
      feedback = await runner.judge(exercise, exercise.startingCode)
    } catch (error) {
      failures.push(
        failure(
          'G6',
          exercise.id,
          'Starting Code',
          `无法执行判定：${error instanceof Error ? error.message : String(error)}`,
        ),
      )
      continue
    }

    if (!matchesToolchain(feedback.toolchain, expectedToolchain)) {
      failures.push(
        failure(
          'G6',
          exercise.id,
          '锁定工具链',
          `期望 ${expectedToolchain}，实际 ${feedback.toolchain || '空'}`,
        ),
      )
    }
    if (feedback.status === 'passed') {
      failures.push(
        failure(
          'G6',
          exercise.id,
          'Starting Code',
          'Starting Code 通过了判定（status=passed）',
        ),
      )
    } else if (feedback.status !== 'compile_error' && feedback.status !== 'test_failed') {
      failures.push(
        failure(
          'G6',
          exercise.id,
          'Starting Code',
          `无法证明 Starting Code 未解：status=${feedback.status}${feedbackDetail(feedback)}`,
        ),
      )
    }
  }
  return result('G6', failures)
}

export async function evaluateSolutionQuality(
  curriculum: Curriculum,
  runner: GateRunner,
  expectedToolchain: string = PINNED_RUST_TOOLCHAIN,
): Promise<GateResult> {
  const failures: GateFailure[] = []
  for (const exercise of orderedExercises(curriculum)) {
    let quality: QualityCheckResult
    try {
      quality = await runner.quality(exercise)
    } catch (error) {
      failures.push(
        failure(
          'G7',
          exercise.id,
          'Reference Solution',
          `无法在锁定镜像里执行 lint 与格式化：${error instanceof Error ? error.message : String(error)}`,
        ),
      )
      continue
    }

    if (!matchesToolchain(quality.toolchain, expectedToolchain)) {
      failures.push(
        failure(
          'G7',
          exercise.id,
          '锁定工具链',
          `期望 ${expectedToolchain}，实际 ${quality.toolchain || '空'}`,
        ),
      )
    }
    if (!quality.fmt.passed) {
      failures.push(
        failure(
          'G7',
          exercise.id,
          'cargo fmt --check',
          toolFailureMessage(quality.fmt.output),
        ),
      )
    }
    if (!quality.clippy.passed) {
      failures.push(
        failure(
          'G7',
          exercise.id,
          'cargo clippy -- -D warnings',
          toolFailureMessage(quality.clippy.output),
        ),
      )
    }
  }
  return result('G7', failures)
}

function result(id: GateId, failures: GateFailure[]): GateResult {
  return { id, title: GATE_TITLES[id], failures }
}

function failure(
  gate: GateId,
  exerciseId: string | undefined,
  item: string,
  message: string,
): GateFailure {
  return { gate, exerciseId, item, message }
}

function orderedExercises(curriculum: Curriculum): ExerciseDocument[] {
  const ordered: ExerciseDocument[] = []
  for (const chapter of curriculum.chapters) {
    for (const summary of chapter.exercises) {
      const exercise = curriculum.exercises.get(summary.id)
      if (exercise !== undefined) ordered.push(exercise)
    }
  }
  return ordered
}

function feedbackDetail(feedback: Feedback): string {
  const parts: string[] = []
  const failed = feedback.tests.filter((test) => test.status === 'failed')
  if (failed.length > 0) parts.push(`失败的 Hidden Test：${failed.map((test) => test.name).join('、')}`)
  const diagnostic =
    feedback.diagnostics.find((entry) => entry.level === 'error') ?? feedback.diagnostics[0]
  if (diagnostic !== undefined) parts.push(`Diagnostic：${diagnostic.message}`)
  return parts.length === 0 ? '' : `（${parts.join('；')}）`
}

function toolFailureMessage(output: string): string {
  const shown = truncate(output.trim(), 2400)
  return shown === '' ? '未通过（工具没有输出）' : `未通过：\n${shown}`
}

function truncate(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength)}…（已截断）`
}

function matchesToolchain(actual: string, expected: string): boolean {
  // `rustc --version` 的完整输出带 commit 与日期：`rustc 1.83.0 (90b35a623 2024-11-26)`。
  // 只报裸版本号不能证明跑的是镜像里那份被锁定的工具链。
  const escaped = expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${escaped} \\([0-9a-f]+ \\d{4}-\\d{2}-\\d{2}\\)$`).test(actual)
}

/**
 * G6 的正文检查：把 Rust 源码切成忽略空白与注释、把标识符统一成占位的 token 序列，
 * 再检查 Reference Solution 的整段正文是否作为连续子序列出现在 Starting Code 里。
 * 这样改空白、改注释或给函数/变量改名都藏不住完整抄来的正文。
 */
function containsCopiedSolution(startingCode: string, solution: string): boolean {
  const needle = codeTokens(solution)
  if (needle.length === 0) return false
  const haystack = codeTokens(startingCode)
  for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    if (needle.every((token, offset) => haystack[start + offset] === token)) return true
  }
  return false
}

function codeTokens(code: string): string[] {
  const tokens: string[] = []
  let index = 0
  while (index < code.length) {
    const char = code[index] ?? ''
    const next = code[index + 1] ?? ''

    if (/\s/u.test(char)) {
      index += 1
      continue
    }
    if (char === '/' && next === '/') {
      index += 2
      while (index < code.length && code[index] !== '\n') index += 1
      continue
    }
    if (char === '/' && next === '*') {
      index += 2
      let depth = 1
      while (index < code.length && depth > 0) {
        if (code[index] === '/' && code[index + 1] === '*') {
          depth += 1
          index += 2
        } else if (code[index] === '*' && code[index + 1] === '/') {
          depth -= 1
          index += 2
        } else {
          index += 1
        }
      }
      continue
    }
    if (char === '"' || (char === 'b' && next === '"')) {
      const start = index
      if (char === 'b') index += 1
      index += 1
      while (index < code.length) {
        if (code[index] === '\\') index += 2
        else if (code[index] === '"') {
          index += 1
          break
        } else index += 1
      }
      tokens.push(`str:${code.slice(start, index)}`)
      continue
    }
    if (char === "'") {
      const literal = readCharLiteral(code, index)
      if (literal !== null) {
        tokens.push(`char:${literal.text}`)
        index = literal.next
        continue
      }
      tokens.push("p:'")
      index += 1
      continue
    }
    if (/[A-Za-z_]/u.test(char)) {
      index += 1
      while (index < code.length && /[A-Za-z0-9_]/u.test(code[index] ?? '')) index += 1
      tokens.push('id')
      continue
    }
    if (/[0-9]/u.test(char)) {
      const start = index
      index += 1
      while (index < code.length && /[A-Za-z0-9_.]/u.test(code[index] ?? '')) index += 1
      tokens.push(`num:${code.slice(start, index)}`)
      continue
    }
    tokens.push(`p:${char}`)
    index += 1
  }
  return tokens
}

function readCharLiteral(
  code: string,
  start: number,
): { text: string; next: number } | null {
  let index = start + 1
  if (index >= code.length) return null
  if (code[index] === '\\') {
    index += 1
    if (code[index] === 'u' && code[index + 1] === '{') {
      index += 2
      while (index < code.length && code[index] !== '}') index += 1
      if (code[index] === '}') index += 1
    } else {
      index += 1
    }
  } else {
    index += 1
  }
  if (code[index] !== "'") return null
  return { text: code.slice(start, index + 1), next: index + 1 }
}

function readSnapshot(rootDir: string): RawSnapshot {
  const index = readIndex(rootDir)
  const chaptersDir = join(rootDir, 'chapters')
  let paths: string[] = []
  let chaptersReadError: string | null = null
  try {
    paths = listMarkdownFiles(chaptersDir)
  } catch (error) {
    chaptersReadError = `无法读取 chapters/：${error instanceof Error ? error.message : String(error)}`
  }

  const files: RawExercise[] = []
  for (const fullPath of paths) {
    try {
      files.push(readRawExercise(rootDir, fullPath))
    } catch (error) {
      const relativePath = relative(rootDir, fullPath).split(sep).join('/')
      files.push({
        relativePath,
        idFromFilename: basename(fullPath, '.md'),
        frontmatter: null,
        frontmatterError: `无法读取文件：${error instanceof Error ? error.message : String(error)}`,
        sections: new Map(),
      })
    }
  }

  return {
    files,
    references: index.references,
    indexFailures: index.failures,
    chaptersReadError,
  }
}

function readIndex(rootDir: string): {
  references: IndexReference[]
  failures: GateFailure[]
} {
  const failures: GateFailure[] = []
  const references: IndexReference[] = []
  let text: string
  try {
    text = readFileSync(join(rootDir, 'index.yaml'), 'utf8').replace(/\r\n?/g, '\n')
  } catch (error) {
    failures.push(
      failure('G1', undefined, 'index.yaml', `无法读取题库索引：${String(error)}`),
    )
    return { references, failures }
  }

  let parsed: unknown
  try {
    parsed = parse(text)
  } catch (error) {
    failures.push(
      failure(
        'G1',
        undefined,
        'index.yaml',
        `不是合法 YAML：${error instanceof Error ? error.message : String(error)}`,
      ),
    )
    return { references, failures }
  }
  if (!isRecord(parsed)) {
    failures.push(failure('G1', undefined, 'index.yaml', '顶层必须是对象'))
    return { references, failures }
  }
  if (!Array.isArray(parsed['chapters'])) {
    failures.push(failure('G1', undefined, 'index.yaml', '缺少 chapters 数组'))
    return { references, failures }
  }
  if (parsed['chapters'].length === 0) {
    failures.push(failure('G1', undefined, 'index.yaml', '没有任何 Chapter'))
  }

  const chapterIds = new Set<string>()
  parsed['chapters'].forEach((rawChapter, chapterIndex) => {
    if (!isRecord(rawChapter)) {
      failures.push(
        failure('G1', undefined, `chapters[${chapterIndex}]`, 'Chapter 必须是对象'),
      )
      return
    }
    const chapterId = rawChapter['id']
    if (typeof chapterId !== 'string' || chapterId.trim() === '') {
      failures.push(
        failure('G1', undefined, `chapters[${chapterIndex}].id`, 'Chapter 缺少非空 id'),
      )
    } else if (chapterIds.has(chapterId)) {
      failures.push(
        failure('G1', undefined, `Chapter ${chapterId}`, 'Chapter id 重复'),
      )
    } else {
      chapterIds.add(chapterId)
    }

    const rawExercises = rawChapter['exercises']
    if (!Array.isArray(rawExercises)) {
      failures.push(
        failure(
          'G1',
          undefined,
          `chapters[${chapterIndex}].exercises`,
          'exercises 必须是数组',
        ),
      )
      return
    }
    rawExercises.forEach((rawId, exerciseIndex) => {
      if (typeof rawId !== 'string' || rawId.trim() === '') {
        failures.push(
          failure(
            'G1',
            undefined,
            `chapters[${chapterIndex}].exercises[${exerciseIndex}]`,
            'Exercise id 必须是非空字符串',
          ),
        )
        return
      }
      references.push({ exerciseId: rawId, chapterIndex, exerciseIndex })
    })
  })

  return { references, failures }
}

function readRawExercise(rootDir: string, fullPath: string): RawExercise {
  const text = readFileSync(fullPath, 'utf8').replace(/\r\n?/g, '\n')
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  let frontmatter: Record<string, unknown> | null = null
  let frontmatterError: string | null = null
  let body = text
  if (match === null) {
    frontmatterError = '缺少 frontmatter'
  } else {
    body = text.slice(match[0].length)
    try {
      const parsed: unknown = parse(match[1] ?? '')
      if (isRecord(parsed)) frontmatter = parsed
      else frontmatterError = 'frontmatter 必须是对象'
    } catch (error) {
      frontmatterError = `frontmatter 不是合法 YAML：${error instanceof Error ? error.message : String(error)}`
    }
  }

  return {
    relativePath: relative(rootDir, fullPath).split(sep).join('/'),
    idFromFilename: basename(fullPath, '.md'),
    frontmatter,
    frontmatterError,
    sections: splitRawSections(body),
  }
}

function splitRawSections(body: string): Map<string, string> {
  const sections = new Map<string, string>()
  let current: string | null = null
  let buffer: string[] = []
  const flush = () => {
    if (current !== null && !sections.has(current)) sections.set(current, buffer.join('\n'))
  }
  for (const line of body.split('\n')) {
    const match = /^# --([a-z][a-z-]*)--\s*$/.exec(line)
    if (match !== null) {
      flush()
      current = match[1] ?? ''
      buffer = []
      continue
    }
    if (current !== null) buffer.push(line)
  }
  flush()
  return sections
}

function listMarkdownFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listMarkdownFiles(fullPath))
    else if (entry.isFile() && entry.name.endsWith('.md')) files.push(fullPath)
  }
  return files.sort()
}

function checkIndexAndDisk(snapshot: RawSnapshot): GateFailure[] {
  const failures = [...snapshot.indexFailures]
  if (snapshot.chaptersReadError !== null) {
    failures.push(
      failure('G1', undefined, 'chapters/', snapshot.chaptersReadError),
    )
  }

  const filesById = new Map<string, RawExercise[]>()
  for (const file of snapshot.files) {
    const existing = filesById.get(file.idFromFilename)
    if (existing === undefined) filesById.set(file.idFromFilename, [file])
    else existing.push(file)

    const declaredId = file.frontmatter?.['id']
    if (typeof declaredId === 'string' && declaredId !== file.idFromFilename) {
      failures.push(
        failure(
          'G1',
          file.idFromFilename,
          'frontmatter.id',
          `frontmatter.id（${declaredId}）与文件名（${file.idFromFilename}.md）不一致`,
        ),
      )
    }
  }

  for (const [id, files] of filesById) {
    if (files.length > 1) {
      failures.push(
        failure(
          'G1',
          id,
          'chapters/',
          `多个文件使用同一个 Exercise id：${files.map((file) => file.relativePath).join('、')}`,
        ),
      )
    }
  }

  const referenced = new Set<string>()
  for (const reference of snapshot.references) {
    const id = reference.exerciseId
    if (referenced.has(id)) {
      failures.push(
        failure('G1', id, 'index.yaml', `索引重复引用 Exercise：${id}`),
      )
    } else {
      referenced.add(id)
    }
    if (!filesById.has(id)) {
      failures.push(
        failure(
          'G1',
          id,
          'index.yaml',
          `引用了不存在的文件：chapters/**/${id}.md`,
        ),
      )
    }
  }

  for (const file of snapshot.files) {
    if (!referenced.has(file.idFromFilename)) {
      failures.push(
        failure(
          'G1',
          file.idFromFilename,
          file.relativePath,
          '磁盘上有索引未列出的 Exercise 文件',
        ),
      )
    }
  }

  return failures
}

function checkJudgeSections(snapshot: RawSnapshot): GateFailure[] {
  const failures: GateFailure[] = []
  for (const file of snapshot.files) {
    const id = file.idFromFilename
    if (file.frontmatter === null) {
      failures.push(
        failure(
          'G3',
          id,
          'frontmatter',
          `无法读取 judge：${file.frontmatterError ?? 'frontmatter 不可用'}`,
        ),
      )
      continue
    }

    const judge = file.frontmatter['judge']
    const hasTests = file.sections.has('tests')
    const hasLabels = file.sections.has('labels')
    if (judge !== 'tests' && judge !== 'compile') {
      failures.push(
        failure(
          'G3',
          id,
          'judge',
          `judge 必须是 tests 或 compile，实际是 ${describeValue(judge)}`,
        ),
      )
      continue
    }

    if (judge === 'tests') {
      if (!hasTests) {
        failures.push(failure('G3', id, '--tests--', 'judge: tests 缺少 --tests--'))
      } else if ((file.sections.get('tests') ?? '').trim() === '') {
        failures.push(failure('G3', id, '--tests--', 'judge: tests 的 --tests-- 不能为空'))
      }
      if (!hasLabels) {
        failures.push(failure('G3', id, '--labels--', 'judge: tests 缺少 --labels--'))
      } else if ((file.sections.get('labels') ?? '').trim() === '') {
        failures.push(failure('G3', id, '--labels--', 'judge: tests 的 --labels-- 不能为空'))
      }
    } else {
      if (hasTests) {
        failures.push(failure('G3', id, '--tests--', 'judge: compile 不允许出现 --tests--'))
      }
      if (hasLabels) {
        failures.push(failure('G3', id, '--labels--', 'judge: compile 不允许出现 --labels--'))
      }
    }
  }
  return failures
}

function checkTestLabels(snapshot: RawSnapshot): GateFailure[] {
  const failures: GateFailure[] = []
  for (const file of snapshot.files) {
    const id = file.idFromFilename
    if (file.frontmatter?.['judge'] !== 'tests') continue
    const testsSection = file.sections.get('tests')
    const labelsSection = file.sections.get('labels')
    if (testsSection === undefined || labelsSection === undefined) continue

    const testsBlock = extractFence(testsSection)
    if ('error' in testsBlock) {
      failures.push(failure('G4', id, '--tests--', testsBlock.error))
      continue
    }
    const labelsBlock = extractFence(labelsSection)
    if ('error' in labelsBlock) {
      failures.push(failure('G4', id, '--labels--', labelsBlock.error))
      continue
    }

    let parsed: unknown
    try {
      parsed = parse(labelsBlock.code)
    } catch (error) {
      failures.push(
        failure(
          'G4',
          id,
          '--labels--',
          `不是合法 YAML：${error instanceof Error ? error.message : String(error)}`,
        ),
      )
      continue
    }
    if (!isRecord(parsed)) {
      failures.push(failure('G4', id, '--labels--', '必须是 YAML 映射：测试函数名 → Test Label'))
      continue
    }

    const labels = parsed
    for (const [testName, label] of Object.entries(labels)) {
      if (testName.trim() === '') {
        failures.push(failure('G4', id, '--labels--', '有空的测试函数名'))
      }
      if (typeof label !== 'string' || label.trim() === '') {
        failures.push(
          failure(
            'G4',
            id,
            `Test Label ${testName || '(空)'}`,
            'Test Label 必须是非空字符串',
          ),
        )
      }
    }

    const testNames = extractTestNames(testsBlock.code)
    if (testNames.size === 0) {
      failures.push(
        failure('G4', id, '--tests--', 'judge: tests 的 --tests-- 里没有 #[test] 函数'),
      )
    }
    for (const testName of testNames) {
      if (!Object.hasOwn(labels, testName)) {
        failures.push(
          failure(
            'G4',
            id,
            `Test Label ${testName}`,
            `#[test] ${testName} 缺少对应的 Test Label`,
          ),
        )
      }
    }
    for (const labelName of Object.keys(labels)) {
      if (!testNames.has(labelName)) {
        failures.push(
          failure(
            'G4',
            id,
            `Test Label ${labelName}`,
            `Test Label 指向不存在的 #[test]：${labelName}`,
          ),
        )
      }
    }
  }
  return failures
}

function checkHints(snapshot: RawSnapshot): GateFailure[] {
  const failures: GateFailure[] = []
  for (const file of snapshot.files) {
    const id = file.idFromFilename
    const section = file.sections.get('hints')
    if (section === undefined) continue

    let current: string[] | null = null
    let count = 0
    const finish = () => {
      if (current === null) return
      count += 1
      if (current.join('\n').trim() === '') {
        failures.push(failure('G5', id, `Hint #${count}`, 'Hint 不能为空'))
      }
      current = null
    }

    for (const line of section.split('\n')) {
      const item = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/.exec(line)
      if (item !== null) {
        finish()
        current = [item[1] ?? '']
        continue
      }
      if (/^\s*(?:[-*+]|\d+\.)\s*$/.test(line)) {
        finish()
        current = ['']
        continue
      }
      if (line.trim() === '') continue
      if (current !== null && /^\s/.test(line)) {
        current.push(line.trim())
        continue
      }
      failures.push(
        failure('G5', id, '--hints--', 'Hint 必须是 Markdown 列表项'),
      )
    }
    finish()
  }
  return failures
}

type FenceResult = { code: string } | { error: string }

function extractFence(section: string): FenceResult {
  const lines = section.split('\n')
  let start = -1
  for (let index = 0; index < lines.length; index += 1) {
    if (/^```[a-zA-Z0-9_-]*\s*$/.test(lines[index] ?? '')) {
      start = index
      break
    }
  }
  if (start === -1) return { error: '缺少 fenced code block' }

  let end = -1
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^```\s*$/.test(lines[index] ?? '')) {
      end = index
      break
    }
  }
  if (end === -1) return { error: 'fenced code block 没有闭合' }
  const content = lines.slice(start + 1, end).join('\n')
  return { code: content === '' ? '' : `${content}\n` }
}

/** 取 `#[test]` 后面的函数名；其它属性、`pub` 与 `async` 允许出现在两者之间。 */
function extractTestNames(tests: string): Set<string> {
  const names = new Set<string>()
  const testAttribute = /^[ \t]*#\s*\[\s*test\s*\]/gm
  while (testAttribute.exec(tests) !== null) {
    const rest = tests.slice(testAttribute.lastIndex)
    const fn = /^\s*(?:#\s*\[[^\]]*\]\s*)*(?:pub(?:\s*\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(
      rest,
    )
    if (fn?.[1] !== undefined) names.add(fn[1])
  }
  return names
}

function describeValue(value: unknown): string {
  return value === undefined ? '缺失' : JSON.stringify(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
