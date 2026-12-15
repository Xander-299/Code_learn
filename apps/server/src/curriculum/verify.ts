import { SandboxGateRunner } from './gateRunner.js'
import {
  GATE_IDS,
  GATE_TITLES,
  evaluateReferenceSolutions,
  evaluateSolutionQuality,
  evaluateStartingCodes,
  evaluateStaticGates,
} from './gates.js'
import type { GateResult, GateRunner } from './gates.js'
import { DEFAULT_CURRICULUM_ROOT, loadCurriculum } from './loader.js'

export interface VerifyCurriculumOptions {
  rootDir?: string
  /** 测试替身；不传时使用锁定镜像 + runc 的真执行器。调用结束会关闭 runner。 */
  runner?: GateRunner
}

export interface VerificationReport {
  rootDir: string
  results: GateResult[]
  /** loader 的额外格式校验；它不是七条门禁之一，但同样使命令变红。 */
  loadError: string | null
}

/**
 * 一条命令跑完七条门禁。静态门禁逐条收集全部问题；G2 / G6 / G7 需要能加载的题库，
 * 加载失败时它们明确标为未执行，而不是冒充通过。
 */
export async function verifyCurriculum(
  options: VerifyCurriculumOptions = {},
): Promise<VerificationReport> {
  const rootDir = options.rootDir ?? DEFAULT_CURRICULUM_ROOT
  const runner = options.runner ?? new SandboxGateRunner()
  try {
    const staticResults = evaluateStaticGates(rootDir)
    let curriculum: ReturnType<typeof loadCurriculum> | null = null
    let loadError: string | null = null
    try {
      curriculum = loadCurriculum(rootDir)
    } catch (error) {
      loadError = error instanceof Error ? error.message : String(error)
    }

    let executionResults: GateResult[]
    if (curriculum === null) {
      const reason = `题库无法加载：${loadError ?? '未知错误'}`
      executionResults = ['G2', 'G6', 'G7'].map((id) => ({
        id: id as 'G2' | 'G6' | 'G7',
        title: GATE_TITLES[id as 'G2' | 'G6' | 'G7'],
        failures: [],
        skipped: reason,
      }))
    } else {
      executionResults = [
        await evaluateReferenceSolutions(curriculum, runner),
        await evaluateStartingCodes(curriculum, runner),
        await evaluateSolutionQuality(curriculum, runner),
      ]
    }

    const byId = new Map<string, GateResult>()
    for (const result of [...staticResults, ...executionResults]) byId.set(result.id, result)
    const results = GATE_IDS.map((id) => {
      const found = byId.get(id)
      if (found === undefined) throw new Error(`门禁结果缺少 ${id}`)
      return found
    })
    return { rootDir, results, loadError }
  } finally {
    await runner.close()
  }
}

export function verificationFailed(report: VerificationReport): boolean {
  return (
    report.loadError !== null ||
    report.results.some((result) => result.failures.length > 0 || result.skipped !== undefined)
  )
}

export function formatVerificationReport(report: VerificationReport): string {
  const lines = [`题库门禁：${report.rootDir}`]
  if (report.loadError !== null) lines.push(`✗ 题库加载：${report.loadError}`)

  for (const result of report.results) {
    if (result.skipped !== undefined) {
      lines.push(`- ${result.id} ${result.title}：未执行（${result.skipped}）`)
      continue
    }
    if (result.failures.length === 0) {
      lines.push(`✓ ${result.id} ${result.title}`)
      continue
    }
    lines.push(`✗ ${result.id} ${result.title}（${result.failures.length} 项）`)
    for (const failure of result.failures) {
      const subject =
        failure.exerciseId === undefined ? '题库' : `Exercise ${failure.exerciseId}`
      const [first = '', ...rest] = failure.message.split('\n')
      lines.push(`  - ${subject} / ${failure.item}：${first}`)
      for (const line of rest) lines.push(`      ${line}`)
    }
  }

  const failed = report.results.filter((result) => result.failures.length > 0).length
  const skipped = report.results.filter((result) => result.skipped !== undefined).length
  lines.push(
    `结果：${report.results.length - failed - skipped} 条通过，${failed} 条失败，${skipped} 条未执行`,
  )
  return lines.join('\n')
}
