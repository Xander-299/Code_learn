/**
 * 执行器对外的入口：API 层只需要 worker 池、请求形状与 **Feedback** 契约。
 *
 * 更细的内部件（解析器、协议编解码、容器驱动）仍在各自文件里；这里只导出后端接真执行器
 * （工单 04）与测试替身用得到的那部分，避免把内部结构变成跨包依赖。
 */

export { DEFAULT_IDLE_RECYCLE_MS, learnerKeyOf, WorkerPool } from './workerPool.js'
export type { WorkerPoolOptions, WorkerPoolRunInfo } from './workerPool.js'
export { DEFAULT_IMAGE, DEFAULT_RUNTIME } from './driver.js'
export { DEFAULT_LIMITS, LineSplitter, encodeLine, readRequest, readResult } from './protocol.js'
export type {
  Diagnostic,
  DiagnosticLevel,
  DiagnosticSpan,
  Feedback,
  RunStatus,
  TestResult,
  Truncation,
} from './feedback.js'
export { failureFeedback } from './feedback.js'
export type { HiddenTests, Limits, ResultMessage, RunRequest } from './protocol.js'
export type { DriverOptions, SandboxRunRequest, WorkerSession } from './driver.js'
