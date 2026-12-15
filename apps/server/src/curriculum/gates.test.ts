import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { DEFAULT_IMAGE } from '@code-learn/executor'
import type { Feedback } from '@code-learn/executor'

import {
  evaluateReferenceSolutions,
  evaluateSolutionQuality,
  evaluateStartingCodes,
  evaluateStaticGates,
} from './gates.js'
import type { GateFailure, GateId, GateRunner, QualityCheckResult } from './gates.js'
import { loadCurriculum } from './loader.js'
import type { Curriculum, ExerciseDocument } from './types.js'
import { formatVerificationReport, verifyCurriculum } from './verify.js'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const FIXTURES = join(REPO_ROOT, 'fixtures', 'curriculum-gates')
const FULL_TOOLCHAIN = 'rustc 1.83.0 (90b35a623 2024-11-26)'

interface ExpectedFailure {
  exerciseId: string
  item: string
  messageIncludes: string
}

interface FixtureCase {
  gate: GateId
  dir: string
  failures: ExpectedFailure[]
}

const cases = (
  JSON.parse(readFileSync(join(FIXTURES, 'cases.json'), 'utf8')) as { cases: FixtureCase[] }
).cases

function passingFeedback(overrides: Partial<Feedback> = {}): Feedback {
  return {
    runId: 'gate-run',
    status: 'passed',
    toolchain: FULL_TOOLCHAIN,
    compileMs: 1,
    runMs: 1,
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    ...overrides,
  }
}

function passingQuality(overrides: Partial<QualityCheckResult> = {}): QualityCheckResult {
  return {
    toolchain: FULL_TOOLCHAIN,
    fmt: { passed: true, output: '' },
    clippy: { passed: true, output: '' },
    ...overrides,
  }
}

function runnerWith(overrides: Partial<GateRunner> = {}): GateRunner {
  return {
    judge: async () => passingFeedback(),
    quality: async () => passingQuality(),
    close: async () => undefined,
    ...overrides,
  }
}

function makeExercise(overrides: Partial<ExerciseDocument> = {}): ExerciseDocument {
  return {
    id: 'sample-01',
    title: '示例',
    language: 'rust',
    judge: 'tests',
    goal: '实现 `add`。',
    startingCode: 'fn main() {\n    // TODO: 修改\n    let _ = 0;\n}\n',
    hints: ['用加法。'],
    tests: '#[test]\nfn adds_two_numbers() {\n    assert_eq!(1 + 1, 2);\n}\n',
    labels: { adds_two_numbers: '一加一等于二' },
    solution: 'fn main() {}\n',
    ...overrides,
  }
}

function curriculumOf(...exercises: ExerciseDocument[]): Curriculum {
  return {
    chapters: [
      {
        id: 'basics',
        title: '基础',
        exercises: exercises.map((exercise) => ({ id: exercise.id, title: exercise.title })),
      },
    ],
    exercises: new Map(exercises.map((exercise) => [exercise.id, exercise])),
  }
}

function matchingFailure(failures: readonly GateFailure[], expected: ExpectedFailure): GateFailure | undefined {
  return failures.find(
    (failure) =>
      failure.exerciseId === expected.exerciseId &&
      failure.item === expected.item &&
      failure.message.includes(expected.messageIncludes),
  )
}

describe('违规语料：静态门禁', () => {
  const staticCases = cases.filter((entry) => ['G1', 'G3', 'G4', 'G5'].includes(entry.gate))

  for (const entry of staticCases) {
    it(`${entry.dir} 让 ${entry.gate} 变红，并指出 Exercise 与具体条目`, () => {
      const results = evaluateStaticGates(join(FIXTURES, entry.dir))
      const target = results.find((result) => result.id === entry.gate)
      expect(target).toBeDefined()
      expect(target?.failures).toHaveLength(entry.failures.length)
      for (const expected of entry.failures) {
        expect(
          matchingFailure(target?.failures ?? [], expected),
          `实际失败：${JSON.stringify(target?.failures)}`,
        ).toBeDefined()
      }
      for (const other of results.filter((result) => result.id !== entry.gate)) {
        expect(other.failures, `${other.id} 不应被 ${entry.dir} 触发`).toEqual([])
      }
    })
  }
})

