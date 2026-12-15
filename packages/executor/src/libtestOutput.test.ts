import { describe, expect, it } from 'vitest'

import {
  LibtestOutputText,
  MAX_HIDDEN_TEST_NAME_BYTES,
  MAX_HIDDEN_TESTS,
} from './libtestOutput.js'
import { parseRunOutput } from './parseLibtest.js'

function collect(lines: string[], limitBytes: number) {
  const collector = new LibtestOutputText(limitBytes)
  // 按不规整的块推进，覆盖跨 chunk 的行缓冲与 UTF-8 解码。
  const bytes = Buffer.from(`${lines.join('\n')}\n`, 'utf8')
  for (let offset = 0; offset < bytes.length; offset += 4093) {
    collector.push(bytes.subarray(offset, offset + 4093))
  }
  return { text: collector.text(), truncated: collector.truncated }
}

function failingOutput(outputs: string[]): string[] {
  const lines = ['running 2 tests']
  outputs.forEach((_, index) => lines.push(`test __hidden_tests::t${index} ... FAILED`))
  lines.push('', 'successes:', '', 'successes:', '', 'failures:', '')
  outputs.forEach((output, index) => {
    lines.push(
      `---- __hidden_tests::t${index} stdout ----`,
      ...output.split('\n'),
      `thread '__hidden_tests::t${index}' panicked at src/main.rs:3:5:`,
      'assertion `left == right` failed',
      '  left: 1',
      ' right: 2',
      '',
    )
  })
  lines.push('failures:', '    __hidden_tests::t0', '    __hidden_tests::t1', '')
  lines.push(
    'test result: FAILED. 0 passed; 2 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
  )
  return lines
}

