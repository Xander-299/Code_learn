import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import type { PhaseCapture } from './capture.js'
import { parseCompileOutput, readCompileDiagnosticsPrefix } from './parseCompile.js'

const readFixture = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/executor/${name}`, import.meta.url)), 'utf8')

const capture = (stdout: string, exitCode: number | null = null, signalCode: string | null = null): PhaseCapture => ({
  stdout,
  exitCode,
  signalCode,
})

const diagnosticEvent = (level: string, code: string | null = 'E0308'): string =>
  JSON.stringify({
    reason: 'compiler-message',
    message: {
      level,
      message: `${level} 的措辞`,
      rendered: `${level}[${code ?? '—'}]: ${level} 的措辞`,
      code: code === null ? null : { code },
      spans: [{ line_start: 3, column_start: 9, line_end: 3, column_end: 10 }],
    },
  })

const buildFinished = (success: boolean): string => JSON.stringify({ reason: 'build-finished', success })

describe('编译阶段的解析（cargo --message-format=json）', () => {
  it('真录的编译失败样例 → compile_error，诊断带级别、错误码、行列与编译器原文', () => {
    const outcome = parseCompileOutput(capture(readFixture('compile-error.cargo-test-no-run.jsonl'), 101))

    expect(outcome.status).toBe('compile_error')
    expect(outcome.errorReason).toBeNull()
    expect(outcome.diagnostics).toHaveLength(1)

    const diagnostic = outcome.diagnostics[0]
    expect(diagnostic?.level).toBe('error')
    expect(diagnostic?.code).toBe('E0308')
    expect(diagnostic?.message).toBe('mismatched types')
    expect(diagnostic?.rendered).toContain('error[E0308]: mismatched types')
    expect(diagnostic?.rendered).toContain(' --> src/main.rs:6:5')
    // 两个 span：主 span 指第 6 行第 5 列（"forty-two"），次 span 指第 5 行的返回类型。
    expect(diagnostic?.spans).toEqual([
      { lineStart: 6, columnStart: 5, lineEnd: 6, columnEnd: 16 },
      { lineStart: 5, columnStart: 16, lineEnd: 5, columnEnd: 19 },
    ])
  })

  it('真录的编译成功样例 → ok：成功这一半的形状也来自真输出，不是合成事件', () => {
    const stdout = readFixture('tests-all-green.cargo-test-no-run.jsonl')
    // 先确认样例里真有 cargo 在成功编译时会发的两种事件，否则这条测试就退化成「空流也算成功」。
    expect(stdout).toContain('"reason":"compiler-artifact"')
    expect(stdout).toContain('"reason":"build-finished"')

    const outcome = parseCompileOutput(capture(stdout, 0))

    expect(outcome.status).toBe('ok')
    expect(outcome.diagnostics).toEqual([])
    expect(outcome.errorReason).toBeNull()
  })

  it('产物里的 failure-note 不算 Diagnostic：它说的是这条错误本身，不是学员写的哪一行', () => {
    const outcome = parseCompileOutput(capture(readFixture('compile-error.cargo-test-no-run.jsonl'), 101))

    expect(outcome.diagnostics.map((diagnostic) => diagnostic.level)).toEqual(['error'])
  })

  it('输出被截断（半截 JSON）→ test_error，不猜成 compile_error', () => {
    const outcome = parseCompileOutput(capture(readFixture('compile-truncated.cargo-test-no-run.jsonl')))

    expect(outcome.status).toBe('test_error')
    expect(outcome.diagnostics).toEqual([])
    expect(outcome.errorReason).toContain('不是 JSON 对象')
  })

  it('进程被信号杀死 → test_error', () => {
    const outcome = parseCompileOutput(capture('', null, 'SIGKILL'))

    expect(outcome.status).toBe('test_error')
    expect(outcome.diagnostics).toEqual([])
    expect(outcome.errorReason).toContain('SIGKILL')
  })

  it('没有 build-finished → test_error：编译成功与否无从判断', () => {
    const outcome = parseCompileOutput(capture(JSON.stringify({ reason: 'compiler-artifact' }), 0))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('build-finished')
  })

  it('编译成功 → ok，警告照样留着', () => {
    const stdout = [diagnosticEvent('warning', 'unused_variables'), buildFinished(true), ''].join('\n')

    const outcome = parseCompileOutput(capture(stdout, 0))

    expect(outcome.status).toBe('ok')
    expect(outcome.diagnostics[0]?.level).toBe('warning')
  })

  it('cargo 说成功、退出码却非 0 → test_error（两边矛盾时不猜）', () => {
    const outcome = parseCompileOutput(capture(buildFinished(true), 1))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('退出码')
  })

  it('cargo 说成功、诊断里却有 error → test_error', () => {
    const stdout = [diagnosticEvent('error'), buildFinished(true)].join('\n')

    const outcome = parseCompileOutput(capture(stdout, 0))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('error 级别')
  })

  it('没有错误码、也没有行列的诊断照样保留：链接失败说的就是这段程序', () => {
    const stdout = [
      JSON.stringify({
        reason: 'compiler-message',
        message: {
          level: 'error',
          message: 'linking with `cc` failed',
          rendered: 'error: linking with `cc` failed: exit status: 1',
          code: null,
          spans: [],
        },
      }),
      buildFinished(false),
    ].join('\n')

    const outcome = parseCompileOutput(capture(stdout, 101))

    expect(outcome.status).toBe('compile_error')
    expect(outcome.diagnostics).toHaveLength(1)
    expect(outcome.diagnostics[0]?.code).toBeNull()
    expect(outcome.diagnostics[0]?.spans).toEqual([])
    expect(outcome.diagnostics[0]?.rendered).toContain('linking with `cc` failed')
  })

  it('未收录的诊断级别 → test_error：工具链换了，解析器要红而不是猜', () => {
    const stdout = [diagnosticEvent('catastrophe', 'E0999'), buildFinished(false)].join('\n')

    const outcome = parseCompileOutput(capture(stdout, 101))

    expect(outcome.status).toBe('test_error')
    expect(outcome.errorReason).toContain('catastrophe')
  })
})

describe('被预算掐断的编译输出：保留已经完整到达的 Diagnostic', () => {
  it('完整行里的诊断取出来；被掐断的半行不猜', () => {
    const stdout = [diagnosticEvent('warning'), '{"reason":"compiler-message","message":{"level":"warn'].join(
      '\n',
    )

    const diagnostics = readCompileDiagnosticsPrefix(stdout)

    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]?.level).toBe('warning')
  })

  it('没有 build-finished 也能取前缀；遇到读不出来的行就停', () => {
    const stdout = [diagnosticEvent('warning'), 'not json', diagnosticEvent('error')].join('\n')

    expect(readCompileDiagnosticsPrefix(stdout)).toHaveLength(1)
  })

  it('最后一行没有换行时当作半行丢掉（即使它看起来完整）', () => {
    const stdout = `${diagnosticEvent('warning')}\n${diagnosticEvent('error')}`

    expect(readCompileDiagnosticsPrefix(stdout)).toHaveLength(1)
  })
})
