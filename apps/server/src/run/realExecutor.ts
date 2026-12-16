import { WorkerPool } from '@code-learn/executor'
import type {
  Feedback as ExecutorFeedback,
  HiddenTests,
  SandboxRunRequest,
  WorkerPoolOptions,
  WorkerPoolRunInfo,
} from '@code-learn/executor'

import type { Curriculum, ExerciseDocument } from '../curriculum/types.js'
import { emptyFeedback, type Feedback, type RunStatus, type TestResult } from './contract.js'
import type { RunExecutor, RunInput } from './executor.js'
import { learnerDiagnostics } from './learnerDiagnostics.js'

/** **Hidden Test** 的模块名：与 ADR 0006、`docs/spec.md` §6.2 的 `mod __hidden_tests` 一致。 */
export const HIDDEN_TEST_MODULE = '__hidden_tests'

/** 一次 Run 结束时的记录：耗时与冷/热路径。 */
export interface RunRecord {
  runId: string
  exerciseId: string
  learnerId: string
  status: RunStatus
  toolchain: string
  /** 执行器自己报的编译阶段耗时。 */
  compileMs: number
  /** 执行器自己报的运行阶段耗时；没跑运行阶段就是 null。 */
  runMs: number | null
  /** 学员看到的 `durationMs`：compileMs + runMs（没跑运行阶段只算编译）。 */
  durationMs: number
  /** 服务端从收到请求到拿到 **Feedback** 的墙钟耗时，冷路径包含 worker 启动。 */
  elapsedMs: number
  /** `cold`：这次 Run 新建了 worker；`warm`：复用了常驻 worker。 */
  worker: 'cold' | 'warm'
}

/**
 * 后端需要的 worker 池最小接口：`WorkerPool` 满足它，测试可以注入确定性替身。
 */
export interface WorkerPoolLike {
  runWithInfo(request: SandboxRunRequest): Promise<WorkerPoolRunInfo>
  /** 取消这个带学员前缀的 runId 所属的会话；真实 WorkerPool 会回收该学员的 worker。 */
  cancelRun?(runId: string): void
  close(): Promise<void>
}

export interface RealExecutorOptions {
  /**
   * 题库：按 `exerciseId` 查 `judge`、`--tests--` 与 `--labels--`（06）。
   * 路由在调用执行器前已经确认 `exerciseId` 存在；这里仍要查，因为测试与标签只存在于题库内部。
   */
  curriculum: Curriculum
  /** 已经建好的池（测试注入）。默认新建一个 `WorkerPool`。 */
  pool?: WorkerPoolLike
  /** 新建 `WorkerPool` 时的配置（镜像、runtime、空闲回收时长等）。 */
  poolOptions?: WorkerPoolOptions
  /** 每个 Run 结束时调用一次；默认不记录。生产入口把它接到日志上。 */
  recordRun?: (record: RunRecord) => void
}

export interface RealRunExecutor extends RunExecutor {
  cancel(runId: string): void
  close(): Promise<void>
}

/**
 * 把 02f 交付的 `WorkerPool` 接到 03 的 `RunExecutor` 缝上（工单 04），并按题库的 `judge`
 * 决定这次 Run 走哪条判定路径（工单 06）：
 *
 * - `judge: tests`：把题库的 `--tests--` 作为一组 **Hidden Test** 交给 worker（它负责包进
 *   `mod __hidden_tests` 并追加到源码末尾之后），回来的逐条结果按函数名配上 **Test Label**；
 * - `judge: compile`：`tests: null`，不注入任何测试；编译成功即 `passed`。
 *
 * 执行器的五种状态原样进入学员可见的契约（`quota` 由 API 层产生，见 10）。
 */
