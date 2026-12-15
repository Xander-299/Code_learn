import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, rm, rmdir } from 'node:fs/promises'
import { join } from 'node:path'

import {
  COMPILE_CPU_MS,
  OUTPUT_LIMIT_BYTES,
  RUN_CPU_MS,
  RUN_MEMORY_LIMIT_KIB,
} from './budgets.js'
import { buildFeedback } from './buildFeedback.js'
import type { PhaseCapture } from './capture.js'
import type { CompileOutcome } from './parseCompile.js'
import { failureFeedback } from './feedback.js'
import type { TestResult, Truncation } from './feedback.js'
import { injectHiddenTests, readHiddenTestResults } from './hiddenTests.js'
import { parseCompileOutput, readCompileDiagnosticsPrefix } from './parseCompile.js'
import { parseRunOutput, readCompletedTestLines } from './parseLibtest.js'
import type { RunOutcome } from './parseLibtest.js'
import { readCgroupCpuUsec, runProcess } from './phaseRunner.js'
import type { ProcessResult } from './phaseRunner.js'
import { encodeLine, linesOf, readRequest } from './protocol.js'
import type { ResultMessage } from './protocol.js'
import { messageOf } from './text.js'

/**
 * 容器里的 worker（规格「协议」）。由驱动层把构建产物作为第一条 stdin 消息送进容器
 * （只读根文件系统之后 `docker cp` 不再可用，见 `src/workerBundle.ts`），再以 `node` 起它。
 *
 * 它只做三件事：启动先报一行 `ready`、收一行 `run`、回一行 `result`。源码从请求里来，
 * 所以它不需要承认识任何宿主路径，也不需要挂载宿主目录（ADR 0009 的第二条代价）。
 *
 * **stdout 只走协议**：cargo 的输出被收进手里交给解析器，绝不落到 stdout 上。
 * 给人看的日志一律走 stderr，驱动层会把它们收起来在失败时打出来。
 *
 * **编译与运行是两次调用**（规格「编译与运行必须分两次调用」）：`judge: tests` 的请求第一次
 * `cargo test --no-run --message-format=json` 只编译、诊断从它的 JSON 流里取；编译成功才
 * 第二次跑测试，且只跑注入的那个模块。`judge: compile`（`tests: null`）只跑
 * `cargo build --message-format=json`（ADR 0008），不注入测试、不进运行阶段。编译失败就停在
 * `compile_error`，运行阶段一次都不调用。
 *
 * **两段预算与输出上限是 02e 施加的**（规格「资源上限」）：每段的墙钟预算来自请求的
 * `limits`，CPU 用 cgroup 的 `usage_usec` 增量、内存与输出上限按 `src/budgets.ts` 里的规格值；
 * 到点先 TERM、宽限后 KILL，结果落 `timeout` 并保留已捕获的字段。
 */

const WORK_DIR = '/work/crate'
const TARGET_DIR = join(WORK_DIR, 'target')

/** 读工具链版本这种瞬时命令的墙钟兜底；它不是规格里的两段预算。 */
const TOOLCHAIN_TIMEOUT_MS = 10_000

/**
 * crate 形状与 `fixtures/executor/record.sh` 一致（ADR 0006：单文件 bin crate、无依赖）。
 * `src/main.rs` 里是**学员源码在前、注入的测试模块追加在末尾**，所以学员的行号不变。
 */
const CARGO_TOML = `[package]
name = "exercise"
version = "0.1.0"
edition = "2021"

[[bin]]
name = "exercise"
path = "src/main.rs"
`

/**
 * 运行阶段的内存上限靠 `ulimit -v`（地址空间，KiB）施加（规格表里运行 512 MiB；编译 2 GiB
 * 是容器整体的 `--memory`，见 `src/driver.ts`）。地址空间比 RSS 严，取舍写在工单 Comments。
 */
const RUN_PHASE_COMMAND = `ulimit -v ${RUN_MEMORY_LIMIT_KIB}; exec cargo test --offline -- --test-threads=1 --show-output "$1"`

function log(line: string): void {
  process.stderr.write(`[worker] ${line}\n`)
}

