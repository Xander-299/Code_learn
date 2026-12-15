import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import { DEFAULT_IMAGE, WorkerPool } from '@code-learn/executor'
import type { HiddenTests } from '@code-learn/executor'

import { buildApp } from '../app.js'
import type { Feedback } from './contract.js'
import { createRealExecutor, type RunRecord, type WorkerPoolLike } from './realExecutor.js'

/**
 * 04 的真执行器接缝：**HTTP 请求 → 真 worker 池 → 真容器 → rustc → 学员 Feedback**。
 *
 * 需要 Linux 上的 Docker 与工具链镜像（与执行器协议缝同一前提），GitHub 托管的 runner 上
 * 跳过并打印原因。它证明 03 的假执行器换成 02f 的真执行器之后，响应仍然穿过 03 的契约。
 */

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'packages', 'executor')
const IMAGE = process.env['EXECUTOR_IMAGE'] ?? DEFAULT_IMAGE
const TEST_TIMEOUT = 60_000

const COMPILES = 'fn main() {\n    println!("hello from the sandbox");\n}\n'

// 第 2 行的 `1 +;` 是故意的：诊断必须指到学员写的那一行上。
const SYNTAX_ERROR = 'fn main() {\n    let total = 1 +;\n    println!("{total}");\n}\n'

const HIDDEN_MODULE = '__hidden_tests'

/**
 * 协议缝在 06 才接 Hidden Test。这个接缝为了让死循环、fork 炸弹与巨量输出走到运行阶段，
 * 用一个测试专用的池包装：源码里带标记时才附上一段 Hidden Test。生产路径不带这个包装。
 */
const HOSTILE_TESTS: Record<string, string> = {
  loop: `#[test]
fn spins_forever() {
    loop {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}`,
  fork: `#[test]
fn fork_bomb() {
    loop {
        let _ = std::process::Command::new("sh").arg("-c").arg("sleep 30").spawn();
    }
}`,
  flood: `#[test]
fn floods_stdout() {
    use std::io::Write;
    use std::os::fd::FromRawFd;
    let mut out = unsafe { std::fs::File::from_raw_fd(1) };
    let line = "X".repeat(1024);
    loop {
        out.write_all(line.as_bytes()).unwrap();
    }
}`,
}

function hiddenTestsFor(source: string): HiddenTests | null {
  const marker = /\/\/ 04-hostile: (\w+)/.exec(source)?.[1]
  if (marker === undefined) return null
  const code = HOSTILE_TESTS[marker]
  if (code === undefined) throw new Error(`未知的 04 恶意输入标记：${marker}`)
  return { module: HIDDEN_MODULE, code }
}

function poolWithHostileTests(): WorkerPoolLike {
  const pool = new WorkerPool({ image: IMAGE, idleRecycleMs: 30_000 })
  return {
    async runWithInfo(request) {
      const tests = hiddenTestsFor(request.source)
      if (tests === null) return pool.runWithInfo(request)
      return pool.runWithInfo({
        ...request,
        tests,
        limits: { compileMs: 30_000, runMs: 1_500 },
      })
    },
    close: () => pool.close(),
  }
}

