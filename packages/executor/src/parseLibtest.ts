import type { PhaseCapture } from './capture.js'
import type { TestResult } from './feedback.js'
import { excerpt } from './text.js'

/** 运行阶段（`cargo test --offline -- --test-threads=1 <模块>`）的判定。 */
export interface RunOutcome {
  /**
   * 解析器自己只会给出 `passed` / `test_failed` / `test_error`；`timeout` 由 worker 在
   * 预算到点时覆盖，表示运行被掐断、libtest 没写完汇总行。
   */
  status: 'passed' | 'test_failed' | 'test_error' | 'timeout'
  tests: TestResult[]
  /** `test_error` 时给人看的原因，只进日志、不进 **Feedback**。其余状态为 null。 */
  errorReason: string | null
}

const RUNNING_TESTS = /^running (\d+) tests?$/
const TEST_LINE = /^test (.+) \.\.\. (ok|FAILED)$/
const PANIC_HEADER = /^---- (.+) stdout ----$/
const FAILURE_LIST_ITEM = /^ {4}(\S.*)$/
const TEST_SUMMARY =
  /^test result: (ok|FAILED)\. (\d+) passed; (\d+) failed; (\d+) ignored; (\d+) measured; (\d+) filtered out; finished in \d+(?:\.\d+)?s$/

interface Summary {
  outcome: 'ok' | 'FAILED'
  passed: number
  failed: number
  ignored: number
  measured: number
}

/**
 * 把 libtest 的文本输出变成逐条 **Hidden Test** 的判定。
 *
 * libtest 没有稳定的机器格式，所以这里读的人读的那几行。工具链被 ADR 0005 钉死，形状因此稳定。
 *
 * **按结构读，不按「遇到某一行就停」读。** 失败测试的捕获输出会被原样印在它的
 * `---- <名字> stdout ----` 段里，学员的 `println!` 完全可能打出一行 `failures:` 或
 * `---- 随便什么 ----`；把段体边界交给「行内容」判断，就会把学员的断言失败判成平台出错。
 * 所以先把整段的骨架认出来：**汇总行在最后**、**失败名单紧贴汇总行**、**段标题只在名单之外**，
 * 并且**只有名字属于失败测试的那一行才算段标题**——其余的 `---- … ----` 是段体内容。
 *
 * **读不出来就是 `test_error`，标本上不猜。**
 */
export function parseRunOutput(capture: PhaseCapture): RunOutcome {
  if (capture.signalCode !== null) {
    return failed(`运行进程被信号 ${capture.signalCode} 杀死，libtest 输出不完整`)
  }

  const lines = capture.stdout.split('\n').map((line) => line.trimEnd())

  const summaryIndex = lastMeaningfulLine(lines)
  if (summaryIndex === -1) return failed('输出是空的，libtest 没跑起来')

  const summary = TEST_SUMMARY.exec(lines[summaryIndex] ?? '')
  if (summary === null) {
    return failed(`最后一行不是 "test result:" 汇总行：${excerpt(lines[summaryIndex] ?? '', 120)}`)
  }
  for (let index = 0; index < summaryIndex; index += 1) {
    if (TEST_SUMMARY.test(lines[index] ?? '')) {
      return failed(`第 ${index + 1} 行还有一条 test result 汇总行，一次运行不该有两份结果`)
    }
  }

  const failureList = findFailureList(lines, summaryIndex)
  const listHeader = failureList.header

  // 段标题（第一个 `failures:`）只在有失败测试时出现，且必须在名单之外——名单里的空行之后不行。
  const sectionHeader = findSectionHeader(lines, listHeader >= 0 ? listHeader : summaryIndex)
  if (sectionHeader === -1 && listHeader >= 0) {
    return failed('有失败名单，却没有 failures: 段标题')
  }
  if (sectionHeader >= 0 && listHeader < 0) {
    return failed('出现了 failures: 段标题，却没有失败名单')
  }

  const testRegionEnd = sectionHeader >= 0 ? sectionHeader : summaryIndex
  const tests = parseTestLines(lines, testRegionEnd)
  if (typeof tests === 'string') return failed(tests)

  const failedNames = tests.tests.filter((test) => test.status === 'failed').map((test) => test.name)
  const sections = readPanicSections(
    lines,
    testRegionEnd + 1,
    listHeader >= 0 ? listHeader : summaryIndex,
    failedNames,
  )
  if (typeof sections === 'string') return failed(sections)

  return judge({
    announced: tests.announced,
    tests: tests.tests,
    sections,
    listedFailures: failureList.names,
    failedNames,
    summary: {
      outcome: summary[1] === 'ok' ? 'ok' : 'FAILED',
      passed: Number(summary[2]),
      failed: Number(summary[3]),
      ignored: Number(summary[4]),
      measured: Number(summary[5]),
    },
    exitCode: capture.exitCode,
  })
}