async function main(): Promise<void> {
  const toolchain = await readToolchain()
  process.stdout.write(encodeLine({ type: 'ready', toolchain }))
  log(`ready：${toolchain}`)
  if (readCgroupCpuUsec() === null) {
    log('CPU 预算不可用：读不到 /sys/fs/cgroup/cpu.stat，只按墙钟收')
  }

  process.stdin.setEncoding('utf8')
  for await (const line of linesOf(process.stdin)) {
    if (line.trim() === '') continue
    process.stdout.write(encodeLine(await handle(line, toolchain)))
  }
}

/** 工具链版本原样取自容器里的 `rustc --version`，不写死：版本漂移要从这里露出来。 */
async function readToolchain(): Promise<string> {
  const result = await runProcess('rustc', ['--version'], {
    cwd: process.cwd(),
    wallClockMs: TOOLCHAIN_TIMEOUT_MS,
    cpuBudgetMs: 0,
    outputLimitBytes: OUTPUT_LIMIT_BYTES,
  })
  if (result.spawnError !== null) throw new Error(`起不来 rustc：${result.spawnError}`)
  if (result.limit !== null) throw new Error('取 rustc --version 超时')
  const version = result.stdout.trim()
  if (result.exitCode !== 0 || version === '') {
    throw new Error(`取不到容器里的 rustc --version（退出码 ${String(result.exitCode)}）`)
  }
  return version
}

async function handle(line: string, toolchain: string): Promise<ResultMessage> {
  const request = readRequest(line)
  if (typeof request === 'string') {
    log(`请求行读不出来：${request}`)
    // 约定：请求行读不出来，就没有可配对的 runId，响应只能回空 runId（契约不许多带字段）。
    // 驱动按 runId 配对时会再落一次 test_error，结果相同；两条原因日志都真实，不当重复。
    return { type: 'result', ...failureFeedback('', toolchain) }
  }

  // 注入发生在写 crate 之前、且只往后追加：学员代码的行号因此完全不变（ADR 0006）。
  let mainRs = request.source
  if (request.tests !== null) {
    const injected = injectHiddenTests(request.source, request.tests)
    if (typeof injected === 'string') {
      log(`${request.runId}: 注入失败：${injected}`)
      return { type: 'result', ...failureFeedback(request.runId, toolchain) }
    }
    mainRs = injected.mainRs
  }

  try {
    await resetCrate(mainRs)
  } catch (error) {
    const reason = `重置 crate 失败：${messageOf(error)}`
    log(`${request.runId}: ${reason}`)
    return { type: 'result', ...failureFeedback(request.runId, toolchain) }
  }

  // `tests: null` 是 `judge: compile`：没有 Hidden Test，判定就是 `cargo build` 成功
  // （ADR 0008）。有测试时才是 §6.2 的 `cargo test --no-run`，把测试 harness 也编译出来。
  const compileArgs =
    request.tests === null
      ? ['build', '--message-format=json']
      : ['test', '--no-run', '--message-format=json']
  const compiled = await runProcess('cargo', compileArgs, {
    cwd: WORK_DIR,
    wallClockMs: request.limits.compileMs,
    cpuBudgetMs: COMPILE_CPU_MS,
    outputLimitBytes: OUTPUT_LIMIT_BYTES,
  })
  if (compiled.spawnError !== null) {
    log(`${request.runId}: cargo 调用失败：${compiled.spawnError}`)
    return { type: 'result', ...failureFeedback(request.runId, toolchain) }
  }

  // 预算到点优先：被掐断的输出不完整，不能按解析器的「读不出来」落 test_error（规格「资源上限」）。
  let compileOutcome: CompileOutcome
  if (compiled.limit !== null) {
    log(`${request.runId}: 编译阶段被预算掐掉（${compiled.limit}）`)
    compileOutcome = {
      status: 'timeout',
      diagnostics: readCompileDiagnosticsPrefix(compiled.stdout),
      errorReason: null,
    }
  } else {
    // 诊断只从这一次调用的 JSON 流里取（规格「编译与运行必须分两次调用」）。
    compileOutcome = parseCompileOutput(captureOf(compiled))
    if (compileOutcome.errorReason !== null) {
      log(`${request.runId}: 编译阶段读不出来：${compileOutcome.errorReason}`)
    }
  }
  const compilePhase = {
    outcome: compileOutcome,
    ms: compiled.ms,
    truncated: compiled.truncated,
  }

  // 编译没成功（`compile_error` 或 `timeout`）就停在这里：运行阶段一次都不调用，
  // `runMs` 与 `tests` 因此是空的。
  // `tests` 为 null 的请求本来就没有可跑的东西，同样不进运行阶段。
  if (compileOutcome.status !== 'ok' || request.tests === null) {
    return {
      type: 'result',
      ...buildFeedback({
        runId: request.runId,
        toolchain,
        compile: compilePhase,
        run: null,
      }),
    }
  }

  const run = await runHiddenTests(request.runId, request.tests.module, request.limits)

  return {
    type: 'result',
    ...buildFeedback({
      runId: request.runId,
      toolchain,
      compile: compilePhase,
      run: {
        outcome: run.outcome,
        // 运行阶段的标准输出是**学员程序自己**的输出（GLOSSARY 的 Feedback）。解析器从
        // libtest 的 `--show-output` 段里剥出学员测试期间打印的内容；libtest 的测试行与
        // cargo 的进度行都不进 Feedback。
        stdout: run.outcome.capturedOutput,
        stderr: '',
        ms: run.ms,
        truncated: run.truncated,
      },
    }),
  }
}

