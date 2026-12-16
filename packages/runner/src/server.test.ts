import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_LIMITS,
  type Feedback,
  type SandboxRunRequest,
  type WorkerPoolRunInfo,
} from '@code-learn/executor'

import { RunnerPool } from './client.js'
import { startRunnerServer } from './server.js'
import type { RunnerPoolPort } from './types.js'

const RUN_ID = 'learner-1:run-1'

function feedback(runId = RUN_ID, overrides: Partial<Feedback> = {}): Feedback {
  return {
    runId,
    status: 'passed',
    toolchain: 'rustc 1.83.0 (test)',
    compileMs: 10,
    runMs: null,
    diagnostics: [],
    stdout: '',
    stderr: '',
    tests: [],
    truncated: { stdout: false, stderr: false },
    ...overrides,
  }
}

class FakePool implements RunnerPoolPort {
  readonly requests: SandboxRunRequest[] = []
  readonly cancelled: string[] = []
  closed = false
  handler: (request: SandboxRunRequest) => Promise<WorkerPoolRunInfo> = async (request) => ({
    feedback: feedback(request.runId ?? RUN_ID),
    coldStart: true,
  })
  onCancel: ((runId: string) => void) | undefined

  async runWithInfo(request: SandboxRunRequest): Promise<WorkerPoolRunInfo> {
    this.requests.push(request)
    return this.handler(request)
  }

  cancelRun(runId: string): void {
    this.cancelled.push(runId)
    this.onCancel?.(runId)
  }

  async close(): Promise<void> {
    this.closed = true
  }
}

const temporary: string[] = []
const live: Array<{ close(): Promise<void> }> = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'code-learn-runner-'))
  temporary.push(dir)
  return dir
}

function socketPath(): string {
  return join(tempDir(), 'runner.sock')
}

afterEach(async () => {
  for (const item of live.splice(0)) await item.close()
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true })
})

async function start(pool: RunnerPoolPort, path = socketPath()) {
  const server = await startRunnerServer({ socketPath: path, pool })
  live.push(server)
  return server
}