describe('执行类门禁判定', () => {
  it('G2：tests 型与 compile 型都以 passed 为通过，并按章节顺序执行', async () => {
    const testsExercise = makeExercise({ id: 'tests-01', tests: '#[test]\nfn ok() {}\n' })
    const compileExercise = makeExercise({
      id: 'compile-01',
      judge: 'compile',
      tests: null,
      labels: null,
      solution: 'fn main() {}\n',
    })
    const seen: string[] = []
    const result = await evaluateReferenceSolutions(
      curriculumOf(testsExercise, compileExercise),
      runnerWith({
        judge: async (exercise, source) => {
          seen.push(`${exercise.id}:${source.trim()}`)
          return passingFeedback({
            tests: exercise.judge === 'tests' ? [{ name: 'ok', status: 'passed' }] : [],
          })
        },
      }),
    )

    expect(result.failures).toEqual([])
    expect(seen).toEqual(['tests-01:fn main() {}', 'compile-01:fn main() {}'])
  })

  it('G2：Reference Solution 判定失败时指出哪道 Exercise 与 status', async () => {
    const result = await evaluateReferenceSolutions(
      curriculumOf(makeExercise()),
      runnerWith({
        judge: async () =>
          passingFeedback({
            status: 'test_failed',
            tests: [{ name: 'adds_two_numbers', status: 'failed', panic: 'left: 0, right: 2' }],
          }),
      }),
    )

    expect(result.failures).toEqual([
      expect.objectContaining({
        exerciseId: 'sample-01',
        item: 'Reference Solution',
        message: expect.stringContaining('status=test_failed'),
      }),
    ])
  })

  it('G2：工具链不是完整锁定的 rustc 输出时明确失败（裸版本号也不行）', async () => {
    for (const toolchain of ['rustc 1.84.0 (000000000 2025-01-01)', 'rustc 1.83.0']) {
      const result = await evaluateReferenceSolutions(
        curriculumOf(makeExercise()),
        runnerWith({
          judge: async () =>
            passingFeedback({
              toolchain,
              tests: [{ name: 'adds_two_numbers', status: 'passed' }],
            }),
        }),
      )

      expect(result.failures).toEqual([
        expect.objectContaining({
          exerciseId: 'sample-01',
          item: '锁定工具链',
          message: expect.stringContaining(toolchain),
        }),
      ])
    }
  })

  it('G6：Starting Code 抄了 Reference Solution 的正文就变红', async () => {
    const solution = 'fn main() {\n    println!("ok");\n}\n'
    const exercise = makeExercise({
      solution,
      startingCode: `${solution}\n// TODO: 删除这个错误\nfn broken() -> i32 {\n    "x"\n}\n`,
    })
    const result = await evaluateStartingCodes(
      curriculumOf(exercise),
      runnerWith({ judge: async () => passingFeedback({ status: 'compile_error' }) }),
    )

    expect(result.failures).toEqual([
      expect.objectContaining({
        exerciseId: 'sample-01',
        item: 'Starting Code',
        message: expect.stringContaining('Reference Solution 的正文'),
      }),
    ])
  })

  it('G6：改了空白、注释与标识符名字的整段抄写仍变红', async () => {
    const solution =
      'fn main() {\n    println!("{}", add(2, 3));\n}\n\nfn add(a: i32, b: i32) -> i32 {\n    a + b\n}\n'
    const exercise = makeExercise({
      solution,
      startingCode:
        'fn main(){println!("{}",sum(2,3));}\n\n// TODO: 换成自己的实现\nfn sum(x:i32,y:i32)->i32{x+y}\n',
    })
    const result = await evaluateStartingCodes(
      curriculumOf(exercise),
      runnerWith({ judge: async () => passingFeedback({ status: 'compile_error' }) }),
    )

    expect(result.failures).toEqual([
      expect.objectContaining({
        exerciseId: 'sample-01',
        item: 'Starting Code',
        message: expect.stringContaining('Reference Solution 的正文'),
      }),
    ])
  })

  it('G6：Starting Code 已经通过判定就变红', async () => {
    const result = await evaluateStartingCodes(
      curriculumOf(makeExercise()),
      runnerWith({ judge: async () => passingFeedback({ status: 'passed' }) }),
    )

    expect(result.failures).toEqual([
      expect.objectContaining({
        exerciseId: 'sample-01',
        item: 'Starting Code',
        message: expect.stringContaining('status=passed'),
      }),
    ])
  })

  it('G6：compile_error / test_failed 算未解，test_error / timeout 不能证明未解', async () => {
    const unsolved = makeExercise({ id: 'unsolved' })
    for (const status of ['compile_error', 'test_failed'] as const) {
      const result = await evaluateStartingCodes(
        curriculumOf(unsolved),
        runnerWith({ judge: async () => passingFeedback({ status }) }),
      )
      expect(result.failures).toEqual([])
    }

    for (const status of ['test_error', 'timeout'] as const) {
      const result = await evaluateStartingCodes(
        curriculumOf(makeExercise({ id: `inconclusive-${status}` })),
        runnerWith({ judge: async () => passingFeedback({ status }) }),
      )
      expect(result.failures).toEqual([
        expect.objectContaining({
          item: 'Starting Code',
          message: expect.stringContaining(`无法证明 Starting Code 未解：status=${status}`),
        }),
      ])
    }
  })

  it('G7：fmt 与 clippy 各自变红，并分别指出工具命令', async () => {
    const result = await evaluateSolutionQuality(
      curriculumOf(makeExercise()),
      runnerWith({
        quality: async () =>
          passingQuality({
            fmt: { passed: false, output: 'Diff in src/main.rs' },
            clippy: { passed: false, output: 'warning: this operation has no effect' },
          }),
      }),
    )

    expect(result.failures).toHaveLength(2)
    expect(result.failures).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          exerciseId: 'sample-01',
          item: 'cargo fmt --check',
          message: expect.stringContaining('Diff in src/main.rs'),
        }),
        expect.objectContaining({
          exerciseId: 'sample-01',
          item: 'cargo clippy -- -D warnings',
          message: expect.stringContaining('this operation has no effect'),
        }),
      ]),
    )
  })
})

