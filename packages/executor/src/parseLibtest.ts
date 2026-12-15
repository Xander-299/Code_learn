import type { PhaseCapture } from './capture.js'
import type { TestResult } from './feedback.js'
import { excerpt } from './text.js'

/** 运行阶段（`cargo test --offline -- --test-threads=1 --show-output <模块>`）的判定。 */
export interface RunOutcome {
  /**
   * 解析器自己只会给出 `passed` / `test_failed` / `test_error`；`timeout` 由 worker 在
   * 预算到点时覆盖，表示运行被掐断、libtest 没写完汇总行。
   */
  status: 'passed' | 'test_failed' | 'test_error' | 'timeout'
  tests: TestResult[]
  /** `test_error` 时给人看的原因，只进日志、不进 **Feedback**。其余状态为 null。 */
  errorReason: string | null
  /**
   * `--show-output` 捕获到的学员测试输出（`println!` / `eprintln!`，libtest 合并成一路），
   * 按测试行的顺序拼起来。没有输出时是空串；它不是 libtest 的测试行或 cargo 进度行。
   */
  capturedOutput: string
}

const RUNNING_TESTS = /^running (\d+) tests?$/
const TEST_LINE = /^test (.+) \.\.\. (ok|FAILED)$/
const SECTION_HEADER = /^---- (.+) stdout ----$/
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
 * 把 libtest 的文本输出变成逐条 **Hidden Test** 的判定，并取出测试期间学员程序打印的内容。
 *
 * libtest 没有稳定的机器格式，所以这里读的人读的那几行。工具链被 ADR 0005 钉死，形状因此稳定。
 *
 * **按结构读，不按「遇到某一行就停」读。** `--show-output` 会把捕获的学员输出放在
 * `---- <名字> stdout ----` 段里；通过测试的段在 `successes:` 区，失败测试的段在
 * `failures:` 区。学员的 `println!` 完全可能打出一行 `failures:`、`successes:` 或
 * `---- 随便什么 ----`；所以先把整段的骨架认出来：**汇总行在最后**、**名单紧贴汇总行**、
 * **段标题只在名单之外**，并且**只有名字属于对应测试的那一行才算段标题**——其余的
 * `---- … ----` 是段体内容。
 *
 * 失败段里，真正的 panic 头（`thread '<全名>' panicked at …`）之前是学员输出、之后是
 * panic 文本；两边分开交回，UI 才不会把同一段打印显示两次。
 *
 * **读不出来就是 `test_error`，标本上不猜。**
 */
