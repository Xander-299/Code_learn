import { WorkerPool } from '@code-learn/executor'
import type {
  Feedback as ExecutorFeedback,
  SandboxRunRequest,
  WorkerPoolOptions,
  WorkerPoolRunInfo,
} from '@code-learn/executor'

import type { Feedback, RunStatus, TestResult } from './contract.js'
import type { RunExecutor, RunInput } from './executor.js'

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
  close(): Promise<void>
}

export interface RealExecutorOptions {
  /** 已经建好的池（测试注入）。默认新建一个 `WorkerPool`。 */
  pool?: WorkerPoolLike
  /** 新建 `WorkerPool` 时的配置（镜像、runtime、空闲回收时长等）。 */
  poolOptions?: WorkerPoolOptions
  /** 每个 Run 结束时调用一次；默认不记录。生产入口把它接到日志上。 */
  recordRun?: (record: RunRecord) => void
}

export interface RealRunExecutor extends RunExecutor {
  close(): Promise<void>
}

/**
 * 把 02f 交付的 `WorkerPool` 接到 03 的 `RunExecutor` 缝上（工单 04）。
 *
 * 一次 Run 的输入是学员源码与学员标识；题库与 **Hidden Test** 注入在 05 / 06，所以这里
 * 先以 `tests: null` 只做编译，`tests` 的结果在 06 之前恒为空。执行器的五种状态原样进入
 * 学员可见的契约（`quota` 由 API 层产生，见 10）。
 */
export function createRealExecutor(options: RealExecutorOptions = {}): RealRunExecutor {
  const pool = options.pool ?? new WorkerPool(options.poolOptions)

  return {
    async execute(input: RunInput): Promise<Feedback> {
      const startedAt = Date.now()
      const { feedback, coldStart } = await pool.runWithInfo({
        runId: poolRunId(input.learnerId, input.runId),
        source: input.code,
        tests: null,
      })
      const elapsedMs = Date.now() - startedAt
      const mapped = toFeedback(input.runId, feedback)

      if (options.recordRun !== undefined) {
        try {
          options.recordRun({
            runId: input.runId,
            exerciseId: input.exerciseId,
            learnerId: input.learnerId,
            status: mapped.status,
            toolchain: mapped.toolchain,
            compileMs: feedback.compileMs,
            runMs: feedback.runMs,
            durationMs: mapped.durationMs,
            elapsedMs,
            worker: coldStart ? 'cold' : 'warm',
          })
        } catch (error) {
          // 记录失败不能改变这次 Run 的结果：学员的反馈优先于日志。宿主 stderr 仍留一行痕迹。
          const reason = error instanceof Error ? error.message : String(error)
          process.stderr.write(`[server] 记录 Run ${input.runId} 的耗时失败：${reason}\n`)
        }
      }

      return mapped
    },

    close(): Promise<void> {
      return pool.close()
    },
  }
}

/**
 * `WorkerPool` 要求 `runId` 带学员标识前缀（`<学员标识>:<本次 Run 的编号>`）。学员标识来自
 * 不可信输入，可能含冒号；把 `%` 与 `:` 转义掉，保证两个不同的学员标识不会落到同一个 worker。
 */
function poolRunId(learnerId: string, runId: string): string {
  const key = learnerId.replace(/%/g, '%25').replace(/:/g, '%3A')
  return `${key}:${runId}`
}

function toFeedback(runId: string, feedback: ExecutorFeedback): Feedback {
  return {
    runId,
    status: feedback.status,
    diagnostics: feedback.diagnostics,
    stdout: feedback.stdout,
    stderr: feedback.stderr,
    tests: feedback.tests.map(toTestResult),
    truncated: feedback.truncated,
    durationMs: feedback.compileMs + (feedback.runMs ?? 0),
    toolchain: feedback.toolchain,
  }
}

function toTestResult(test: ExecutorFeedback['tests'][number]): TestResult {
  return {
    name: test.name,
    // **Test Label** 属于题库，06 才把它们对到函数名上；04 没有 Hidden Test，这里先放函数名。
    label: test.name,
    status: test.status,
    ...(test.panic === undefined ? {} : { panic: test.panic }),
  }
}