/**
 * 运行阶段：`cargo test --offline -- --test-threads=1 --show-output <模块>`，只跑注入的那个模块
 * （规格「注入与过滤」）。学员自己写的 `#[test]` 因此不参与判定。
 *
 * 这一段另加运行阶段的 512 MiB 地址空间上限（`ulimit -v`）：容器整体是编译阶段的 2 GiB，
 * 两个阶段要不同预算，所以运行这一段由 worker 单独收窄。
 */
async function runHiddenTests(
  runId: string,
  module: string,
  limits: { runMs: number },
): Promise<{ outcome: RunOutcome; ms: number; truncated: Truncation }> {
  const ran = await runProcess('sh', ['-c', RUN_PHASE_COMMAND, 'sh', module], {
    cwd: WORK_DIR,
    wallClockMs: limits.runMs,
    cpuBudgetMs: RUN_CPU_MS,
    outputLimitBytes: OUTPUT_LIMIT_BYTES,
    // `--show-output` 把学员打印印在段体里；按 libtest 骨架保真收集，学员段体与 panic
    // 各有 256 KiB 上限，任意多条测试的大段打印都不会截掉后方的 panic 或汇总行。
    libtestOutputLimitBytes: OUTPUT_LIMIT_BYTES,
  })
  if (ran.spawnError !== null) {
    const reason = `运行阶段的 cargo 调用失败：${ran.spawnError}`
    log(`${runId}: ${reason}`)
    return {
      outcome: { status: 'test_error', tests: [], errorReason: reason, capturedOutput: '' },
      ms: 0,
      truncated: ran.truncated,
    }
  }
  if (ran.limit !== null) {
    log(`${runId}: 运行阶段被预算掐掉（${ran.limit}）`)
    const completed = readCompletedTestLines(ran.stdout)
    let tests: TestResult[] = []
    if (completed.length > 0) {
      const named = readHiddenTestResults(
        { status: 'timeout', tests: completed, errorReason: null, capturedOutput: '' },
        module,
      )
      if (typeof named === 'string') {
        log(`${runId}: 已完成的测试对不上注入模块：${named}`)
      } else {
        tests = named
      }
    }
    return {
      outcome: { status: 'timeout', tests, errorReason: null, capturedOutput: '' },
      ms: ran.ms,
      truncated: ran.truncated,
    }
  }

  let outcome = parseRunOutput(captureOf(ran))
  if (outcome.errorReason !== null) log(`${runId}: 运行阶段读不出来：${outcome.errorReason}`)

  // 解析器只认 libtest 的原文，所以「跑的是不是我们注入的那些」在这里判：名字收回成测试
  // 函数名，同时对不上模块的那些落 test_error。已经是 test_error 的不再二次判定。
  if (outcome.status !== 'test_error') {
    const tests = readHiddenTestResults(outcome, module)
    if (typeof tests === 'string') {
      log(`${runId}: 运行阶段判不了：${tests}`)
      outcome = { status: 'test_error', tests: [], errorReason: tests, capturedOutput: '' }
    } else {
      outcome = { ...outcome, tests }
    }
  }

  let truncated = ran.truncated
  const visible = truncateUtf8(outcome.capturedOutput, OUTPUT_LIMIT_BYTES)
  if (visible.truncated) {
    outcome = { ...outcome, capturedOutput: visible.text }
    truncated = { ...truncated, stdout: true }
  }
  return { outcome, ms: ran.ms, truncated }
}

