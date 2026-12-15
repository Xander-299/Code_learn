import { StringDecoder } from 'node:string_decoder'

const TEST_LINE = /^test (.+) \.\.\. (ok|FAILED)$/
const SECTION_HEADER = /^---- (.+) stdout ----$/
const LIST_ITEM = /^ {4}(\S.*)$/
const RUNNING_TESTS = /^running \d+ tests?$/
const TEST_SUMMARY_PREFIX =
  /^test result: (ok|FAILED)\. \d+ passed; \d+ failed; \d+ ignored; \d+ measured; \d+ filtered out; finished in /

const PANIC_TRUNCATION_MARKER = '[panic 文本超过上限，已截断]'
export const MAX_HIDDEN_TESTS = 256
export const MAX_HIDDEN_TEST_NAME_BYTES = 128

type Region = 'success' | 'failure'

interface BodyState {
  name: string
  region: Region
}

interface CloseCandidate {
  region: Region
  expected: ReadonlySet<string>
  seen: Set<string>
  lines: string[]
  maxLines: number
  bytes: number
  maxBytes: number
}

/**
 * 运行阶段（`cargo test --show-output`）stdout 的有界收集器。
 *
 * libtest 的测试行、段标题、`successes:` / `failures:` 关闭行与名单、`test result:` 汇总行
 * 是判定依赖的骨架；`---- <名字> stdout ----` 之后到关闭名单之间的内容是学员段体，可以
 * 任意大、也可以打出任何像骨架的行。这里在段体里只把「关闭标题 + 与测试行完全对应的名单」
 * 当作边界（必须同时看到后续终止行才确认）；形似骨架的行一律按段体计量，不消耗骨架预算。
 *
 * 学员段体跨条测试共享 `limitBytes`，失败测试 panic 正文按失败条数分摊同一上限，超限加
 * 截断标记并继续读流；未结束的行也按字节截断缓冲，保证总内存有界。
 */
export class LibtestOutputText {
  private readonly decoder = new StringDecoder('utf8')
  private pending = ''
  private readonly chunks: string[] = []
  private flushed = false

  private readonly knownNames = new Map<string, 'ok' | 'FAILED'>()
  private readonly passedNames = new Set<string>()
  private readonly failedNames = new Set<string>()
  private readonly seenSections = new Set<string>()

  private body: BodyState | null = null
  private candidate: CloseCandidate | null = null
  private pendingClose: { lines: string[]; summaryLine: string; region: Region } | null = null
  private pendingOutsideSummary: string | null = null
  private inPanic = false
  private testRegionClosed = false
  private successClosed = false
  private failureClosed = false
  private successHeadersOutside = 0
  private failureHeaderOutsideSeen = false

  private capturedBudget: number
  private readonly panicTotalBudget: number
  private panicBudget = 0
  private panicMarkerAdded = false
  private structuralBudget: number
  private overflow = false

  constructor(private readonly limitBytes: number) {
    // 单流保留总量不超过 limitBytes：骨架预留 7/8，panic 与学员段体各预留 1/16。
    this.structuralBudget = Math.floor((limitBytes * 7) / 8)
    this.panicTotalBudget = Math.floor(limitBytes / 16)
    this.capturedBudget = limitBytes - this.structuralBudget - this.panicTotalBudget
  }

  push(chunk: Buffer): void {
    if (chunk.length === 0 || this.flushed) return
    this.pending += this.decoder.write(chunk)
    let newline = this.pending.indexOf('\n')
    while (newline >= 0) {
      const line = this.pending.slice(0, newline).replace(/\r$/, '')
      this.pending = this.pending.slice(newline + 1)
      this.processLine(line)
      newline = this.pending.indexOf('\n')
    }

    // 没有换行的超长输出不能把 pending 撑大：按字节切块，当作已到达的行片段处理。
    while (Buffer.byteLength(this.pending, 'utf8') > this.limitBytes) {
      const [prefix, rest] = splitByBytes(this.pending, this.limitBytes)
      this.pending = rest
      this.processLine(prefix)
    }
  }

  get truncated(): boolean {
    return this.overflow
  }