export function parseRunOutput(capture: PhaseCapture): RunOutcome {
  if (capture.signalCode !== null) {
    return failed(`运行进程被信号 ${capture.signalCode} 杀死，libtest 输出不完整`)
  }

  const rawLines = capture.stdout.split('\n')
  const lines = rawLines.map((line) => line.trimEnd())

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

  const tests = scanTestLines(lines, summaryIndex)
  if (typeof tests === 'string') return failed(tests)

  const failedNames = tests.tests.filter((test) => test.status === 'failed').map((test) => test.name)
  const passedNames = tests.tests.filter((test) => test.status === 'passed').map((test) => test.name)

  // 失败区：先由汇总行往上读失败名单，再找能让名单前所有段都合法解析的 `failures:` 开头。
  // 不能直接找第一个 `failures:`——学员在通过测试里 println! 一行 `failures:` 完全可能。
  let listedFailures: string[] = []
  let failureHeader = -1
  let rawFailureSections = new Map<string, string>()
  if (failedNames.length > 0) {
    const failureList = findNameListBefore(lines, summaryIndex, 'failures:')
    if (failureList.header < 0) {
      return failed('有失败的测试，却没有 failures: 段标题与失败名单')
    }
    listedFailures = failureList.names
    let firstReason: string | null = null
    for (let candidate = tests.nextIndex; candidate < failureList.header; candidate += 1) {
      if (lines[candidate] !== 'failures:') continue
      const parsed = readPanicSections(
        lines,
        rawLines,
        candidate + 1,
        failureList.header,
        failedNames,
      )
      if (typeof parsed === 'string') {
        firstReason ??= parsed
        continue
      }
      if (!failedNames.every((name) => parsed.has(name))) continue
      failureHeader = candidate
      rawFailureSections = parsed
      break
    }
    if (failureHeader < 0) {
      return failed(firstReason ?? '有失败名单，却没有可解析的 failures: 段')
    }
  } else {
    const unexpectedFailure = findNameListBefore(lines, summaryIndex, 'failures:')
    if (unexpectedFailure.header >= 0) {
      return failed('没有失败的测试，却出现了失败名单')
    }
  }

  const outputByTest = new Map<string, string>()

  // `--show-output` 会在测试行后放 `successes:` 区（即使一条通过的测试都没有）；
  // 老输出没有这一节，因此两种形状都接受。成功区只可能在失败区之前。
  const successBoundary = failureHeader >= 0 ? failureHeader : summaryIndex
  if (tests.nextIndex < successBoundary && lines[tests.nextIndex] === 'successes:') {
    const successHeader = tests.nextIndex
    const successList = findNameListBefore(lines, successBoundary, 'successes:')
    if (successList.header <= successHeader) {
      return failed('出现了 successes: 段标题，却没有位于其后的成功名单')
    }
    if (!sameNames(successList.names, passedNames)) {
      return failed(
        `successes 名单与通过的测试对不上：名单 ${successList.names.join(', ') || '空'}，测试行 ${passedNames.join(', ') || '空'}`,
      )
    }

    const successes = readOutputSections(
      lines,
      rawLines,
      successHeader + 1,
      successList.header,
      passedNames,
      '成功测试',
    )
    if (typeof successes === 'string') return failed(successes)
    for (const [name, body] of successes) {
      if (body !== '') outputByTest.set(name, `${body}\n`)
    }
  } else if (
    tests.nextIndex < successBoundary &&
    lines[tests.nextIndex] !== 'failures:'
  ) {
    return failed(
      `第 ${tests.nextIndex + 1} 行既不是测试结果段标题，也不是汇总行：${excerpt(lines[tests.nextIndex] ?? '', 120)}`,
    )
  }

  const sections = new Map<string, string>()
  for (const [name, body] of rawFailureSections) {
    const split = splitCapturedOutput(body, name)
    if (typeof split === 'string') return failed(split)
    if (split.output !== null) outputByTest.set(name, `${split.output}\n`)
    sections.set(name, split.panic)
  }

  const capturedOutput = tests.tests.map((test) => outputByTest.get(test.name) ?? '').join('')

  return judge({
    announced: tests.announced,
    tests: tests.tests,
    sections,
    listedFailures,
    failedNames,
    summary: {
      outcome: summary[1] === 'ok' ? 'ok' : 'FAILED',
      passed: Number(summary[2]),
      failed: Number(summary[3]),
      ignored: Number(summary[4]),
      measured: Number(summary[5]),
    },
    exitCode: capture.exitCode,
    capturedOutput,
  })
}

/**
 * 从被预算掐断的运行输出里取出**已经完成的**逐条测试行（规格「保留已捕获的输出」）。
 *
 * 只认 `running N tests` 之后连续的 `test <名字> ... ok|FAILED` 行，只读完整行；没有换行的
 * 最后一段（正在跑、还没出结果的那条）不读。不要求汇总行——超时时它不会出现，`status` 由
 * worker 落 `timeout`。被掐断时输出区还没写完，所以这里不交学员输出。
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

/** 从某个区间的末尾往上读：空行、名单行（四格缩进），再上面是标题行。 */
function findNameListBefore(
  lines: readonly string[],
  endIndex: number,
  title: string,
): { header: number; names: string[] } {
  let cursor = endIndex - 1
  while (cursor >= 0 && (lines[cursor] ?? '') === '') cursor -= 1

  const names: string[] = []
  while (cursor >= 0) {
    const item = FAILURE_LIST_ITEM.exec(lines[cursor] ?? '')
    if (item === null) break
    names.unshift((item[1] ?? '').trim())
    cursor -= 1
  }

  while (cursor >= 0 && (lines[cursor] ?? '') === '') cursor -= 1
  return {
    header: (lines[cursor] ?? '') === title ? cursor : -1,
    names,
  }
}

function sameNames(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  return left.every((name) => right.includes(name)) && right.every((name) => left.includes(name))
}

