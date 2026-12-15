#!/usr/bin/env node
// 执行器热路径测量（工单 02f）：冷编译、同一 worker 内第二次编译、编译阶段峰值内存。
//
// 用法（在 WSL 原生盘上跑；先构建 worker 的 dist）：
//   pnpm --filter @code-learn/executor build
//   node docs/measurements/measure-worker-reuse.mjs
//
// 默认 runtime 档位是 local（runc）：驱动层的 DEFAULT_RUNTIME。取样次数可用 SAMPLES 覆盖。
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'

import { WorkerPool } from '../../packages/executor/dist/workerPool.js'

const SAMPLES = Number(process.env['SAMPLES'] ?? '9')
if (!Number.isInteger(SAMPLES) || SAMPLES <= 0) {
  throw new Error(`SAMPLES 必须是正整数：${String(process.env['SAMPLES'])}`)
}

// 代表一段真实练习：与 docs/spec.md §3.3 的 basics-01 同一个思路（数单词）。
const SOURCE_A = `fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}

fn main() {
    println!("{}", count_words("hello rust world"));
}
`

// 第二次 Run 改一行实现（学员「改一次、看一眼」的真实形态）。
const SOURCE_B = `fn count_words(text: &str) -> usize {
    text.split(' ').filter(|word| !word.is_empty()).count()
}

fn main() {
    println!("{}", count_words("hello rust world"));
}
`

const HIDDEN_TESTS = {
  module: '__hidden_tests',
  code: `#[test]
fn counts_three_words() {
    assert_eq!(count_words("hello rust world"), 3);
}

#[test]
fn collapses_runs_of_whitespace() {
    assert_eq!(count_words("  a   b "), 2);
}`,
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle]
  return (sorted[middle - 1] + sorted[middle]) / 2
}

function toMiB(bytes) {
  return Number((bytes / (1024 * 1024)).toFixed(2))
}

function runningPoolContainers(pool) {
  return execFileSync(
    'docker',
    ['ps', '--filter', `label=${pool.containerLabel}`, '--format', '{{.Names}}'],
    { encoding: 'utf8' },
  )
    .split('\n')
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .sort()
}

async function waitForPoolContainers(pool, expected, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const current = runningPoolContainers(pool)
    if (current.length === expected) return current
    if (Date.now() > deadline) {
      throw new Error(`等待本池容器数变成 ${expected} 超时：${JSON.stringify(current)}`)
    }
    await delay(50)
  }
}

async function measureTiming(sample) {
  const pool = new WorkerPool({ idleRecycleMs: 60_000 })
  try {
    const cold = await pool.run({
      runId: `measure-timing-${sample}:cold`,
      source: SOURCE_A,
      tests: HIDDEN_TESTS,
    })
    if (cold.status !== 'passed') throw new Error(`冷编译不是 passed：${cold.status}`)
    const afterCold = await waitForPoolContainers(pool, 1)
    const warm = await pool.run({
      runId: `measure-timing-${sample}:warm`,
      source: SOURCE_B,
      tests: HIDDEN_TESTS,
    })
    if (warm.status !== 'passed') throw new Error(`热编译不是 passed：${warm.status}`)
    const afterWarm = await waitForPoolContainers(pool, 1)
    if (
      afterCold.length !== 1 ||
      afterWarm.length !== 1 ||
      afterCold[0] === undefined ||
      afterCold[0] !== afterWarm[0]
    ) {
      throw new Error(
        `同一标识的两次 Run 没有复用同一 worker：${JSON.stringify({ afterCold, afterWarm })}`,
      )
    }
    return { coldMs: cold.compileMs, warmMs: warm.compileMs, toolchain: cold.toolchain }
  } finally {
    await pool.close()
  }
}

// 编译阶段的峰值内存：读容器自己 cgroup v2 的 memory.peak。
// 用 tests: null 的 Run（只执行编译阶段、不进运行阶段）把读数限定在编译阶段。
function readCgroupPeakBytes(container) {
  const pid = execFileSync('docker', ['inspect', '-f', '{{.State.Pid}}', container], {
    encoding: 'utf8',
  }).trim()
  const cgroup = readFileSync(`/proc/${pid}/cgroup`, 'utf8')
    .split('\n')
    .find((line) => line.startsWith('0::'))
  if (cgroup === undefined) throw new Error(`容器 ${container} 没有 cgroup v2 路径`)
  const relative = cgroup.slice('0::'.length)
  const path = `/sys/fs/cgroup${relative}/memory.peak`
  return Number(readFileSync(path, 'utf8').trim())
}

async function measureMemory(sample) {
  const pool = new WorkerPool({ idleRecycleMs: 60_000 })
  try {
    const run = await pool.run({
      runId: `measure-memory-${sample}:compile`,
      source: SOURCE_A,
      tests: null,
    })
    if (run.status !== 'passed') throw new Error(`只编译的 Run 不是 passed：${run.status}`)
    const created = await waitForPoolContainers(pool, 1)
    const container = created[0]
    if (created.length !== 1 || container === undefined) {
      throw new Error(`只编译的 Run 之后应恰有一个新容器：${JSON.stringify(created)}`)
    }
    return readCgroupPeakBytes(container)
  } finally {
    await pool.close()
  }
}

async function main() {
  const cold = []
  const warm = []
  const memory = []
  const toolchains = new Set()

  for (let i = 0; i < SAMPLES; i += 1) {
    const sample = await measureTiming(i)
    cold.push(sample.coldMs)
    warm.push(sample.warmMs)
    toolchains.add(sample.toolchain)
    process.stderr.write(
      `timing ${i + 1}/${SAMPLES}: cold=${sample.coldMs} ms warm=${sample.warmMs} ms\n`,
    )
  }
  for (let i = 0; i < SAMPLES; i += 1) {
    const peak = await measureMemory(i)
    memory.push(peak)
    process.stderr.write(`memory ${i + 1}/${SAMPLES}: ${toMiB(peak)} MiB\n`)
  }

  const memoryMiB = memory.map(toMiB)
  const summary = {
    samples: SAMPLES,
    toolchain: [...toolchains].join(' / '),
    coldCompileMs: { samples: cold, median: median(cold) },
    warmCompileMs: { samples: warm, median: median(warm) },
    compilePhasePeakMemoryMiB: { samples: memoryMiB, median: median(memoryMiB) },
    warmColdRatio: Number((median(warm) / median(cold)).toFixed(3)),
  }
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}

await main()