function probeSandbox(): string | null {
  try {
    execFileSync('docker', ['version', '--format', '{{.Server.Version}}'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch (error) {
    return `没有可用的 docker daemon（${error instanceof Error ? error.message : String(error)}）`
  }

  try {
    execFileSync('docker', ['image', 'inspect', IMAGE], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return `镜像 ${IMAGE} 不存在：GitHub 托管的 runner 不构建这个 1.3 GB 的镜像（构建命令见 docs/setup/smoke-rust.sh）`
  }

  return null
}

const skipReason = probeSandbox()
if (skipReason !== null) console.warn(`[真执行器接缝] 跳过：${skipReason}`)
const seam = skipReason === null ? describe : describe.skip

seam('真执行器接缝：HTTP → 真 worker → 真编译器', () => {
  beforeAll(() => {
    // 容器里跑的是编好的 dist/（包括 worker.js），不是 TypeScript 源码。
    execFileSync(join(PACKAGE_DIR, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.build.json'], {
      cwd: PACKAGE_DIR,
      stdio: 'inherit',
    })
  }, 120_000)

  let app: ReturnType<typeof buildApp> | null = null

  afterEach(async () => {
    if (app !== null) {
      await app.close()
      app = null
    }
  })

  it(
    '语法错误经 /api/run 返回真实 rustc 的 compile_error：诊断原文、行号与 API 的 runId',
    async () => {
      const records: RunRecord[] = []
      app = buildApp({
        runExecutor: createRealExecutor({
          poolOptions: { image: IMAGE, idleRecycleMs: 30_000 },
          recordRun: (record) => records.push(record),
        }),
      })

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'basics-01', code: SYNTAX_ERROR, learnerId: '04-compile-error' },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.runId).toMatch(/^[0-9a-f-]{36}$/)
      expect(body.status).toBe('compile_error')
      expect(body.tests).toEqual([])
      expect(body.toolchain).toMatch(/^rustc 1\.83\.0/)
      expect(body.durationMs).toBeGreaterThan(0)

      const first = body.diagnostics[0]
      if (first === undefined) throw new Error('编译错误却没有任何诊断')
      expect(first.rendered).toContain('src/main.rs:2:20')
      expect(first.spans.some((span) => span.lineStart === 2 && span.columnStart === 20)).toBe(true)

      expect(records).toHaveLength(1)
      expect(records[0]?.status).toBe('compile_error')
      expect(records[0]?.worker).toBe('cold')
    },
    TEST_TIMEOUT,
  )

  it(
    '能编译的代码返回 passed；同一学员标识的第二次 Run 走热路径，两次都记录耗时与冷/热',
    async () => {
      const records: RunRecord[] = []
      app = buildApp({
        runExecutor: createRealExecutor({
          poolOptions: { image: IMAGE, idleRecycleMs: 30_000 },
          recordRun: (record) => records.push(record),
        }),
      })
      const payload = { exerciseId: 'basics-01', code: COMPILES, learnerId: '04-reuse-learner' }

      const first = await app.inject({ method: 'POST', url: '/api/run', payload })
      const second = await app.inject({ method: 'POST', url: '/api/run', payload })

      expect((first.json() as Feedback).status).toBe('passed')
      expect((second.json() as Feedback).status).toBe('passed')
      expect(records).toHaveLength(2)
      expect(records.map((record) => record.worker)).toEqual(['cold', 'warm'])
      expect(records[0]?.durationMs).toBeGreaterThan(0)
      expect(records[1]?.durationMs).toBeGreaterThan(0)
      expect(records[0]?.elapsedMs).toBeGreaterThan(0)
      expect(records[1]?.elapsedMs).toBeGreaterThan(0)
    },
    TEST_TIMEOUT,
  )

  it(
    '一段死循环的代码会被运行阶段终止，HTTP 响应是 timeout 而不是空白或挂住',
    async () => {
      const records: RunRecord[] = []
      app = buildApp({
        runExecutor: createRealExecutor({
          pool: poolWithHostileTests(),
          recordRun: (record) => records.push(record),
        }),
      })

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'basics-01',
          code: 'fn main() {}\n// 04-hostile: loop\n',
          learnerId: '04-timeout-learner',
        },
      })

      expect(response.statusCode).toBe(200)
      expect((response.json() as Feedback).status).toBe('timeout')
      expect(records).toHaveLength(1)
      expect(records[0]?.status).toBe('timeout')
      expect(records[0]?.runMs).not.toBeNull()
    },
    TEST_TIMEOUT,
  )

  it(
    'fork 炸弹与巨量输出被沙箱收掉，服务对另一个学员仍然可用',
    async () => {
      app = buildApp({
        runExecutor: createRealExecutor({ pool: poolWithHostileTests() }),
      })

      const fork = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'basics-01',
          code: 'fn main() {}\n// 04-hostile: fork\n',
          learnerId: '04-fork-learner',
        },
      })
      expect((fork.json() as Feedback).status).toBe('timeout')

      const flood = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'basics-01',
          code: 'fn main() {}\n// 04-hostile: flood\n',
          learnerId: '04-flood-learner',
        },
      })
      const floodBody = flood.json() as Feedback
      expect(floodBody.status).toBe('timeout')
      expect(floodBody.truncated.stdout).toBe(true)

      const healthy = await app.inject({ method: 'GET', url: '/api/health' })
      expect(healthy.statusCode).toBe(200)

      const normal = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'basics-01', code: COMPILES, learnerId: '04-normal-learner' },
      })
      expect((normal.json() as Feedback).status).toBe('passed')
    },
    120_000,
  )
})