/**
 * 从被预算掐断的运行输出里取出**已经完成的**逐条测试行（规格「保留已捕获的输出」）。
 *
 * 只认 `running N tests` 之后连续的 `test <名字> ... ok|FAILED` 行，只读完整行；没有换行的
 * 最后一段（正在跑、还没出结果的那条）不读。不要求汇总行——超时时它不会出现，`status` 由
 * worker 落 `timeout`。
 */
export function readCompletedTestLines(stdout: string): TestResult[] {
  const lines = stdout.split('\n')
  if (lines.length > 0 && lines[lines.length - 1] !== '') lines.pop()

  const tests: TestResult[] = []
  let seenRunning = false
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (!seenRunning) {
      if (RUNNING_TESTS.test(line)) seenRunning = true
      continue
    }
    if (line === '') continue
    const test = TEST_LINE.exec(line)
    if (test === null) break
    tests.push({ name: test[1] ?? '', status: test[2] === 'ok' ? 'passed' : 'failed' })
  }
  return tests
}

function lastMeaningfulLine(lines: readonly string[]): number {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if ((lines[index] ?? '') !== '') return index
  }
  return -1
}

/** 失败名单紧贴汇总行：从汇总行往上，是一段四格缩进的名字，再上面才是 `failures:` 标题。 */
function findFailureList(
  lines: readonly string[],
  summaryIndex: number,
): { header: number; names: string[] } {
  let cursor = summaryIndex - 1
  while (cursor >= 0 && (lines[cursor] ?? '') === '') cursor -= 1

  const names: string[] = []
  while (cursor >= 0) {
    const item = FAILURE_LIST_ITEM.exec(lines[cursor] ?? '')
    if (item === null) break
    names.unshift((item[1] ?? '').trim())
    cursor -= 1
  }
  if (names.length === 0) return { header: -1, names }

  while (cursor >= 0 && (lines[cursor] ?? '') === '') cursor -= 1
  return { header: (lines[cursor] ?? '') === 'failures:' ? cursor : -1, names }
}

function findSectionHeader(lines: readonly string[], searchEnd: number): number {
  for (let index = 0; index < searchEnd; index += 1) {
    if ((lines[index] ?? '') === 'failures:') return index
  }
  return -1
}

/** 测试行区：`running N tests` 之后只允许逐条 `test … ok|FAILED`。 */
function parseTestLines(
  lines: readonly string[],
  end: number,
): { announced: number; tests: TestResult[] } | string {
  const tests: TestResult[] = []
  let announced: number | null = null

  for (let index = 0; index < end; index += 1) {
    const line = lines[index] ?? ''
    if (line === '') continue

    if (announced === null) {
      const running = RUNNING_TESTS.exec(line)
      if (running === null) {
        return `第 ${index + 1} 行不是 "running N tests"，测试有没有跑起来无从判断：${excerpt(line, 120)}`
      }
      announced = Number(running[1])
      continue
    }

    const test = TEST_LINE.exec(line)
    if (test === null) {
      return `第 ${index + 1} 行不是逐条测试行：${excerpt(line, 120)}`
    }
    tests.push({ name: test[1] ?? '', status: test[2] === 'ok' ? 'passed' : 'failed' })
  }

  if (announced === null) return '输出里没有 "running N tests"，测试没跑起来'
  return { announced, tests }
}