describe('verifyCurriculum 汇总与输出', () => {
  it('七条结果按 G1…G7 排序；可加载的违规题库仍执行 G2/G6/G7', async () => {
    const report = await verifyCurriculum({
      rootDir: join(FIXTURES, 'g4-label-mismatch'),
      runner: runnerWith({
        judge: async (exercise, source) =>
          source === exercise.solution
            ? passingFeedback({
                tests:
                  exercise.judge === 'tests'
                    ? [{ name: 'adds_two_numbers', status: 'passed' }]
                    : [],
              })
            : passingFeedback({
                status: 'test_failed',
                tests: [{ name: 'adds_two_numbers', status: 'failed' }],
              }),
      }),
    })

    expect(report.results.map((result) => result.id)).toEqual([
      'G1',
      'G2',
      'G3',
      'G4',
      'G5',
      'G6',
      'G7',
    ])
    expect(report.loadError).toBeNull()
    expect(report.results.find((result) => result.id === 'G4')?.failures).toHaveLength(2)
    expect(report.results.filter((result) => result.id !== 'G4').every((result) => result.failures.length === 0)).toBe(true)
    expect(report.results.every((result) => result.skipped === undefined)).toBe(true)

    const output = formatVerificationReport(report)
    expect(output).toContain('✗ G4')
    expect(output).toContain('Exercise missing-label / Test Label handles_negative')
    expect(output).toContain('Exercise orphan-label / Test Label subtracts_two_numbers')
  })

  it('题库无法加载时 G2/G6/G7 明确标为未执行，而不是假装通过', async () => {
    const report = await verifyCurriculum({
      rootDir: join(FIXTURES, 'g3-judge-mismatch'),
      runner: runnerWith(),
    })

    expect(report.loadError).not.toBeNull()
    for (const id of ['G2', 'G6', 'G7'] as const) {
      const result = report.results.find((entry) => entry.id === id)
      expect(result?.failures).toEqual([])
      expect(result?.skipped).toContain('题库无法加载')
    }
    expect(formatVerificationReport(report)).toContain('G2 Reference Solution 通过自己的判定：未执行')
  })

  it('真实题库经静态门禁无失败（执行类由集成用例在锁定镜像里验证）', () => {
    const reportRoot = join(REPO_ROOT, 'curriculum', 'zh')
    const results = evaluateStaticGates(reportRoot)
    expect(results.map((result) => result.failures)).toEqual([[], [], [], []])
    expect(loadCurriculum(reportRoot).exercises.size).toBeGreaterThan(0)
  })

  it('CI 构建的镜像 tag 与门禁默认使用的 DEFAULT_IMAGE 一致', () => {
    const workflow = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
    expect(workflow).toContain(`docker build -t ${DEFAULT_IMAGE} infra/executor-image`)
  })
})