/**
 * 测试行区：`running N tests` 之后只允许逐条 `test … ok|FAILED`，直到输出区或汇总行。
 * 返回第一个不属于测试行的位置（`successes:` / `failures:` 段标题或汇总行）。
 */
function scanTestLines(
  lines: readonly string[],
  summaryIndex: number,
): { announced: number; tests: TestResult[]; nextIndex: number } | string {
  const tests: TestResult[] = []
  let announced: number | null = null

  let index = 0
  for (; index < summaryIndex; index += 1) {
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

    if (line === 'successes:' || line === 'failures:') break
    const test = TEST_LINE.exec(line)
    if (test === null) {
      return `第 ${index + 1} 行不是逐条测试行：${excerpt(line, 120)}`
    }
    tests.push({ name: test[1] ?? '', status: test[2] === 'ok' ? 'passed' : 'failed' })
  }

  if (announced === null) return '输出里没有 "running N tests"，测试没跑起来'
  return { announced, tests, nextIndex: index }
}

/**
 * `successes:` 段体：只允许 `---- <通过的测试全名> stdout ----` 段。
 *
 * 和失败区一样，只有名字**属于通过测试**的标题才算段标题；其余行（包括学员输出里长得像
 * 标题或区标题的文本）一律是当前段的内容。没有输出的通过测试不会得到段。
 */
function readOutputSections(
  lines: readonly string[],
  rawLines: readonly string[],
  start: number,
  end: number,
  names: readonly string[],
  label: string,
): Map<string, string> | string {
  const sections = new Map<string, string>()
  let current: string | null = null
  let body: string[] = []

  const close = (): string | null => {
    if (current === null) return null
    while (body.length > 0 && body[body.length - 1] === '') body.pop()
    if (sections.has(current)) return `${label}段 ${current} 出现了两次`
    sections.set(current, body.join('\n'))
    current = null
    body = []
    return null
  }

  for (let index = start; index < end; index += 1) {
    const line = lines[index] ?? ''
    const header = SECTION_HEADER.exec(line)
    if (header !== null && names.includes(header[1] ?? '')) {
      const closed = close()
      if (closed !== null) return closed
      current = header[1] ?? ''
      continue
    }
    if (current === null) {
      if (line !== '') {
        return `第 ${index + 1} 行既不是${label}段标题，也不在段体里：${excerpt(line, 120)}`
      }
      continue
    }
    body.push(rawLines[index] ?? line)
  }

  return close() ?? sections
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
  rawLines: readonly string[],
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
    const header = SECTION_HEADER.exec(line)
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
    body.push(rawLines[index] ?? line)
  }

  const closed = close()
  return closed ?? sections
}

/**
 * 失败段里，`thread '<全名>' panicked at …` 之前是学员被捕获的输出、之后是 panic 文本。
 * 取最后一个真 panic 头：学员输出里模拟一个同名头只会留在输出里，不会吞掉真的断言。
 */
function splitCapturedOutput(
  body: string,
  fullName: string,
): { output: string | null; panic: string } | string {
  const lines = body.split('\n')
  const marker = `thread '${fullName}' panicked at `
  let panicIndex = -1
  for (let index = 0; index < lines.length; index += 1) {
    if ((lines[index] ?? '').startsWith(marker)) panicIndex = index
  }
  if (panicIndex === -1) return `失败测试 ${fullName} 的段里没有找到 panic 头`

  return {
    output: panicIndex === 0 ? null : lines.slice(0, panicIndex).join('\n'),
    panic: lines.slice(panicIndex).join('\n'),
  }
}

function judge(input: {
  announced: number
  tests: TestResult[]
  sections: Map<string, string>
  listedFailures: readonly string[]
  failedNames: readonly string[]
  summary: Summary
  exitCode: number | null
  capturedOutput: string
}): RunOutcome {
  const {
    announced,
    tests,
    sections,
    listedFailures,
    failedNames,
    summary,
    exitCode,
    capturedOutput,
  } = input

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

  return {
    status: failedCount > 0 ? 'test_failed' : 'passed',
    tests: results,
    errorReason: null,
    capturedOutput,
  }
}

function failed(reason: string): RunOutcome {
  return { status: 'test_error', tests: [], errorReason: reason, capturedOutput: '' }
}