function sendRaw(path: string, line: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const socket = connect(path)
    let data = ''
    socket.setEncoding('utf8')
    socket.on('connect', () => socket.write(line))
    socket.on('data', (chunk: string) => {
      data += chunk
    })
    socket.on('error', reject)
    socket.on('close', () => resolve(data.trim()))
  })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('runner 的 unix socket 服务', () => {
  it('只监听一个 unix socket；文件权限 0660 可让 Web 组连接', async () => {
    const path = socketPath()
    const server = await start(new FakePool(), path)
    expect(server.address).toBe(path)
    expect(server.address).not.toContain('://')
    const stat = statSync(path)
    expect(stat.isSocket()).toBe(true)
    expect(stat.mode & 0o777).toBe(0o660)
  })

  it('Web 的 RunnerPool 发一次 run，收到原样的 Feedback 与 coldStart', async () => {
    const pool = new FakePool()
    pool.handler = async (request) => ({
      feedback: feedback(request.runId ?? RUN_ID, { status: 'compile_error', stdout: '学员输出' }),
      coldStart: false,
    })
    const path = socketPath()
    await start(pool, path)
    const client = new RunnerPool({ socketPath: path })
    live.push(client)

    const result = await client.runWithInfo({
      runId: RUN_ID,
      source: 'fn main() { println!("hi"); }',
      tests: { module: '__hidden_tests', code: '#[test] fn t() {}' },
    })

    expect(pool.requests).toHaveLength(1)
    expect(pool.requests[0]).toMatchObject({
      runId: RUN_ID,
      source: 'fn main() { println!("hi"); }',
      tests: { module: '__hidden_tests', code: '#[test] fn t() {}' },
      limits: DEFAULT_LIMITS,
    })
    expect(result).toEqual({
      feedback: feedback(RUN_ID, { status: 'compile_error', stdout: '学员输出' }),
      coldStart: false,
    })
  })

  it('超规格 limits 经 RunnerPool 原样送到 runner 并落 test_error，不静默夹回默认值', async () => {
    const pool = new FakePool()
    const path = socketPath()
    await start(pool, path)
    const logs: string[] = []
    const client = new RunnerPool({
      socketPath: path,
      log: (line) => logs.push(line),
    })
    live.push(client)

    const result = await client.runWithInfo({
      runId: RUN_ID,
      source: 'fn main() {}',
      tests: null,
      limits: { compileMs: DEFAULT_LIMITS.compileMs + 1, runMs: DEFAULT_LIMITS.runMs },
    })

    expect(pool.requests).toHaveLength(0)
    expect(result.feedback.status).toBe('test_error')
    expect(result.coldStart).toBe(false)
    expect(logs.join('\n')).toContain('limits 超出规格上限')
  })

  it('多个 Learner 的连接可以同时在途，不互相堵在一条连接后面', async () => {
    const pool = new FakePool()
    const first = deferred<WorkerPoolRunInfo>()
    const second = deferred<WorkerPoolRunInfo>()
    pool.handler = (request) => (request.runId?.startsWith('a:') ? first.promise : second.promise)
    const path = socketPath()
    await start(pool, path)
    const client = new RunnerPool({ socketPath: path })
    live.push(client)

    const one = client.runWithInfo({ runId: 'a:1', source: 'fn main() {}', tests: null })
    const two = client.runWithInfo({ runId: 'b:1', source: 'fn main() {}', tests: null })
    await vi.waitFor(() => expect(pool.requests).toHaveLength(2))
    first.resolve({ feedback: feedback('a:1'), coldStart: true })
    second.resolve({ feedback: feedback('b:1'), coldStart: false })

    await expect(one).resolves.toMatchObject({ coldStart: true })
    await expect(two).resolves.toMatchObject({ coldStart: false })
  })

  it('取消活动 Run 会落到池的 cancelRun，长请求随后仍能收到回复', async () => {
    const pool = new FakePool()
    const pending = deferred<WorkerPoolRunInfo>()
    pool.handler = () => pending.promise
    pool.onCancel = (runId) => {
      pending.resolve({
        feedback: feedback(runId, { status: 'timeout' }),
        coldStart: false,
      })
    }
    const path = socketPath()
    await start(pool, path)
    const client = new RunnerPool({ socketPath: path })
    live.push(client)

    const result = client.runWithInfo({ runId: RUN_ID, source: 'fn main() { loop {} }', tests: null })
    await vi.waitFor(() => expect(pool.requests).toHaveLength(1))
    client.cancelRun(RUN_ID)
    await vi.waitFor(() => expect(pool.cancelled).toEqual([RUN_ID]))
    await expect(result).resolves.toMatchObject({
      feedback: { status: 'timeout' },
      coldStart: false,
    })
  })

  it('取消先于 run 到达时不启动 worker；退回报 test_error 占位，Web 已记 timeout', async () => {
    const pool = new FakePool()
    const path = socketPath()
    await start(pool, path)
    const ack = await sendRaw(path, `${JSON.stringify({ type: 'cancel', runId: RUN_ID })}\n`)
    expect(JSON.parse(ack)).toEqual({ type: 'cancelled', runId: RUN_ID })

    const client = new RunnerPool({ socketPath: path })
    live.push(client)
    const result = await client.runWithInfo({ runId: RUN_ID, source: 'fn main() {}', tests: null })
    expect(pool.requests).toHaveLength(0)
    expect(result.feedback.status).toBe('test_error')
    expect(result.coldStart).toBe(false)
  })

  it('待处理的取消记录有上限；满额时拒绝新取消但不影响 active Run 与后续 Run', async () => {
    const pool = new FakePool()
    const path = socketPath()
    const server = await startRunnerServer({ socketPath: path, pool, maxPendingCancels: 2 })
    live.push(server)
    for (const runId of ['a:1', 'a:2']) {
      const reply = JSON.parse(
        await sendRaw(path, `${JSON.stringify({ type: 'cancel', runId })}\n`),
      )
      expect(reply).toEqual({ type: 'cancelled', runId })
    }
    const third = JSON.parse(
      await sendRaw(path, `${JSON.stringify({ type: 'cancel', runId: 'a:3' })}\n`),
    )
    expect(third.type).toBe('error')
    expect(third.message).toContain('上限')

    const client = new RunnerPool({ socketPath: path })
    live.push(client)
    const result = await client.runWithInfo({
      runId: 'a:4',
      source: 'fn main() {}',
      tests: null,
    })
    expect(result.feedback.status).toBe('passed')
    expect(pool.requests).toHaveLength(1)
  })

  it('坏消息只拒绝这一条，服务仍能接下一条正常 Run', async () => {
    const pool = new FakePool()
    const path = socketPath()
    await start(pool, path)
    const reply = await sendRaw(path, 'not json\n')
    expect(JSON.parse(reply)).toMatchObject({ type: 'error' })

    const client = new RunnerPool({ socketPath: path })
    live.push(client)
    const result = await client.runWithInfo({ runId: RUN_ID, source: 'fn main() {}', tests: null })
    expect(result.feedback.status).toBe('passed')
    expect(pool.requests).toHaveLength(1)
  })

  it('池抛异常时回执行器契约的 test_error，而不是让 Web 收到半条消息', async () => {
    const pool = new FakePool()
    pool.handler = async () => {
      throw new Error('docker 不在')
    }
    const path = socketPath()
    const logs: string[] = []
    const server = await startRunnerServer({
      socketPath: path,
      pool,
      log: (line) => logs.push(line),
    })
    live.push(server)
    const client = new RunnerPool({ socketPath: path })
    live.push(client)

    const result = await client.runWithInfo({ runId: RUN_ID, source: 'fn main() {}', tests: null })
    expect(result.feedback.status).toBe('test_error')
    expect(result.feedback.runId).toBe(RUN_ID)
    expect(result.coldStart).toBe(false)
    expect(logs.join('\n')).toContain('docker 不在')
  })

  it('runner 不在时 Web 得到 test_error Feedback，不抛出到 HTTP 层外面', async () => {
    const logs: string[] = []
    const client = new RunnerPool({
      socketPath: join(tempDir(), 'missing.sock'),
      responseTimeoutMs: 100,
      log: (line) => logs.push(line),
    })
    live.push(client)
    const result = await client.runWithInfo({ runId: RUN_ID, source: 'fn main() {}', tests: null })
    expect(result.feedback.status).toBe('test_error')
    expect(result.coldStart).toBe(false)
    expect(logs.join('\n')).toContain('失败')
  })

  it('关闭后移除 socket 并关池；同名普通文件不会被当作旧 socket 删掉', async () => {
    const dir = tempDir()
    const path = join(dir, 'runner.sock')
    const pool = new FakePool()
    const server = await startRunnerServer({ socketPath: path, pool })
    await server.close()
    expect(pool.closed).toBe(true)
    await server.close()
    expect(() => statSync(path)).toThrow()

    const occupied = join(dir, 'occupied.sock')
    writeFileSync(occupied, 'do not delete')
    await expect(startRunnerServer({ socketPath: occupied, pool: new FakePool() })).rejects.toThrow(
      /非 socket/,
    )
    expect(statSync(occupied).isFile()).toBe(true)
  })

  it('相对路径直接拒绝，绝不把 unix socket 解析成 TCP 端口', async () => {
    await expect(
      startRunnerServer({ socketPath: 'runner.sock', pool: new FakePool() }),
    ).rejects.toThrow(/绝对路径/)
  })

  it('崩溃进程留下的 stale socket 可以被新 runner 清理后重新监听', async () => {
    const path = socketPath()
    const orphan = spawn(
      process.execPath,
      [
        '-e',
        'const net=require("node:net");const s=net.createServer();s.listen(process.argv[1],()=>process.stdout.write("ready\\n"));setInterval(()=>{},1000)',
        path,
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    )
    await new Promise<void>((resolve, reject) => {
      orphan.once('error', reject)
      orphan.once('exit', () => reject(new Error('orphan 提前退出')))
      orphan.stdout.setEncoding('utf8')
      orphan.stdout.on('data', (chunk: string) => {
        if (chunk.includes('ready')) resolve()
      })
    })
    orphan.kill('SIGKILL')
    await new Promise<void>((resolve) => orphan.once('exit', () => resolve()))
    expect(statSync(path).isSocket()).toBe(true)

    const pool = new FakePool()
    const restarted = await startRunnerServer({ socketPath: path, pool })
    live.push(restarted)
    const client = new RunnerPool({ socketPath: path })
    live.push(client)
    const result = await client.runWithInfo({ runId: RUN_ID, source: 'fn main() {}', tests: null })
    expect(result.feedback.runId).toBe(RUN_ID)
    expect(pool.requests).toHaveLength(1)
  })
})