  text(): string {
    if (!this.flushed) {
      this.flushed = true
      this.pending += this.decoder.end()
      if (this.pending !== '') this.processLine(this.pending.replace(/\r$/, ''))
      this.pending = ''
    }
    if (this.pendingClose !== null) {
      for (const buffered of this.pendingClose.lines) this.appendStructural(buffered)
      this.appendStructural(this.pendingClose.summaryLine)
      if (this.pendingClose.region === 'success') this.successClosed = true
      else this.failureClosed = true
      this.pendingClose = null
      this.body = null
      this.inPanic = false
    }
    if (this.pendingOutsideSummary !== null) {
      this.appendStructural(this.pendingOutsideSummary)
      this.pendingOutsideSummary = null
    }
    return this.chunks.join('')
  }

  private processLine(line: string): void {
    if (this.pendingOutsideSummary !== null) {
      if (line.trimEnd() === '') return
      this.pendingOutsideSummary = null
      this.overflow = true
    }

    if (this.pendingClose !== null) {
      if (line.trimEnd() === '') return
      const pending = this.pendingClose
      this.pendingClose = null
      this.overflow = true
      // 汇总行后又出现非空内容：刚才的关闭块是伪造的；只把块内行退回段体，丢掉伪造汇总行
      // （后续真实汇总行才是文本最后一行）。
      for (const buffered of pending.lines) {
        if (this.inPanic) this.appendPanic(buffered)
        else this.appendCaptured(buffered)
      }
    }

    if (this.candidate !== null) {
      const action = this.advanceCandidate(line)
      if (action === 'consumed') return
    // 已清零候选状态（有效关闭或退回段体），当前行按新状态重新处理。
    }

    const trimmed = line.trimEnd()

    if (this.body !== null && TEST_SUMMARY_PREFIX.test(trimmed)) {
      // 段体或 panic 正文里裸写的汇总行不是真汇总（真汇总只能由关闭候选 + EOF 确认）。
      this.overflow = true
      return
    }

    if (this.body === null) {
      this.processOutsideBody(line, trimmed)
      return
    }

    const section = SECTION_HEADER.exec(trimmed)
    if (section !== null && this.knownNames.has(section[1] ?? '')) {
      const nextName = section[1] ?? ''
      const nextStatus = this.knownNames.get(nextName)
      const nextRegion = nextStatus === 'FAILED' ? 'failure' : 'success'
      if (
        this.seenSections.has(nextName) ||
        nextRegion !== this.body.region ||
        (this.body.region === 'failure' && !this.inPanic)
      ) {
        // 段体里伪造的已知测试名段标题：不输出（否则原解析器会把它当新段）也不重置预算。
        this.overflow = true
        return
      }
      this.appendStructural(line)
      this.enterBody(nextName, nextRegion)
      return
    }

    const closingToken = this.body.region === 'success' ? 'successes:' : 'failures:'
    if (trimmed === closingToken) {
      const expected =
        this.body.region === 'success' ? this.passedNames : this.failedNames
      this.candidate = {
        region: this.body.region,
        expected,
        seen: new Set(),
        lines: [line],
        maxLines: expected.size + 64,
        bytes: Buffer.byteLength(line, 'utf8') + 1,
        maxBytes: Math.max(4096, Math.floor(this.limitBytes / 2)),
      }
      return
    }

    if (this.inPanic) {
      this.appendPanic(line)
      return
    }

    if (
      this.body.region === 'failure' &&
      trimmed.startsWith(`thread '${this.body.name}' panicked at `)
    ) {
      this.inPanic = true
      this.panicMarkerAdded = false
      this.panicBudget = Math.floor(
        this.panicTotalBudget / Math.max(1, this.failedNames.size),
      )
      this.appendStructural(line)
      return
    }

    this.appendCaptured(line)
  }