describe('运行阶段 stdout 的 libtest 骨架保真收集', () => {
  it('两条失败测试各打印 300 KiB：保留两条 panic 与判定骨架，学员段体合计不超过上限', () => {
    const big = 'x'.repeat(300 * 1024)
    const { text, truncated } = collect(failingOutput([big, big]), 64 * 1024)

    expect(truncated).toBe(true)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests).toHaveLength(2)
    expect(outcome.tests.every((test) => test.status === 'failed')).toBe(true)
    expect(outcome.tests.map((test) => test.panic)).toEqual([
      expect.stringContaining('assertion `left == right` failed'),
      expect.stringContaining('assertion `left == right` failed'),
    ])
    expect(Buffer.byteLength(outcome.capturedOutput, 'utf8')).toBeLessThanOrEqual(64 * 1024)
  })

  it('通过测试的段体超限也不会把后续失败段的 panic 挤出骨架', () => {
    const big = 'y'.repeat(300 * 1024)
    const lines = [
      'running 2 tests',
      'test __hidden_tests::pass_big ... ok',
      'test __hidden_tests::fail_small ... FAILED',
      '',
      'successes:',
      '',
      '---- __hidden_tests::pass_big stdout ----',
      big,
      '',
      'successes:',
      '    __hidden_tests::pass_big',
      '',
      'failures:',
      '',
      '---- __hidden_tests::fail_small stdout ----',
      "thread '__hidden_tests::fail_small' panicked at src/main.rs:7:5:",
      'assertion `left == right` failed',
      '  left: 3',
      ' right: 2',
      '',
      'failures:',
      '    __hidden_tests::fail_small',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text, truncated } = collect(lines, 32 * 1024)

    expect(truncated).toBe(true)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    const failed = outcome.tests.find((test) => test.name === '__hidden_tests::fail_small')
    expect(failed?.panic).toContain('left: 3')
    expect(Buffer.byteLength(outcome.capturedOutput, 'utf8')).toBeLessThanOrEqual(32 * 1024)
  })

  it('段体里打印形似骨架的 failures:/successes: 行仍按段体计量，不消耗骨架也不误判', () => {
    const looksLikeSkeleton = Array.from({ length: 30_000 }, () => 'failures:')
    const lines = [
      'running 2 tests',
      'test __hidden_tests::pass_noisy ... ok',
      'test __hidden_tests::fail_after_noisy ... FAILED',
      '',
      'successes:',
      '',
      '---- __hidden_tests::pass_noisy stdout ----',
      ...looksLikeSkeleton,
      '',
      'successes:',
      '    __hidden_tests::pass_noisy',
      '',
      'failures:',
      '',
      '---- __hidden_tests::fail_after_noisy stdout ----',
      ...looksLikeSkeleton,
      "thread '__hidden_tests::fail_after_noisy' panicked at src/main.rs:9:5:",
      'assertion `left == right` failed',
      '  left: 3',
      ' right: 2',
      '',
      'failures:',
      '    __hidden_tests::fail_after_noisy',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text, truncated } = collect(lines, 32 * 1024)

    expect(truncated).toBe(true)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests).toHaveLength(2)
    expect(
      outcome.tests.find((test) => test.name === '__hidden_tests::pass_noisy')?.status,
    ).toBe('passed')
    const failed = outcome.tests.find(
      (test) => test.name === '__hidden_tests::fail_after_noisy',
    )
    expect(failed?.panic).toContain('assertion `left == right` failed')
    expect(Buffer.byteLength(outcome.capturedOutput, 'utf8')).toBeLessThanOrEqual(32 * 1024)
  })

  it('两条失败测试的大 panic 各自保留头、断言行与截断标记，关闭名单与判定仍在', () => {
    const hugePanic = `left: ${'z'.repeat(300 * 1024)}`
    const lines = [
      'running 2 tests',
      'test __hidden_tests::big_panic_one ... FAILED',
      'test __hidden_tests::big_panic_two ... FAILED',
      '',
      'successes:',
      '',
      'successes:',
      '',
      'failures:',
      '',
      '---- __hidden_tests::big_panic_one stdout ----',
      "thread '__hidden_tests::big_panic_one' panicked at src/main.rs:3:5:",
      'assertion `left == right` failed',
      hugePanic,
      ' right: 2',
      '',
      '---- __hidden_tests::big_panic_two stdout ----',
      "thread '__hidden_tests::big_panic_two' panicked at src/main.rs:7:5:",
      'assertion `left == right` failed',
      hugePanic,
      ' right: 3',
      '',
      'failures:',
      '    __hidden_tests::big_panic_one',
      '    __hidden_tests::big_panic_two',
      '',
      'test result: FAILED. 0 passed; 2 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text, truncated } = collect(lines, 64 * 1024)

    expect(truncated).toBe(true)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests).toHaveLength(2)
    expect(outcome.tests.every((test) => (test.panic ?? '').includes('assertion'))).toBe(true)
    expect(outcome.tests.every((test) => (test.panic ?? '').includes('已截断'))).toBe(true)
  })

  it('没有换行的超长流也按字节切块，缓冲与保留内容有界', () => {
    const collector = new LibtestOutputText(16 * 1024)
    const chunk = Buffer.from('x'.repeat(64 * 1024), 'utf8')
    for (let index = 0; index < 80; index += 1) collector.push(chunk)

    const text = collector.text()
    expect(collector.truncated).toBe(true)
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(16 * 1024)
  })

  it('段体里伪造当前测试名的段标题与重复 panic 头不会重置预算，仍按判定且有界', () => {
    const lines = [
      'running 1 tests',
      'test __hidden_tests::t0 ... FAILED',
      '',
      'successes:',
      '',
      'successes:',
      '',
      'failures:',
      '',
      '---- __hidden_tests::t0 stdout ----',
    ]
    for (let index = 0; index < 100; index += 1) {
      lines.push(
        '---- __hidden_tests::t0 stdout ----',
        "thread '__hidden_tests::t0' panicked at src/main.rs:3:5:",
        'x'.repeat(4096),
      )
    }
    lines.push(
      '',
      'failures:',
      '    __hidden_tests::t0',
      '',
      'test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    )

    const { text, truncated } = collect(lines, 32 * 1024)

    expect(truncated).toBe(true)
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThan(96 * 1024)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests[0]?.panic).toContain('已截断')
  })

  it('段体里伪造完整 successes 关闭块后的 300 KiB 文本不会吃掉骨架预算', () => {
    const lines = [
      'running 2 tests',
      'test __hidden_tests::pass_fake ... ok',
      'test __hidden_tests::fail_small ... FAILED',
      '',
      'successes:',
      '',
      '---- __hidden_tests::pass_fake stdout ----',
      'successes:',
      '',
      '    __hidden_tests::pass_fake',
      '',
      'failures:',
      'test __hidden_tests::fake ... ok',
      'running 9 tests',
      'test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      ...Array.from({ length: 30_000 }, () => 'x'),
      '',
      'successes:',
      '    __hidden_tests::pass_fake',
      '',
      'failures:',
      '',
      '---- __hidden_tests::fail_small stdout ----',
      "thread '__hidden_tests::fail_small' panicked at src/main.rs:9:5:",
      'assertion `left == right` failed',
      '  left: 3',
      ' right: 2',
      '',
      'failures:',
      '    __hidden_tests::fail_small',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text, truncated } = collect(lines, 64 * 1024)

    expect(truncated).toBe(true)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests).toHaveLength(2)
    expect(
      outcome.tests.find((test) => test.name === '__hidden_tests::fail_small')?.panic,
    ).toContain('left: 3')
  })

  it('段体里伪造完整 failures 关闭块 + summary 后仍有真实 panic 与真实汇总', () => {
    const lines = [
      'running 1 tests',
      'test __hidden_tests::t0 ... FAILED',
      '',
      'successes:',
      '',
      'successes:',
      '',
      'failures:',
      '',
      '---- __hidden_tests::t0 stdout ----',
      'failures:',
      '',
      '    __hidden_tests::t0',
      '',
      'test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      ...Array.from({ length: 30_000 }, () => 'x'),
      "thread '__hidden_tests::t0' panicked at src/main.rs:3:5:",
      'assertion `left == right` failed',
      '  left: 1',
      ' right: 2',
      '',
      'failures:',
      '    __hidden_tests::t0',
      '',
      'test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text, truncated } = collect(lines, 64 * 1024)

    expect(truncated).toBe(true)
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(64 * 1024)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests[0]?.panic).toContain('left: 1')
  })

  it('段体里伪造完整 successes 关闭块 + summary 后仍按真实汇总判 passed', () => {
    const lines = [
      'running 1 tests',
      'test __hidden_tests::t0 ... ok',
      '',
      'successes:',
      '',
      '---- __hidden_tests::t0 stdout ----',
      'successes:',
      '',
      '    __hidden_tests::t0',
      '',
      'test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      ...Array.from({ length: 30_000 }, () => 'x'),
      '',
      'successes:',
      '    __hidden_tests::t0',
      '',
      'test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text, truncated } = collect(lines, 64 * 1024)

    expect(truncated).toBe(true)
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(64 * 1024)
    const outcome = parseRunOutput({ stdout: text, exitCode: 0, signalCode: null })
    expect(outcome.status).toBe('passed')
    expect(outcome.tests).toEqual([{ name: '__hidden_tests::t0', status: 'passed' }])
  })

  it('大量失败测试的总保留量不超过上限，显式条数上限内的长测试名仍按测试行判定', () => {
    const names = Array.from(
      { length: MAX_HIDDEN_TESTS },
      (_, index) => `t${String(index).padStart(3, '0')}_${'n'.repeat(96)}`,
    )
    const lines = [`running ${names.length} tests`]
    for (const name of names) {
      lines.push(`test __hidden_tests::${name} ... FAILED`)
    }
    lines.push('', 'successes:', '', 'successes:', '', 'failures:', '')
    for (const name of names) {
      lines.push(
        `---- __hidden_tests::${name} stdout ----`,
        `thread '__hidden_tests::${name}' panicked at src/main.rs:3:5:`,
        'assertion failed',
        '',
      )
    }
    lines.push('failures:')
    for (const name of names) lines.push(`    __hidden_tests::${name}`)
    lines.push(
      '',
      `test result: FAILED. 0 passed; ${names.length} failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s`,
    )

    const { text, truncated } = collect(lines, 256 * 1024)
    expect(MAX_HIDDEN_TESTS).toBe(256)
    expect(MAX_HIDDEN_TEST_NAME_BYTES).toBe(128)
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(256 * 1024)
    expect(typeof truncated).toBe('boolean')
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests).toHaveLength(MAX_HIDDEN_TESTS)
  })

  it('关闭候选遇到超长空白行时按字节上限退回段体，不把候选数组撑大', () => {
    const lines = [
      'running 1 tests',
      'test __hidden_tests::t0 ... FAILED',
      '',
      'successes:',
      '',
      'successes:',
      '',
      'failures:',
      '',
      '---- __hidden_tests::t0 stdout ----',
      'failures:',
      ...Array.from({ length: 64 }, () => ' '.repeat(64 * 1024)),
      "thread '__hidden_tests::t0' panicked at src/main.rs:3:5:",
      'assertion `left == right` failed',
      '  left: 1',
      ' right: 2',
      '',
      'failures:',
      '    __hidden_tests::t0',
      '',
      'test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text } = collect(lines, 64 * 1024)
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(64 * 1024)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
  })

  it('段体外纯空白行不当作骨架空行保留，按未知行丢弃并置截断', () => {
    const lines = [
      'running 1 tests',
      'test __hidden_tests::t0 ... ok',
      '',
      'successes:',
      ' '.repeat(64 * 1024),
      '',
      '---- __hidden_tests::t0 stdout ----',
      'hello',
      '',
      'successes:',
      '    __hidden_tests::t0',
      '',
      'test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text, truncated } = collect(lines, 64 * 1024)

    expect(truncated).toBe(true)
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThan(64 * 1024)
    const outcome = parseRunOutput({ stdout: text, exitCode: 0, signalCode: null })
    expect(outcome.status).toBe('passed')
  })

  it('段体与 panic 正文里裸写 test result 汇总行按伪行丢弃，仍按真实测试判定', () => {
    const fakeSummary =
      'test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s'
    const lines = [
      'running 2 tests',
      'test __hidden_tests::pass_summary ... ok',
      'test __hidden_tests::fail_summary ... FAILED',
      '',
      'successes:',
      '',
      '---- __hidden_tests::pass_summary stdout ----',
      fakeSummary,
      'hello',
      '',
      'successes:',
      '    __hidden_tests::pass_summary',
      '',
      'failures:',
      '',
      '---- __hidden_tests::fail_summary stdout ----',
      fakeSummary,
      "thread '__hidden_tests::fail_summary' panicked at src/main.rs:5:5:",
      'assertion `left == right` failed',
      '  left: 1',
      ' right: 2',
      '',
      'failures:',
      '    __hidden_tests::fail_summary',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ]

    const { text, truncated } = collect(lines, 64 * 1024)

    expect(truncated).toBe(true)
    const outcome = parseRunOutput({ stdout: text, exitCode: 101, signalCode: null })
    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests).toHaveLength(2)
    expect(outcome.capturedOutput).toContain('hello')
    expect(outcome.capturedOutput).not.toContain('test result:')
    const failed = outcome.tests.find((test) => test.name === '__hidden_tests::fail_summary')
    expect(failed?.panic).toContain('left: 1')
  })
})
