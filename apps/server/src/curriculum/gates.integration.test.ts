import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { beforeAll, describe, expect, it } from 'vitest'

import { DEFAULT_IMAGE } from '@code-learn/executor'

import { SandboxGateRunner } from './gateRunner.js'
import {
  PINNED_RUST_TOOLCHAIN,
  evaluateReferenceSolutions,
  evaluateSolutionQuality,
  evaluateStartingCodes,
} from './gates.js'
import type { GateFailure, GateId } from './gates.js'
import { loadCurriculum } from './loader.js'
import { verifyCurriculum } from './verify.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(HERE, '..', '..', '..', '..')
const PACKAGE_DIR = join(REPO_ROOT, 'packages', 'executor')
const FIXTURES = join(REPO_ROOT, 'fixtures', 'curriculum-gates')
const IMAGE = process.env['EXECUTOR_IMAGE'] ?? DEFAULT_IMAGE
// 30 道 Exercise 的 G2/G6/G7 要串行进出沙箱；120 s 在内容补齐后已逼近实测上限。
const TEST_TIMEOUT = 300_000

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

function probeSandbox(): string | null {
  try {
    execFileSync('docker', ['version', '--format', '{{.Server.Version}}'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch (error) {
    return `没有可用的 docker daemon（${error instanceof Error ? error.message : String(error)}）`
  }

  try {
    execFileSync('docker', ['image', 'inspect', IMAGE], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return `镜像 ${IMAGE} 不存在（先构建 infra/executor-image 里的锁定镜像）`
  }
  return null
}

function matchingFailure(failures: readonly GateFailure[], expected: ExpectedFailure): GateFailure | undefined {
  return failures.find(
    (failure) =>
      failure.exerciseId === expected.exerciseId &&
      failure.item === expected.item &&
      failure.message.includes(expected.messageIncludes),
  )
}

const skipReason = probeSandbox()
if (skipReason !== null) console.warn(`[题库门禁真沙箱] 跳过：${skipReason}`)
const seam = skipReason === null ? describe : describe.skip

seam('题库门禁真沙箱：锁定镜像 + runc', () => {
  beforeAll(() => {
    // 容器里运行编好的 worker.js；真实门禁不能拿 TypeScript 源码进容器。
    execFileSync(join(PACKAGE_DIR, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.build.json'], {
      cwd: PACKAGE_DIR,
      stdio: 'inherit',
    })
  }, TEST_TIMEOUT)

  it(
    '真实题库七条门禁全绿，G2 / G6 / G7 都在锁定工具链里执行',
    async () => {
      expect(PINNED_RUST_TOOLCHAIN).toBe('rustc 1.83.0')
      const report = await verifyCurriculum()
      expect(report.loadError).toBeNull()
      expect(report.results.map((result) => result.id)).toEqual([
        'G1',
        'G2',
        'G3',
        'G4',
        'G5',
        'G6',
        'G7',
      ])
      for (const result of report.results) {
        expect(result.failures, `${result.id} ${result.title}`).toEqual([])
        expect(result.skipped, `${result.id} ${result.title}`).toBeUndefined()
      }
    },
    TEST_TIMEOUT,
  )

  it(
    '真沙箱报告的 rustc 是完整锁定输出（含 commit 与日期）',
    async () => {
      const exercise = loadCurriculum().exercises.get('basics-01')
      if (exercise === undefined) throw new Error('真实题库缺少 basics-01')
      const runner = new SandboxGateRunner()
      try {
        const feedback = await runner.judge(exercise, exercise.solution)
        expect(feedback.toolchain).toMatch(/^rustc 1\.83\.0 \([0-9a-f]+ \d{4}-\d{2}-\d{2}\)$/)
        const quality = await runner.quality(exercise)
        expect(quality.toolchain).toBe(feedback.toolchain)
      } finally {
        await runner.close()
      }
    },
    TEST_TIMEOUT,
  )

  const executionCases = cases.filter((entry) => ['G2', 'G6', 'G7'].includes(entry.gate))
  for (const entry of executionCases) {
    it(
      `${entry.dir} 在真沙箱里让 ${entry.gate} 变红，并指出 Exercise 与具体条目`,
      async () => {
        const rootDir = join(FIXTURES, entry.dir)
        const curriculum = loadCurriculum(rootDir)
        const runner = new SandboxGateRunner()
        try {
          const result =
            entry.gate === 'G2'
              ? await evaluateReferenceSolutions(curriculum, runner)
              : entry.gate === 'G6'
                ? await evaluateStartingCodes(curriculum, runner)
                : await evaluateSolutionQuality(curriculum, runner)

          expect(result.failures).toHaveLength(entry.failures.length)
          for (const expected of entry.failures) {
            expect(
              matchingFailure(result.failures, expected),
              `实际失败：${JSON.stringify(result.failures)}`,
            ).toBeDefined()
          }
        } finally {
          await runner.close()
        }
      },
      TEST_TIMEOUT,
    )
  }
})
