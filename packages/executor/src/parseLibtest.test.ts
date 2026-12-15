import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import type { PhaseCapture } from './capture.js'
import { parseRunOutput, readCompletedTestLines } from './parseLibtest.js'

const readFixture = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/executor/${name}`, import.meta.url)), 'utf8')

const capture = (stdout: string, exitCode: number | null = null, signalCode: string | null = null): PhaseCapture => ({
  stdout,
  exitCode,
  signalCode,
})

describe('运行阶段的解析（libtest 文本）', () => {
  it('真录的全绿样例 → passed，逐条测试带名字与通过状态', () => {
    const outcome = parseRunOutput(capture(readFixture('tests-all-green.cargo-test.txt'), 0))

    expect(outcome.status).toBe('passed')
    expect(outcome.errorReason).toBeNull()
    expect(outcome.tests).toEqual([
      { name: '__hidden_tests::doubles_negative_numbers', status: 'passed' },
      { name: '__hidden_tests::doubles_small_numbers', status: 'passed' },
    ])
  })

  it('真录的失败样例 → test_failed，指得出是哪一条，并带 panic 文本', () => {
    const outcome = parseRunOutput(capture(readFixture('tests-failed.cargo-test.txt'), 101))

    expect(outcome.status).toBe('test_failed')
    expect(outcome.tests).toHaveLength(2)

    const failedTest = outcome.tests.find((test) => test.status === 'failed')
    expect(failedTest?.name).toBe('__hidden_tests::doubles_negative_numbers')
    expect(failedTest?.panic).toContain('panicked at src/main.rs:29:9')
    expect(failedTest?.panic).toContain('assertion `left == right` failed')
    expect(failedTest?.panic).toContain('left: 6')

    // panic 文本只挂在失败的那一条上，通过的那条不该被染上。
    const passedTest = outcome.tests.find((test) => test.status === 'passed')
    expect(passedTest?.panic).toBeUndefined()
  })

  it('学员的输出里出现一行 failures: 时，仍然认得清段体边界（不算平台出错）', () => {
    const stdout = [
      'running 2 tests',
      'test a ... FAILED',
      'test b ... ok',
      '',
      'failures:',
      '',
      '---- a stdout ----',
      '',
      'failures:',
      '    这行是学员自己 println! 出来的，缩进四格',
      "thread 'a' panicked at src/main.rs:9:5:",
      'assertion failed',
      '',
      'failures:',
      '    a',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      '',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 101))

    expect(outcome.status).toBe('test_failed')
    expect(outcome.capturedOutput).toContain('这行是学员自己 println! 出来的')
    expect(outcome.capturedOutput).toContain('failures:')
    const failedTest = outcome.tests.find((test) => test.status === 'failed')
    expect(failedTest?.panic).not.toContain('这行是学员自己 println! 出来的')
    expect(failedTest?.panic).toContain('assertion failed')
  })

  it('测试进程被杀死（缺汇总行）→ test_error，且不交出半份判定', () => {
    const outcome = parseRunOutput(capture(readFixture('tests-killed.cargo-test.txt')))

    expect(outcome.status).toBe('test_error')
    expect(outcome.tests).toEqual([])
    expect(outcome.errorReason).toContain('test result:')
  })

  it('半行输出（格式损坏）→ test_error，不猜成一条通过的测试', () => {
    const outcome = parseRunOutput(capture(readFixture('tests-corrupt.cargo-test.txt'), 0))

    expect(outcome.status).toBe('test_error')
    expect(outcome.tests).toEqual([])
    expect(outcome.errorReason).toContain('doubles_small_numbers ...')
  })

  it('进程被信号杀死 → test_error', () => {
    const outcome = parseRunOutput(capture('', null, 'SIGKILL'))

    expect(outcome.status).toBe('test_error')
    expect(outcome.tests).toEqual([])
    expect(outcome.errorReason).toContain('SIGKILL')
  })

  it('失败名单里出现没有对应测试行的名字 → test_error，不静默丢掉', () => {
    const stdout = [
      'running 2 tests',
      'test a ... ok',
      'test b ... FAILED',
      '',
      'failures:',
      '',
      '---- b stdout ----',
      "thread 'b' panicked at src/main.rs:9:5:",
      'boom',
      '',
      'failures:',
      '    b',
      '    ghost',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      '',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 101))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('ghost')
  })

  it('学员的输出里有像段标题的行（名字不属于失败测试）→ 当段体内容，仍是 test_failed', () => {
    const stdout = [
      'running 2 tests',
      'test a ... ok',
      'test b ... FAILED',
      '',
      'failures:',
      '',
      '---- b stdout ----',
      'boom',
      '',
      '---- a stdout ----',
      '这一行长得像段标题，其实是我 println! 出来的',
      "thread 'b' panicked at src/main.rs:9:5:",
      'assertion failed',
      '',
      'failures:',
      '    b',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      '',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 101))

    expect(outcome.status).toBe('test_failed')
    expect(outcome.capturedOutput).toContain('---- a stdout ----')
    expect(outcome.capturedOutput).toContain('这一行长得像段标题')
    const failedTest = outcome.tests.find((test) => test.status === 'failed')
    expect(failedTest?.panic).not.toContain('这一行长得像段标题')
    expect(failedTest?.panic).toContain('assertion failed')
  })

  it('--show-output：从 successes 段取出学员 println!，静默通过的测试没有段', () => {
    const stdout = [
      'running 2 tests',
      'test __hidden_tests::noisy ... ok',
      'test __hidden_tests::quiet ... ok',
      '',
      'successes:',
      '',
      '---- __hidden_tests::noisy stdout ----',
      'inside noisy',
      'failures:',
      'successes:',
      'second line',
      '',
      '',
      'successes:',
      '    __hidden_tests::noisy',
      '    __hidden_tests::quiet',
      '',
      'test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      '',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 0))

    expect(outcome.status).toBe('passed')
    expect(outcome.errorReason).toBeNull()
    expect(outcome.capturedOutput).toBe('inside noisy\nfailures:\nsuccesses:\nsecond line\n')
    expect(outcome.tests).toEqual([
      { name: '__hidden_tests::noisy', status: 'passed' },
      { name: '__hidden_tests::quiet', status: 'passed' },
    ])
  })

  it('--show-output + 失败：输出与 panic 分开，成功/失败测试的输出都按测试行顺序汇合', () => {
    const stdout = [
      'running 2 tests',
      'test __hidden_tests::bad_one ... FAILED',
      'test __hidden_tests::ok_one ... ok',
      '',
      'successes:',
      '',
      '---- __hidden_tests::ok_one stdout ----',
      'from-ok',
      '',
      '',
      'successes:',
      '    __hidden_tests::ok_one',
      '',
      'failures:',
      '',
      '---- __hidden_tests::bad_one stdout ----',
      'before-fail',
      'err-before-fail',
      "thread '__hidden_tests::bad_one' panicked at src/main.rs:6:83:",
      'assertion `left == right` failed',
      '  left: 1',
      ' right: 2',
      'note: run with `RUST_BACKTRACE=1` environment variable to display a backtrace',
      '',
      '',
      'failures:',
      '    __hidden_tests::bad_one',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      '',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 101))

    expect(outcome.status).toBe('test_failed')
    expect(outcome.capturedOutput).toBe('before-fail\nerr-before-fail\nfrom-ok\n')
    const bad = outcome.tests.find((test) => test.name === '__hidden_tests::bad_one')
    expect(bad?.panic).toContain('assertion `left == right` failed')
    expect(bad?.panic).toContain('left: 1')
    expect(bad?.panic).not.toContain('before-fail')
    const ok = outcome.tests.find((test) => test.name === '__hidden_tests::ok_one')
    expect(ok?.panic).toBeUndefined()
  })

  it('--show-output 且全失败时接受空的 successes 区，仍然取出各失败测试打印', () => {
    const stdout = [
      'running 2 tests',
      'test __hidden_tests::bad_one ... FAILED',
      'test __hidden_tests::bad_two ... FAILED',
      '',
      'successes:',
      '',
      'successes:',
      '',
      'failures:',
      '',
      '---- __hidden_tests::bad_one stdout ----',
      'before-fail',
      "thread '__hidden_tests::bad_one' panicked at src/main.rs:3:53:",
      'assertion `left == right` failed',
      '  left: 1',
      ' right: 2',
      '',
      '---- __hidden_tests::bad_two stdout ----',
      "thread '__hidden_tests::bad_two' panicked at src/main.rs:4:28:",
      'assertion `left == right` failed',
      '  left: 2',
      ' right: 3',
      '',
      '',
      'failures:',
      '    __hidden_tests::bad_one',
      '    __hidden_tests::bad_two',
      '',
      'test result: FAILED. 0 passed; 2 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      '',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 101))

    expect(outcome.status).toBe('test_failed')
    expect(outcome.capturedOutput).toBe('before-fail\n')
    expect(outcome.tests.every((test) => test.status === 'failed')).toBe(true)
  })

  it('逐条行数与 "running N tests" 对不上 → test_error', () => {
    const stdout = [
      'running 3 tests',
      'test a ... ok',
      'test b ... ok',
      'test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 0))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('数目不一致')
  })

  it('汇总行说 ok、逐条行却有 FAILED → test_error，绝不混成 test_failed', () => {
    const stdout = [
      'running 2 tests',
      'test a ... ok',
      'test b ... FAILED',
      '',
      'failures:',
      '',
      '---- b stdout ----',
      "thread 'b' panicked at src/main.rs:9:5:",
      'boom',
      '',
      'failures:',
      '    b',
      '',
      'test result: ok. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s',
      '',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 0))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('汇总行说 ok')
  })

  it('退出码与逐条判定不符 → test_error', () => {
    const outcome = parseRunOutput(capture(readFixture('tests-all-green.cargo-test.txt'), 101))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('退出码')
  })

  it('汇总行里有被忽略的测试 → test_error：隐藏测试不该带 #[ignore]', () => {
    const stdout = [
      'running 1 tests',
      'test a ... ok',
      'test result: ok. 1 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 0))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('被忽略')
  })

  it('逐条行里有未收录的判定词（ignored）→ test_error', () => {
    const stdout = [
      'running 1 tests',
      'test a ... ignored',
      'test result: ok. 0 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 0.00s',
    ].join('\n')

    const outcome = parseRunOutput(capture(stdout, 0))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('不是逐条测试行')
  })
})

describe('被预算掐断的运行输出：保留已经完成的逐条测试', () => {
  it('只读 running N tests 之后连续的 test 行；正在跑的半行不要', () => {
    const stdout = [
      '',
      'running 2 tests',
      'test __hidden_tests::a_passes ... ok',
      'test __hidden_tests::b_hangs ... ',
    ].join('\n')

    expect(readCompletedTestLines(stdout)).toEqual([
      { name: '__hidden_tests::a_passes', status: 'passed' },
    ])
  })

  it('完成的 ok / FAILED 行都取出来；名字保持 libtest 全名', () => {
    const stdout = [
      'running 2 tests',
      'test __hidden_tests::a_passes ... ok',
      'test __hidden_tests::b_fails ... FAILED',
      '',
      'failures:',
    ].join('\n')

    expect(readCompletedTestLines(stdout)).toEqual([
      { name: '__hidden_tests::a_passes', status: 'passed' },
      { name: '__hidden_tests::b_fails', status: 'failed' },
    ])
  })
})
