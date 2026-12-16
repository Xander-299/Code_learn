import type { Feedback } from './contract.js'

/** 一次 **Run** 交给执行器所需的全部材料。 */
export interface RunInput {
  runId: string
  exerciseId: string
  code: string
  learnerId: string
}

/**
 * API 层与执行之间的缝。03 用确定性假执行器实现它；04 把 02f 的真执行器接进来。
 *
 * 返回的是学员最终看到的 **Feedback** 契约（`docs/spec.md` §5.2）。执行器自己的
 * `compileMs` / `runMs` 与五种状态如何合进这一层，是 04 的实现细节。
 */
export interface RunExecutor {
  execute(input: RunInput): Promise<Feedback>
  /**
   * 请求到点后尽力取消这一次 Run（真实执行器用它回收不再回话的 worker）。
   * 超时响应不等待它完成；没有可取消资源的替身可以不实现。
   */
  cancel?(runId: string): void
  /** 释放这个执行器持有的资源（真实执行器的常驻 worker）。没有资源的替身可以不实现。 */
  close?(): Promise<void>
}
