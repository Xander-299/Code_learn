import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'

import { DEFAULT_IMAGE, DEFAULT_RUNTIME, WorkerPool } from '@code-learn/executor'
import type { Feedback, HiddenTests, WorkerPoolOptions } from '@code-learn/executor'

import type { ExerciseDocument } from './types.js'
import type { GateRunner, QualityCheckResult, ToolCheck } from './gates.js'

/**
 * 题库门禁的执行侧：G2 / G6 复用产品自己的 worker 池做判定，G7 在同一个锁定镜像里
 * 直接跑 `cargo fmt --check` 与 `cargo clippy -- -D warnings`。
 *
 * 容器参数沿用执行器的加固口径：无网络、cap 全丢、只读根文件系统、只有 `/work` 与 `/tmp`
 * 可写、非 root、pids / 内存上限与 OOM 分数。不挂载任何宿主目录（ADR 0009）。
 */

const WORK_TMPFS = '/work:rw,size=512m,mode=1777,exec'
const TMP_TMPFS = '/tmp:rw,size=64m,mode=1777'
const SHM_TMPFS = '/dev/shm:ro,size=64m'
const CONTAINER_PIDS_LIMIT = 512
const CONTAINER_MEMORY_BYTES = 2 * 1024 * 1024 * 1024
const CONTAINER_OOM_SCORE_ADJ = 500
const MAX_OUTPUT_CHARS = 4 * 1024 * 1024
const DEFAULT_QUALITY_TIMEOUT_MS = 120_000

/** 与 `packages/executor/src/worker.ts` 相同的单文件 bin crate 形状（ADR 0006）。 */
const CARGO_TOML = `[package]
name = "exercise"
version = "0.1.0"
edition = "2021"

[[bin]]
name = "exercise"
path = "src/main.rs"
`

/**
 * 容器里的检查器。源码从 stdin 的 JSON 进入容器，由 Node 写进 tmpfs 上的 `/work`；
 * 两条 cargo 检查都在容器里完成，宿主只收到结构化结果。
 */
const QUALITY_CHECK_SCRIPT = String.raw`
const fs = require('node:fs');
const cp = require('node:child_process');

const payload = JSON.parse(fs.readFileSync(0, 'utf8'));
fs.mkdirSync('/work/src', { recursive: true });
fs.writeFileSync('/work/Cargo.toml', payload.cargoToml);
fs.writeFileSync('/work/src/main.rs', payload.source);

function run(command, args) {
  const result = cp.spawnSync(command, args, {
    cwd: '/work',
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
  const output = [result.stdout, result.stderr]
    .filter((part) => typeof part === 'string' && part !== '')
    .join('\n')
    .trim();
  return {
    passed: result.error == null && result.status === 0 && result.signal === null,
    output: result.error == null ? output : String(result.error.message || result.error),
  };
}

const version = cp.spawnSync('rustc', ['--version'], { cwd: '/work', encoding: 'utf8' });
process.stdout.write(JSON.stringify({
  toolchain: (version.stdout || '').trim(),
  fmt: run('cargo', ['fmt', '--check']),
  clippy: run('cargo', ['clippy', '--', '-D', 'warnings']),
}));
`

export interface SandboxGateRunnerOptions {
  image?: string
  runtime?: string
  docker?: string
  log?: (line: string) => void
  qualityTimeoutMs?: number
}

/** 默认门禁执行器：锁定镜像 + 本机 `runc`（ADR 0005 / ADR 0009）。 */
export class SandboxGateRunner implements GateRunner {
  private readonly image: string
  private readonly runtime: string
  private readonly docker: string
  private readonly qualityTimeoutMs: number
  private readonly pool: WorkerPool

  constructor(options: SandboxGateRunnerOptions = {}) {
    this.image = options.image ?? DEFAULT_IMAGE
    this.runtime = options.runtime ?? DEFAULT_RUNTIME
    this.docker = options.docker ?? 'docker'
    this.qualityTimeoutMs = options.qualityTimeoutMs ?? DEFAULT_QUALITY_TIMEOUT_MS
    const poolOptions: WorkerPoolOptions = {
      image: this.image,
      runtime: this.runtime,
      docker: this.docker,
      ...(options.log === undefined ? {} : { log: options.log }),
    }
    this.pool = new WorkerPool(poolOptions)
  }

