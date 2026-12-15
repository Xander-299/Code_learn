import { describe, expect, it } from 'vitest'

import {
  DEFAULT_LIMITS,
  LineSplitter,
  encodeLine,
  linesOf,
  readReady,
  readRequest,
  readResult,
  readWorkerMessage,
} from './protocol.js'

// 下面这份是真跑出来的形状（容器里 `cargo test --no-run` 对一段语法错误的源码），
// 只把体积压到最小，字段一个不多一个不少——协议缝对着的也是这些字段。
const RESULT_LINE = JSON.stringify({
  type: 'result',
  runId: 'run-1',
  status: 'compile_error',
  toolchain: 'rustc 1.83.0 (90b35a623 2024-11-26)',
  compileMs: 358,
  runMs: null,
  diagnostics: [
    {
      level: 'error',
      code: null,
      message: 'expected expression, found `;`',
      rendered: 'error: expected expression, found `;`\n --> src/main.rs:2:20\n',
      spans: [{ lineStart: 2, columnStart: 20, lineEnd: 2, columnEnd: 21 }],
    },
  ],
  stdout: '',
  stderr: '',
  tests: [],
  truncated: { stdout: false, stderr: false },
})

describe('行协议的解码', () => {
  it('一行 result 还成一份 Feedback：字段一一对上，没有多出来的 type', () => {
    const feedback = readResult(RESULT_LINE, 'run-1')
    if (typeof feedback === 'string') throw new Error(`本该读得出来：${feedback}`)

    expect(feedback).toEqual({
      runId: 'run-1',
      status: 'compile_error',
      toolchain: 'rustc 1.83.0 (90b35a623 2024-11-26)',
      compileMs: 358,
      runMs: null,
      diagnostics: [
        {
          level: 'error',
          code: null,
          message: 'expected expression, found `;`',
          rendered: 'error: expected expression, found `;`\n --> src/main.rs:2:20\n',
          spans: [{ lineStart: 2, columnStart: 20, lineEnd: 2, columnEnd: 21 }],
        },
      ],
      stdout: '',
      stderr: '',
      tests: [],
      truncated: { stdout: false, stderr: false },
    })
    expect('type' in feedback).toBe(false)
  })

  it('runId 对不上就不认：不能把别人的结果当成自己的', () => {
    const feedback = readResult(RESULT_LINE, 'run-2')
    expect(feedback).toBe('响应行的 runId 是 run-1，问的是 run-2')
  })

  it('半行（被切断的 JSON）落成「读不出来」，不猜一个判定', () => {
    const feedback = readResult(RESULT_LINE.slice(0, 40), 'run-1')
    expect(typeof feedback).toBe('string')
    expect(feedback).toMatch(/不是 JSON 对象/)
  })

  it('未收录的 status 不认', () => {
    const parsed = JSON.parse(RESULT_LINE) as Record<string, unknown>
    const line = JSON.stringify({ ...parsed, status: 'quota' })
    expect(readResult(line, 'run-1')).toBe('响应行的 status 是未收录的 quota')
  })

  it('未收录的诊断 level 不认', () => {
    const parsed = JSON.parse(RESULT_LINE) as { diagnostics: { level: unknown }[] }
    const first = parsed.diagnostics[0]
    if (first === undefined) throw new Error('夹具里没有诊断')
    first.level = 'banana'
    expect(readResult(JSON.stringify(parsed), 'run-1')).toBe('响应行的诊断 level 是未收录的 banana')
  })

  it('诊断里的 span 缺行列数字不认', () => {
    const parsed = JSON.parse(RESULT_LINE) as { diagnostics: { spans: unknown }[] }
    const first = parsed.diagnostics[0]
    if (first === undefined) throw new Error('夹具里没有诊断')
    first.spans = [{ lineStart: 2 }]
    expect(readResult(JSON.stringify(parsed), 'run-1')).toBe('响应行的诊断里有 span 缺行列数字')
  })

  it('ready 行读得出工具链版本；缺版本不认', () => {
    expect(readReady('{"type":"ready","toolchain":"rustc 1.83.0"}')).toEqual({
      type: 'ready',
      toolchain: 'rustc 1.83.0',
    })
    expect(readReady('{"type":"ready"}')).toBe('ready 行没有工具链版本字符串')
    expect(readReady('{"type":"result"}')).toMatch(/第一行不是 ready/)
  })
})

