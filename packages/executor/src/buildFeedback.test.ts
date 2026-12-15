import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { buildFeedback } from './buildFeedback.js'
import type { PhaseCapture } from './capture.js'
import { parseCompileOutput } from './parseCompile.js'
import { parseRunOutput } from './parseLibtest.js'

const readFixture = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/executor/${name}`, import.meta.url)), 'utf8')

const TOOLCHAIN = 'rustc 1.83.0'
const NOT_TRUNCATED = { stdout: false, stderr: false }

const captureFixture = (name: string, exitCode: number | null = null): PhaseCapture => ({
  stdout: readFixture(name),
  exitCode,
  signalCode: null,
})

const compileSucceeded = { outcome: { status: 'ok' as const, diagnostics: [], errorReason: null }, ms: 300 }

describe('合成 Feedback', () => {
  it('编译失败 → compile_error，没有运行阶段的判定', () => {
    const feedback = buildFeedback({
      runId: 'run-1',
      toolchain: TOOLCHAIN,
      compile: {
        outcome: parseCompileOutput(captureFixture('compile-error.cargo-test-no-run.jsonl', 101)),
        ms: 812,
        truncated: NOT_TRUNCATED,
      },
      run: null,
    })

    expect(feedback.status).toBe('compile_error')
    expect(feedback.compileMs).toBe(812)
    expect(feedback.runMs).toBeNull()
    expect(feedback.tests).toEqual([])
    expect(feedback.diagnostics).toHaveLength(1)
    expect(feedback.truncated).toEqual(NOT_TRUNCATED)
  })

  it('编译失败时，调用方就算抓到了运行输出也不采信', () => {
    const feedback = buildFeedback({
      runId: 'run-2',
      toolchain: TOOLCHAIN,
      compile: {
        outcome: parseCompileOutput(captureFixture('compile-error.cargo-test-no-run.jsonl', 101)),
        ms: 812,
        truncated: NOT_TRUNCATED,
      },
      run: {
        outcome: {
          status: 'passed',
          tests: [{ name: 'a', status: 'passed' }],
          errorReason: null,
          capturedOutput: '',
        },
        stdout: '不该出现的输出',
        stderr: '',
        ms: 140,
        truncated: NOT_TRUNCATED,
      },
    })

    expect(feedback.status).toBe('compile_error')
    expect(feedback.runMs).toBeNull()
    expect(feedback.tests).toEqual([])
    expect(feedback.stdout).toBe('')
  })

  it('全绿 → passed，学员的输出来自运行阶段，两段的截断标记合并', () => {
    const feedback = buildFeedback({
      runId: 'run-3',
      toolchain: TOOLCHAIN,
      compile: { ...compileSucceeded, truncated: { stdout: false, stderr: true } },
      run: {
        outcome: parseRunOutput(captureFixture('tests-all-green.cargo-test.txt', 0)),
        stdout: '学员自己 println! 出来的那几行',
        stderr: '',
        ms: 140,
        truncated: { stdout: true, stderr: false },
      },
    })

    expect(feedback.status).toBe('passed')
    expect(feedback.runMs).toBe(140)
    expect(feedback.tests.map((test) => test.status)).toEqual(['passed', 'passed'])
    expect(feedback.stdout).toBe('学员自己 println! 出来的那几行')
    expect(feedback.truncated).toEqual({ stdout: true, stderr: true })
  })

  it('有测试失败 → test_failed，并指得出是哪一条', () => {
    const feedback = buildFeedback({
      runId: 'run-4',
      toolchain: TOOLCHAIN,
      compile: { ...compileSucceeded, truncated: NOT_TRUNCATED },
      run: {
        outcome: parseRunOutput(captureFixture('tests-failed.cargo-test.txt', 101)),
        stdout: '',
        stderr: '',
        ms: 140,
        truncated: NOT_TRUNCATED,
      },
    })

    expect(feedback.status).toBe('test_failed')
    expect(feedback.tests.filter((test) => test.status === 'failed').map((test) => test.name)).toEqual([
      '__hidden_tests::doubles_negative_numbers',
    ])
  })

  it('运行阶段解析不了 → test_error，不是 test_failed', () => {
    const feedback = buildFeedback({
      runId: 'run-5',
      toolchain: TOOLCHAIN,
      compile: { ...compileSucceeded, truncated: NOT_TRUNCATED },
      run: {
        outcome: parseRunOutput(captureFixture('tests-killed.cargo-test.txt')),
        stdout: '',
        stderr: '',
        ms: null,
        truncated: NOT_TRUNCATED,
      },
    })

    expect(feedback.status).toBe('test_error')
    expect(feedback.tests).toEqual([])
  })

  it('编译成功但请求没带测试（没有运行阶段）→ passed，tests 为空、runMs 为 null', () => {
    const feedback = buildFeedback({
      runId: 'run-6',
      toolchain: TOOLCHAIN,
      compile: { ...compileSucceeded, truncated: NOT_TRUNCATED },
      run: null,
    })

    expect(feedback.status).toBe('passed')
    expect(feedback.tests).toEqual([])
    expect(feedback.runMs).toBeNull()
  })

  it('走 test_error 这条解析路径时 truncated 也不丢', () => {
    const feedback = buildFeedback({
      runId: 'run-7',
      toolchain: TOOLCHAIN,
      compile: {
        outcome: parseCompileOutput(captureFixture('compile-truncated.cargo-test-no-run.jsonl')),
        ms: 30_000,
        truncated: { stdout: true, stderr: false },
      },
      run: null,
    })

    expect(feedback.status).toBe('test_error')
    expect(feedback.tests).toEqual([])
    expect(feedback.truncated).toEqual({ stdout: true, stderr: false })
  })

  it('编译阶段被预算掐掉 → timeout，不是 test_error', () => {
    const feedback = buildFeedback({
      runId: 'run-8',
      toolchain: TOOLCHAIN,
      compile: {
        outcome: { status: 'timeout', diagnostics: [], errorReason: null },
        ms: 30_000,
        truncated: NOT_TRUNCATED,
      },
      run: null,
    })

    expect(feedback.status).toBe('timeout')
    expect(feedback.compileMs).toBe(30_000)
    expect(feedback.runMs).toBeNull()
  })

  it('运行阶段被预算掐掉 → timeout', () => {
    const feedback = buildFeedback({
      runId: 'run-9',
      toolchain: TOOLCHAIN,
      compile: { ...compileSucceeded, truncated: NOT_TRUNCATED },
      run: {
        outcome: { status: 'timeout', tests: [], errorReason: null, capturedOutput: '' },
        stdout: '',
        stderr: '',
        ms: 5_000,
        truncated: NOT_TRUNCATED,
      },
    })

    expect(feedback.status).toBe('timeout')
    expect(feedback.runMs).toBe(5_000)
  })
})