  async judge(exercise: ExerciseDocument, source: string): Promise<Feedback> {
    let tests: HiddenTests | null = null
    if (exercise.judge === 'tests') {
      if (exercise.tests === null) {
        throw new Error(`Exercise ${exercise.id} 声明 judge: tests，但题库里没有 --tests--`)
      }
      tests = { module: '__hidden_tests', code: exercise.tests }
    }

    // 同一道题的 Reference Solution 与 Starting Code 共用一个学员标识：后者可以复用前者的
    // 增量编译状态；池关闭时容器全部回收。
    const runId = `curriculum-gate-${exercise.id}:${randomUUID()}`
    const { feedback } = await this.pool.runWithInfo({ runId, source, tests })
    return feedback
  }

  quality(exercise: ExerciseDocument): Promise<QualityCheckResult> {
    return runQualityCheck({
      docker: this.docker,
      image: this.image,
      runtime: this.runtime,
      source: exercise.solution,
      timeoutMs: this.qualityTimeoutMs,
    })
  }

  close(): Promise<void> {
    return this.pool.close()
  }
}

interface QualityCheckOptions {
  docker: string
  image: string
  runtime: string
  source: string
  timeoutMs: number
}

function runQualityCheck(options: QualityCheckOptions): Promise<QualityCheckResult> {
  const container = `code-learn-curriculum-gate-${randomUUID()}`
  const args = [
    'run',
    '--rm',
    '-i',
    '--pull=never',
    '--network=none',
    '--cap-drop=ALL',
    '--runtime',
    options.runtime,
    '--init',
    '--read-only',
    '--tmpfs',
    WORK_TMPFS,
    '--tmpfs',
    TMP_TMPFS,
    '--tmpfs',
    SHM_TMPFS,
    '--pids-limit',
    String(CONTAINER_PIDS_LIMIT),
    '--memory',
    String(CONTAINER_MEMORY_BYTES),
    '--memory-swap',
    String(CONTAINER_MEMORY_BYTES),
    '--oom-score-adj',
    String(CONTAINER_OOM_SCORE_ADJ),
    '--user',
    '10001:10001',
    '--label',
    'code-learn.curriculum-gate=1',
    '--name',
    container,
    options.image,
    'node',
    '-e',
    QUALITY_CHECK_SCRIPT,
  ]

  return new Promise<QualityCheckResult>((resolve, reject) => {
    const child = spawn(options.docker, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let timedOut = false

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
      // 客户端被杀不代表容器已停；显式回收，避免留下仍在跑 cargo 的容器。
      spawn(options.docker, ['rm', '-f', container], { stdio: 'ignore' }).on('error', () => undefined)
    }, options.timeoutMs)

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      stdout = `${stdout}${chunk}`.slice(-MAX_OUTPUT_CHARS)
    })
    child.stderr.on('data', (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-MAX_OUTPUT_CHARS)
    })
    child.stdin.on('error', () => undefined)
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(new Error(`无法启动 docker：${error.message}`))
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (timedOut) {
        reject(new Error(`cargo fmt / clippy 在 ${options.timeoutMs} ms 内没有结束`))
        return
      }
      if (code !== 0) {
        reject(
          new Error(
            `锁定镜像里的 lint/格式化检查退出码 ${String(code)}（signal=${String(signal)}）：${stderr.trim()}`,
          ),
        )
        return
      }
      try {
        resolve(readQualityResult(stdout))
      } catch (error) {
        reject(error)
      }
    })
    child.stdin.end(JSON.stringify({ cargoToml: CARGO_TOML, source: options.source }))
  })
}

function readQualityResult(stdout: string): QualityCheckResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch (error) {
    throw new Error(
      `容器里的 lint/格式化检查没有返回 JSON：${error instanceof Error ? error.message : String(error)}；输出：${stdout.slice(0, 500)}`,
      { cause: error },
    )
  }
  if (!isRecord(parsed) || typeof parsed['toolchain'] !== 'string') {
    throw new Error(`容器里的 lint/格式化结果缺少 toolchain：${stdout.slice(0, 500)}`)
  }
  const fmt = readToolCheck(parsed['fmt'])
  const clippy = readToolCheck(parsed['clippy'])
  if (fmt === null || clippy === null) {
    throw new Error(`容器里的 lint/格式化结果形状不对：${stdout.slice(0, 500)}`)
  }
  return { toolchain: parsed['toolchain'], fmt, clippy }
}

function readToolCheck(value: unknown): ToolCheck | null {
  if (!isRecord(value) || typeof value['passed'] !== 'boolean' || typeof value['output'] !== 'string') {
    return null
  }
  return { passed: value['passed'], output: value['output'] }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
