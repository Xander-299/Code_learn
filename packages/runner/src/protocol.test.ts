import { describe, expect, it } from 'vitest'

import {
  DEFAULT_LIMITS,
  type Feedback,
  type RunRequest,
} from '@code-learn/executor'

import {
  encodeCancelLine,
  encodeResultLine,
  encodeRunLine,
  MAX_HIDDEN_TEST_BYTES,
  MAX_RUNNER_LINE_BYTES,
  MAX_SOURCE_BYTES,
  readRunnerReply,
  readRunnerRequest,
} from './protocol.js'

const RUN_ID = 'learner-1:run-1'

function runRequest(overrides: Partial<RunRequest> = {}): RunRequest {
  return {
    type: 'run',
    runId: RUN_ID,
    source: 'fn main() {}\n',
    tests: { module: '__hidden_tests', code: '#[test] fn yes() {}\n' },
    limits: { ...DEFAULT_LIMITS },
    ...overrides,
  }
}

function feedback(overrides: Partial<Feedback> = {}): Feedback {
  return {
    runId: RUN_ID,
    status: 'compile_error',
    toolchain: 'rustc 1.83.0 (test)',
    compileMs: 12,
    runMs: null,
    diagnostics: [
      {
        level: 'error',
        code: 'E0308',
        message: 'mismatched types',
        rendered: 'error[E0308]: mismatched types\n --> src/main.rs:1:1',
        spans: [{ lineStart: 1, columnStart: 1, lineEnd: 1, columnEnd: 2 }],
      },
    ],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    ...overrides,
  }
}

describe('Web 与 runner 的行协议', () => {
  it('run 行带齐源码、Hidden Test 与两段预算', () => {
    const parsed = readRunnerRequest(JSON.stringify(runRequest()).trim())
    expect(parsed).toEqual(runRequest())
  })

  it('取消行只认非空 runId', () => {
    expect(readRunnerRequest(JSON.stringify({ type: 'cancel', runId: RUN_ID }))).toEqual({
      type: 'cancel',
      runId: RUN_ID,
    })
    expect(readRunnerRequest('{"type":"cancel","runId":""}')).toEqual(expect.any(String))
    expect(readRunnerRequest('{"type":"cancel"}')).toEqual(expect.any(String))
  })

  it('坏 JSON、未知 type、字段类型不对都不猜成一次 Run', () => {
    for (const line of [
      'not json',
      '[]',
      'null',
      '{"type":"nope"}',
      '{"type":"run","runId":"x","source":1,"tests":null,"limits":{"compileMs":1,"runMs":1}}',
    ]) {
      expect(typeof readRunnerRequest(line)).toBe('string')
    }
  })

  it('source 超过 64 KiB 或测试载荷超过上限即拒绝', () => {
    const hugeSource = runRequest({ source: 'x'.repeat(MAX_SOURCE_BYTES + 1) })
    expect(readRunnerRequest(JSON.stringify(hugeSource))).toEqual(expect.stringContaining('超过'))

    const hugeTests = runRequest({
      tests: { module: '__hidden_tests', code: 'x'.repeat(MAX_HIDDEN_TEST_BYTES + 1) },
    })
    expect(readRunnerRequest(JSON.stringify(hugeTests))).toEqual(expect.stringContaining('超过'))
  })

  it('limits 不能超过规格的 30 s / 5 s，也不能为非正数', () => {
    for (const limits of [
      { compileMs: DEFAULT_LIMITS.compileMs + 1, runMs: 1 },
      { compileMs: 1, runMs: DEFAULT_LIMITS.runMs + 1 },
      { compileMs: 0, runMs: 1 },
      { compileMs: 1, runMs: -1 },
    ]) {
      expect(readRunnerRequest(JSON.stringify(runRequest({ limits })))).toEqual(
        expect.stringContaining('limits'),
      )
    }
    expect(readRunnerRequest(JSON.stringify(runRequest()))).toEqual(runRequest())
  })

  it('一行上限是防失控消息的 2 MiB 常量，消息里不会出现裸换行', () => {
    expect(MAX_RUNNER_LINE_BYTES).toBe(2 * 1024 * 1024)
    const lines = [
      encodeRunLine(runRequest({ source: 'fn main() {\n}\n' })),
      encodeCancelLine(RUN_ID),
      encodeResultLine(feedback(), true),
    ]
    for (const line of lines) {
      expect(line.endsWith('\n')).toBe(true)
      expect(line.slice(0, -1).includes('\n')).toBe(false)
    }
  })

  it('结果行重新解析成 Feedback 与 coldStart，runId 对不上就拒绝', () => {
    const line = encodeResultLine(feedback(), true)
    expect(readRunnerReply(line, RUN_ID)).toEqual({
      feedback: feedback(),
      coldStart: true,
    })
    expect(readRunnerReply(line, 'learner-2:run-1')).toEqual(expect.stringContaining('runId'))
    expect(readRunnerReply(JSON.stringify({ type: 'result', runId: RUN_ID }), RUN_ID)).toEqual(
      expect.any(String),
    )
  })

  it('runner 的 error 行原样变成失败原因', () => {
    expect(
      readRunnerReply(JSON.stringify({ type: 'error', message: 'source 超过 65536 字节' }), RUN_ID),
    ).toEqual(expect.stringContaining('source 超过 65536 字节'))
    expect(readRunnerReply('{"type":"error"}', RUN_ID)).toEqual(expect.any(String))
  })
})