export function createRealExecutor(options: RealExecutorOptions): RealRunExecutor {
  const pool = options.pool ?? new WorkerPool(options.poolOptions)
  const curriculum = options.curriculum
  const running = new Map<string, string>()
  const cancelled = new Set<string>()

  return {
    async execute(input: RunInput): Promise<Feedback> {
      const exercise = curriculum.exercises.get(input.exerciseId)
      if (exercise === undefined) {
        return platformFailure(input.runId, `题库里没有 Exercise ${input.exerciseId}`)
      }

      const hidden = hiddenTestsFor(exercise)
      if (typeof hidden === 'string') {
        return platformFailure(input.runId, hidden)
      }

      const startedAt = Date.now()
      const requestRunId = poolRunId(input.learnerId, input.runId)
      running.set(input.runId, requestRunId)
      let poolResult: WorkerPoolRunInfo
      try {
        poolResult = await pool.runWithInfo({
          runId: requestRunId,
          source: input.code,
          tests: hidden,
        })
      } finally {
        if (running.get(input.runId) === requestRunId) running.delete(input.runId)
      }
      const { feedback, coldStart } = poolResult
      const elapsedMs = Date.now() - startedAt
      const wasCancelled = cancelled.delete(input.runId)
      const mapped = toFeedback(input.runId, feedback, exercise, input.code)
      const result = wasCancelled
        ? emptyFeedback(input.runId, 'timeout', {
            durationMs: elapsedMs,
            toolchain: feedback.toolchain,
          })
        : typeof mapped === 'string'
          ? platformFailure(input.runId, mapped, feedback.toolchain)
          : mapped

      if (options.recordRun !== undefined) {
        try {
          options.recordRun({
            runId: input.runId,
            exerciseId: input.exerciseId,
            learnerId: input.learnerId,
            status: result.status,
            toolchain: result.toolchain,
            compileMs: feedback.compileMs,
            runMs: feedback.runMs,
            durationMs: result.durationMs,
            elapsedMs,
            worker: coldStart ? 'cold' : 'warm',
          })
        } catch (error) {
          // 记录失败不能改变这次 Run 的结果：学员的反馈优先于日志。宿主 stderr 仍留一行痕迹。
          const reason = error instanceof Error ? error.message : String(error)
          process.stderr.write(`[server] 记录 Run ${input.runId} 的耗时失败：${reason}\n`)
        }
      }

      return result
    },

    cancel(runId: string): void {
      const requestRunId = running.get(runId)
      if (requestRunId === undefined) return
      running.delete(runId)
      cancelled.add(runId)
      pool.cancelRun?.(requestRunId)
    },

    close(): Promise<void> {
      return pool.close()
    },
  }
}

/**
 * 一次 Run 该带什么测试进 worker：
 * - `judge: compile` → `null`（不注入任何测试，编译成功即通过）；
 * - `judge: tests` → 题库的 `--tests--`；题库缺测试或标签是内容/平台错误，返回原因。
 */
function hiddenTestsFor(exercise: ExerciseDocument): HiddenTests | null | string {
  if (exercise.judge === 'compile') return null
  if (exercise.tests === null || exercise.labels === null) {
    return `Exercise ${exercise.id} 声明 judge: tests，但题库里缺少 --tests-- 或 --labels--`
  }
  return { module: HIDDEN_TEST_MODULE, code: exercise.tests }
}

/** 平台/题库自己的问题：落 `test_error`，不冒充学员的 `compile_error` 或 `test_failed`。 */
function platformFailure(runId: string, reason: string, toolchain = ''): Feedback {
  process.stderr.write(`[server] Run ${runId} 落 test_error：${reason}\n`)
  return emptyFeedback(runId, 'test_error', { toolchain })
}

/**
 * `WorkerPool` 要求 `runId` 带学员标识前缀（`<学员标识>:<本次 Run 的编号>`）。学员标识来自
 * 不可信输入，可能含冒号；把 `%` 与 `:` 转义掉，保证两个不同的学员标识不会落到同一个 worker。
 */
function poolRunId(learnerId: string, runId: string): string {
  const key = learnerId.replace(/%/g, '%25').replace(/:/g, '%3A')
  return `${key}:${runId}`
}

function toFeedback(
  runId: string,
  feedback: ExecutorFeedback,
  exercise: ExerciseDocument,
  source: string,
): Feedback | string {
  const labels = exercise.labels
  const tests: TestResult[] = []
  for (const test of feedback.tests) {
    // 只认题库自己的键：`toString` / `constructor` 之类会命中原型链，不能冒充 Test Label。
    const label = labels !== null && Object.hasOwn(labels, test.name) ? labels[test.name] : undefined
    if (label === undefined) {
      return `Hidden Test ${test.name} 在题库的 --labels-- 里没有对应的 Test Label`
    }
    tests.push({
      name: test.name,
      label,
      status: test.status,
      ...(test.panic === undefined ? {} : { panic: test.panic }),
    })
  }

  return {
    runId,
    status: feedback.status,
    // `judge: tests` 的诊断来自「学员源码 + 注入模块」的整体编译：过滤掉指向注入模块的条目，
    // 源码片段与注入行号都不进入学员可见的 Feedback。`judge: compile` 从不注入测试。
    diagnostics:
      exercise.judge === 'tests'
        ? learnerDiagnostics(feedback.diagnostics, source)
        : feedback.diagnostics,
    stdout: feedback.stdout,
    stderr: feedback.stderr,
    tests,
    truncated: feedback.truncated,
    durationMs: feedback.compileMs + (feedback.runMs ?? 0),
    toolchain: feedback.toolchain,
  }
}