/** 学员可见的标准输出按 UTF-8 字节截到上限，不切坏最后一个多字节字符。 */
function truncateUtf8(
  text: string,
  maxBytes: number,
): { text: string; truncated: boolean } {
  const bytes = Buffer.from(text, 'utf8')
  if (bytes.length <= maxBytes) return { text, truncated: false }
  let end = maxBytes
  while (end > 0 && ((bytes[end] ?? 0) & 0b1100_0000) === 0b1000_0000) end -= 1
  return { text: bytes.subarray(0, end).toString('utf8'), truncated: true }
}

/**
 * 每次 Run 重置源码、保留构建目录（规格「worker 生命周期」）：`target/` 是跨 Run 的增量
 * 编译状态，留下；`/work/crate` 下其余一切清掉，再写出一份全新的 `Cargo.toml` 与
 * `src/main.rs`。上一次 Run 的源码、它在 `src/` 里留下的文件、甚至被换成符号链接的
 * `src/main.rs` 都不会带进下一次。
 *
 * 重置是安全敏感路径（ADR 0003 的后果）：learner 代码或它留下的后代可以把路径换成符号
 * 链接。这里对每一项先 `lstat`、不跟随链接地删除，再用 `O_CREAT | O_EXCL | O_NOFOLLOW`
 * 写新文件；`target/` 本身若是符号链接也先拆掉。写入失败就落 `test_error`，不猜着继续。
 */
async function resetCrate(mainRs: string): Promise<void> {
  await ensureRealDirectory(WORK_DIR)
  for (const name of await readdir(WORK_DIR)) {
    if (name === 'target') continue
    await removeEntry(join(WORK_DIR, name))
  }
  await ensureRealDirectory(TARGET_DIR)
  await mkdir(join(WORK_DIR, 'src'))
  await writeFreshFile(join(WORK_DIR, 'Cargo.toml'), CARGO_TOML)
  await writeFreshFile(join(WORK_DIR, 'src', 'main.rs'), mainRs)
}

async function ensureRealDirectory(path: string): Promise<void> {
  try {
    const stats = await lstat(path)
    if (stats.isDirectory() && !stats.isSymbolicLink()) return
    await removeEntry(path)
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
  await mkdir(path)
}

/** 删一项：符号链接与普通文件只 unlink 链接本身，目录逐层删（不跟随任何链接）。 */
async function removeEntry(path: string): Promise<void> {
  let stats
  try {
    stats = await lstat(path)
  } catch (error) {
    if (isNotFound(error)) return
    throw error
  }
  if (stats.isSymbolicLink() || !stats.isDirectory()) {
    await rm(path, { force: true })
    return
  }
  for (const name of await readdir(path)) {
    await removeEntry(join(path, name))
  }
  await rmdir(path)
}

/** 新文件只能是刚创建出来的普通文件：已存在（尤其符号链接）就失败，不跟进去写。 */
async function writeFreshFile(path: string, content: string): Promise<void> {
  const handle = await open(
    path,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o644,
  )
  try {
    await handle.writeFile(content, 'utf8')
  } finally {
    await handle.close()
  }
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  )
}

/** 把一次受限子进程的结果还原成解析缝要的原始捕获（stdout、退出码、信号）。 */
function captureOf(result: ProcessResult): PhaseCapture {
  return { stdout: result.stdout, exitCode: result.exitCode, signalCode: result.signalCode }
}

await main().catch((error: unknown) => {
  // worker 自己起不来（镜像里没有 rustc、/work 不可写）时，容器里只留这一行给人看；
  // 驱动层会把它连同上一条 `ready` 的缺失一起报出来。
  log(`worker 起不来：${messageOf(error)}`)
  process.exitCode = 1
})