  private processOutsideBody(line: string, trimmed: string): void {
    const section = SECTION_HEADER.exec(trimmed)
    if (section !== null && this.knownNames.has(section[1] ?? '')) {
      const name = section[1] ?? ''
      if (this.seenSections.has(name)) {
        this.overflow = true
        return
      }
      this.testRegionClosed = true
      this.appendStructural(line)
      this.enterBody(name, this.knownNames.get(name) === 'FAILED' ? 'failure' : 'success')
      return
    }

    const test = TEST_LINE.exec(trimmed)
    if (test !== null) {
      if (this.testRegionClosed) {
        this.overflow = true
        return
      }
      const name = test[1] ?? ''
      const status = test[2] === 'ok' ? 'ok' : 'FAILED'
      if (Buffer.byteLength(name, 'utf8') > MAX_HIDDEN_TEST_NAME_BYTES) {
        this.overflow = true
        this.structuralBudget = 0
        return
      }
      if (!this.knownNames.has(name) && this.knownNames.size >= MAX_HIDDEN_TESTS) {
        // 显式条数上限：超出后不再相信截断后的骨架，按平台/题库错误交回。
        this.overflow = true
        this.structuralBudget = 0
        return
      }
      this.knownNames.set(name, status)
      if (status === 'ok') this.passedNames.add(name)
      else this.failedNames.add(name)
      this.appendStructural(line)
      return
    }

    if (trimmed === 'successes:') {
      if (this.successClosed || this.successHeadersOutside >= 2) {
        this.overflow = true
        return
      }
      this.testRegionClosed = true
      this.successHeadersOutside += 1
      this.appendStructural(line)
      return
    }

    if (trimmed === 'failures:') {
      if (this.failureClosed || this.failureHeaderOutsideSeen) {
        this.overflow = true
        return
      }
      this.testRegionClosed = true
      this.failureHeaderOutsideSeen = true
      this.appendStructural(line)
      return
    }

    const listItem = LIST_ITEM.exec(trimmed)
    if (
      listItem !== null &&
      this.knownNames.has((listItem[1] ?? '').trim()) &&
      !this.successClosed &&
      !this.failureClosed
    ) {
      this.appendStructural(line)
      return
    }

    if (line === '') {
      this.appendStructural(line)
      return
    }

    if (RUNNING_TESTS.test(trimmed) && !this.testRegionClosed && this.knownNames.size === 0) {
      this.appendStructural(line)
      return
    }

    if (TEST_SUMMARY_PREFIX.test(trimmed)) {
      this.pendingOutsideSummary = line
      return
    }

    // 合法 --show-output 骨架在段体外不会出现别的文本；伪造关闭块后面的学员输出落在这里，
    // 丢弃并置截断，不能消耗骨架预算或插进名单和汇总行之间。
    this.overflow = true
  }

  private enterBody(name: string, region: Region): void {
    this.seenSections.add(name)
    this.body = { name, region }
    this.inPanic = false
    this.candidate = null
  }

  /**
   * 候选关闭标题之后只能跟空行与不重复的期望名单项，最后必须紧接终止骨架行且名单完全相等。
   * 不满足就把候选行全退为段体（预算计量）；满足才把关闭标题与名单作为骨架输出。
   */
  private advanceCandidate(line: string): 'consumed' | 'reprocess' {
    const candidate = this.candidate
    if (candidate === null) return 'reprocess'
    const trimmed = line.trimEnd()

    if (trimmed === '') {
      if (line !== '') {
        // 非空纯空白行不是 libtest 的段间空行：立即退回段体，免得候选按空格量暂存。
        this.flushCandidateAsBody()
        return 'reprocess'
      }
      const bytes = Buffer.byteLength(line, 'utf8') + 1
      if (
        candidate.lines.length >= candidate.maxLines ||
        candidate.bytes + bytes > candidate.maxBytes
      ) {
        this.flushCandidateAsBody()
        return 'reprocess'
      }
      candidate.lines.push(line)
      candidate.bytes += bytes
      return 'consumed'
    }

    const item = LIST_ITEM.exec(trimmed)
    const name = item === null ? '' : (item[1] ?? '').trim()
    if (item !== null && candidate.expected.has(name) && !candidate.seen.has(name)) {
      const bytes = Buffer.byteLength(line, 'utf8') + 1
      if (
        candidate.lines.length >= candidate.maxLines ||
        candidate.bytes + bytes > candidate.maxBytes
      ) {
        this.flushCandidateAsBody()
        return 'reprocess'
      }
      candidate.seen.add(name)
      candidate.lines.push(line)
      candidate.bytes += bytes
      return 'consumed'
    }

    if (candidate.seen.size === candidate.expected.size && this.isTerminator(trimmed, candidate.region)) {
      if (TEST_SUMMARY_PREFIX.test(trimmed)) {
        // 汇总行是流里最后一个非空行；先悬置，等下一行（或 EOF）证明它不是伪造在段体里的。
        this.pendingClose = {
          lines: candidate.lines,
          summaryLine: line,
          region: candidate.region,
        }
        this.candidate = null
        return 'consumed'
      }
      for (const buffered of candidate.lines) this.appendStructural(buffered)
      if (candidate.region === 'success') this.successClosed = true
      else this.failureClosed = true
      this.candidate = null
      this.body = null
      this.inPanic = false
      return 'reprocess'
    }

    this.flushCandidateAsBody()
    return 'reprocess'
  }