describe('行协议的编码', () => {
  it('默认墙钟预算就是规格的 30 s / 5 s', () => {
    expect(DEFAULT_LIMITS).toEqual({ compileMs: 30_000, runMs: 5_000 })
  })

  it('源码里带换行时，一条消息仍然只占一行，读回来一字不差', () => {
    const source = 'fn main() {\n    println!("hi");\n}\n'
    const line = encodeLine({
      type: 'run',
      runId: 'run-1',
      source,
      tests: null,
      limits: DEFAULT_LIMITS,
    })

    expect(line.endsWith('\n')).toBe(true)
    expect(line.split('\n')).toHaveLength(2)
    expect(readRequest(line)).toEqual({
      type: 'run',
      runId: 'run-1',
      source,
      tests: null,
      limits: DEFAULT_LIMITS,
    })
  })

  it('tests 为 null 是合法输入；带测试时 module 与 code 都要有', () => {
    const withTests = readRequest(
      '{"type":"run","runId":"a","source":"","tests":{"module":"__hidden_tests","code":"#[test] fn a() {}"},"limits":{"compileMs":30000,"runMs":5000}}',
    )
    expect(withTests).toEqual({
      type: 'run',
      runId: 'a',
      source: '',
      tests: { module: '__hidden_tests', code: '#[test] fn a() {}' },
      limits: { compileMs: 30_000, runMs: 5_000 },
    })

    const half = readRequest(
      '{"type":"run","runId":"a","source":"","tests":{"module":"__hidden_tests"},"limits":{"compileMs":30000,"runMs":5000}}',
    )
    expect(half).toBe('请求行的 tests 缺少 module 或 code 字符串')
  })

  it('worker 消息（第一条 stdin）能编成一行再读回来；不是 worker 的、缺字段的不认', () => {
    const message = {
      type: 'worker' as const,
      files: [{ name: 'worker.js', body: 'AAAA' }],
    }
    const line = encodeLine(message)
    expect(line.endsWith('\n')).toBe(true)
    expect(readWorkerMessage(line)).toEqual(message)
    expect(readWorkerMessage('{"type":"run"}')).toMatch(/type 不是 worker/)
    expect(readWorkerMessage('{"type":"worker","files":[{"name":"","body":"AAAA"}]}')).toBe(
      'worker 消息的文件缺 name 字符串',
    )
    expect(readWorkerMessage('{"type":"worker"}')).toBe('worker 消息的 files 不是数组')
  })

  it('缺 runId、缺 limits、type 不对，都落成「读不出来」', () => {
    expect(readRequest('{"type":"run","source":"","tests":null,"limits":{"compileMs":1,"runMs":1}}')).toBe(
      '请求行缺少 runId 字符串',
    )
    expect(readRequest('{"type":"run","runId":"a","source":"","tests":null}')).toBe('请求行缺少 limits 对象')
    expect(readRequest('{"type":"result"}')).toMatch(/type 不是 run/)
    expect(readRequest('not json')).toMatch(/不是 JSON 对象/)
  })
})

describe('按行切流', () => {
  it('跨块被切开的半行留在缓冲区里，不会变成两条假消息', () => {
    const splitter = new LineSplitter()
    expect(splitter.push('{"a":')).toEqual([])
    expect(splitter.push('1}\n{"b"')).toEqual(['{"a":1}'])
    expect(splitter.push(':2}\n')).toEqual(['{"b":2}'])
    expect(splitter.flush()).toEqual([])
  })

  it('流结束时没有换行的最后一行也要交出来；行尾的 \\r 去掉', () => {
    const splitter = new LineSplitter()
    expect(splitter.push('one\r\ntwo')).toEqual(['one'])
    expect(splitter.flush()).toEqual(['two'])
  })

  it('linesOf 把一条异步流切得和同步切分一模一样', async () => {
    const chunks = ['{"type":"ready",', '"toolchain":"rustc 1.83.0"}\n{"type":"result"', '}\n']
    const stream = (async function* () {
      for (const chunk of chunks) yield chunk
    })()
    const lines: string[] = []
    for await (const line of linesOf(stream)) lines.push(line)
    expect(lines).toEqual(['{"type":"ready","toolchain":"rustc 1.83.0"}', '{"type":"result"}'])
  })
})