/**
 * `failures:` 与失败名单之间的那一段：只允许空行与 `---- <名字> stdout ----` 段。
 *
 * 只有名字**属于失败测试**的那一行才算段标题。名字对不上的 `---- … ----` 是段体内容——
 * 学员的 `println!` 完全可能打出一行看起来像段标题的东西，把它当边界就会把断言失败判成
 * 平台出错。真正混进来的段（不是段体、也不属于任何失败测试）在名单校验里落 `test_error`。
 */
function readPanicSections(
  lines: readonly string[],
  start: number,
  end: number,
  failedNames: readonly string[],
): Map<string, string> | string {
  const sections = new Map<string, string>()
  let current: string | null = null
  let body: string[] = []

  const close = (): string | null => {
    if (current === null) return null
    while (body.length > 0 && body[body.length - 1] === '') body.pop()
    if (sections.has(current)) return `同一名字出现了两个 panic 段：${current}`
    sections.set(current, body.join('\n'))
    current = null
    body = []
    return null
  }

  for (let index = start; index < end; index += 1) {
    const line = lines[index] ?? ''
    const header = PANIC_HEADER.exec(line)
    if (header !== null && failedNames.includes(header[1] ?? '')) {
      const closed = close()
      if (closed !== null) return closed
      current = header[1] ?? ''
      continue
    }
    if (current === null) {
      // 空的 `failures:` 段标题与名字之间的空行在这里被跳过；其它内容说明骨架不对。
      if (line !== '') return `第 ${index + 1} 行既不是 panic 段标题，也不在段体里：${excerpt(line, 120)}`
      continue
    }
    body.push(line)
  }

  const closed = close()
  return closed ?? sections
}

function judge(input: {
  announced: number
  tests: TestResult[]
  sections: Map<string, string>
  listedFailures: readonly string[]
  failedNames: readonly string[]
  summary: Summary
  exitCode: number | null
}): RunOutcome {
  const { announced, tests, sections, listedFailures, failedNames, summary, exitCode } = input

  if (summary.ignored > 0 || summary.measured > 0) {
    return failed(`汇总行里有 ${summary.ignored} 条被忽略、${summary.measured} 条被计量，隐藏测试不该有这两种`)
  }
  if (tests.length !== announced) {
    return failed(`"running ${announced} tests" 与逐条测试行（${tests.length} 条）数目不一致`)
  }

  const passed = tests.filter((test) => test.status === 'passed').length
  const failedCount = tests.filter((test) => test.status === 'failed').length
  if (passed !== summary.passed || failedCount !== summary.failed) {
    return failed(
      `汇总行说 ${summary.passed} 通过 / ${summary.failed} 失败，逐条行却是 ${passed} 通过 / ${failedCount} 失败`,
    )
  }
  if (summary.outcome === 'ok' && failedCount > 0) {
    return failed('汇总行说 ok，却有测试行标着 FAILED')
  }
  if (summary.outcome === 'FAILED' && failedCount === 0) {
    return failed('汇总行说 FAILED，却没有任何测试行标着 FAILED')
  }

  for (const listed of listedFailures) {
    if (!failedNames.includes(listed)) {
      return failed(`失败名单里的 ${listed} 没有对应的失败测试行`)
    }
  }
  for (const name of failedNames) {
    if (!listedFailures.includes(name)) {
      return failed(`失败的 ${name} 不在 libtest 的失败名单里`)
    }
  }
  for (const name of failedNames) {
    if (!sections.has(name)) {
      return failed(`失败的 ${name} 没有 panic 段，输出不完整`)
    }
  }

  if (exitCode !== null) {
    const exitMatches = failedCount > 0 ? exitCode !== 0 : exitCode === 0
    if (!exitMatches) {
      return failed(`逐条判定与退出码对不上：${failedCount} 条失败，退出码是 ${exitCode}`)
    }
  }

  const results = tests.map((test) => {
    if (test.status === 'passed') return test
    return { ...test, panic: sections.get(test.name) ?? '' }
  })

  return { status: failedCount > 0 ? 'test_failed' : 'passed', tests: results, errorReason: null }
}

function failed(reason: string): RunOutcome {
  return { status: 'test_error', tests: [], errorReason: reason }
}