  private flushCandidateAsBody(): void {
    const candidate = this.candidate
    if (candidate === null) return
    this.candidate = null
    for (const line of candidate.lines) {
      if (this.inPanic) this.appendPanic(line)
      else this.appendCaptured(line)
    }
  }

  private isTerminator(trimmed: string, region: Region): boolean {
    if (TEST_SUMMARY_PREFIX.test(trimmed)) return true
    return region === 'success' && this.failedNames.size > 0 && trimmed === 'failures:'
  }

  private appendStructural(line: string): void {
    this.appendBounded(`${line}\n`, 'structural')
  }

  private appendCaptured(line: string): void {
    this.appendBounded(`${line}\n`, 'captured')
  }

  private appendBounded(text: string, kind: 'structural' | 'captured'): void {
    const bytes = Buffer.byteLength(text, 'utf8')
    const remaining = kind === 'structural' ? this.structuralBudget : this.capturedBudget
    if (bytes <= remaining) {
      this.chunks.push(text)
      if (kind === 'structural') this.structuralBudget -= bytes
      else this.capturedBudget -= bytes
      return
    }

    this.overflow = true
    const room = Math.max(0, remaining - 1)
    if (room > 0) {
      const prefix = Buffer.from(text, 'utf8').subarray(0, room).toString('utf8')
      this.chunks.push(prefix, '\n')
      const spent = Buffer.byteLength(prefix, 'utf8') + 1
      if (kind === 'structural') this.structuralBudget = Math.max(0, remaining - spent)
      else this.capturedBudget = Math.max(0, remaining - spent)
    }
    if (kind === 'structural') this.structuralBudget = 0
    else this.capturedBudget = 0
  }

  private appendPanic(line: string): void {
    const text = `${line}\n`
    const bytes = Buffer.byteLength(text, 'utf8')
    if (bytes <= this.panicBudget) {
      this.chunks.push(text)
      this.panicBudget -= bytes
      return
    }

    this.overflow = true
    const markerText = `${PANIC_TRUNCATION_MARKER}\n`
    const markerBytes = Buffer.byteLength(markerText, 'utf8')
    const needMarker = !this.panicMarkerAdded
    const remaining = this.panicBudget
    const contentAllowance = Math.max(0, remaining - (needMarker ? markerBytes : 0))
    let spent = 0
    if (contentAllowance > 1) {
      const prefix = Buffer.from(text, 'utf8')
        .subarray(0, contentAllowance - 1)
        .toString('utf8')
      const prefixBytes = Buffer.byteLength(prefix, 'utf8')
      this.chunks.push(prefix, '\n')
      spent = prefixBytes + 1
    }
    if (needMarker && remaining - spent >= markerBytes) {
      this.chunks.push(markerText)
      spent += markerBytes
      this.panicMarkerAdded = true
    }
    this.panicBudget = Math.max(0, remaining - spent)
  }
}

function splitByBytes(text: string, maxBytes: number): [string, string] {
  const bytes = Buffer.from(text, 'utf8')
  if (bytes.length <= maxBytes) return [text, '']
  let end = maxBytes
  while (end > 0 && ((bytes[end] ?? 0) & 0b1100_0000) === 0b1000_0000) end -= 1
  return [bytes.subarray(0, end).toString('utf8'), bytes.subarray(end).toString('utf8')]
}
