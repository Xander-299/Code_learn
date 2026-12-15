import type { Feedback, Truncation } from './feedback.js'
import type { CompileOutcome } from './parseCompile.js'
import type { RunOutcome } from './parseLibtest.js'

/** 合成一份 **Feedback** 需要的全部材料：两段的判定，加上驱动层测到的耗时与截断标记。 */
export interface ComposeInput {
  runId: string
  toolchain: string
  compile: {
    outcome: CompileOutcome
    ms: number
    truncated: Truncation
  }
  /**
   * 运行阶段。编译失败、或请求里 `tests` 为 null 时是 null——**没有跑就没有判定**，
   * 不用空数组假装跑过。
   */
  run: {
    outcome: RunOutcome
    stdout: string
    stderr: string
    ms: number | null
    truncated: Truncation
  } | null
}

/**
 * 把两段判定合成一份 **Feedback**。
 *
 * 三处顺序是契约的一部分：编译失败时**不进运行阶段**（`runMs` 为 null、`tests` 与
 * `stdout` 为空）；编译成功而运行阶段自己出错时状态是 `test_error` 而不是 `test_failed`；
 * 截断标记从**被用到的**那一段合并，哪条解析路径都不会把它丢掉。
 */
export function buildFeedback(input: ComposeInput): Feedback {
  // 编译没成功就没有运行阶段可言：调用方就算抓到了运行输出，也不该出现在 Feedback 里。
  const run = input.compile.outcome.status === 'ok' ? input.run : null

  return {
    runId: input.runId,
    status: statusOf(input, run),
    toolchain: input.toolchain,
    compileMs: input.compile.ms,
    runMs: run?.ms ?? null,
    diagnostics: input.compile.outcome.diagnostics,
    stdout: run?.stdout ?? '',
    stderr: run?.stderr ?? '',
    tests: run?.outcome.tests ?? [],
    truncated: {
      stdout: input.compile.truncated.stdout || (run?.truncated.stdout ?? false),
      stderr: input.compile.truncated.stderr || (run?.truncated.stderr ?? false),
    },
  }
}

function statusOf(input: ComposeInput, run: ComposeInput['run']): Feedback['status'] {
  // 被预算掐掉的优先级最高：输出不完整，不能再按解析器的「读不出来」落 test_error。
  if (input.compile.outcome.status === 'timeout') return 'timeout'
  if (input.compile.outcome.status === 'test_error') return 'test_error'
  if (input.compile.outcome.status === 'compile_error') return 'compile_error'
  if (run === null) return 'passed'
  if (run.outcome.status === 'timeout') return 'timeout'
  return run.outcome.status
}
