import type { SandboxRunRequest, WorkerPoolRunInfo } from '@code-learn/executor'

/**
 * runner 需要的 worker 池能力。
 *
 * 真实的 `WorkerPool` 与 Web 侧的 `RunnerPool` 都结构上满足它；server 只依赖这个最小端口，
 * 测试可以注入确定性替身。名字只保留这一个，避免同形状的接口在两处各起一个名。
 */
export interface RunnerPoolPort {
  runWithInfo(request: SandboxRunRequest): Promise<WorkerPoolRunInfo>
  cancelRun(runId: string): void
  close(): Promise<void>
}
