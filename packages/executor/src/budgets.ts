/**
 * 规格「资源上限」表里**不随请求变化**的那几条。
 *
 * 两段的墙钟预算来自请求里的 `limits`（协议「资源上限」的 30 s / 5 s），其余是固定值：
 * CPU 20 s / 2 s、运行阶段内存 512 MiB、单流输出上限 256 KiB、先 TERM 后 KILL 的宽限期。
 *
 * 编译阶段的 2 GiB 与 pids 512 是**容器**参数（`src/driver.ts` 的启动参数），在容器外面；
 * 这里只放 worker 自己施加的值。
 */

/** 编译阶段 CPU 预算（规格表：20 s）。 */
export const COMPILE_CPU_MS = 20_000

/** 运行阶段 CPU 预算（规格表：2 s）。 */
export const RUN_CPU_MS = 2_000

/**
 * 运行阶段内存上限（规格表：512 MiB）。
 *
 * 容器整体是编译阶段的 2 GiB（`--memory`）；运行阶段由 worker 在起 `cargo` 前用
 * `ulimit -v 524288`（地址空间，KiB）单独施加。地址空间比 RSS 严，这一点写进了工单 Comments。
 */
export const RUN_MEMORY_LIMIT_KIB = 512 * 1024

/** 单流输出上限（规格表：256 KiB，编译与运行两段相同）。按**字节**切，不是字符。 */
export const OUTPUT_LIMIT_BYTES = 256 * 1024

/** 到点先发 `SIGTERM`，宽限期结束后再发 `SIGKILL`（规格「资源上限」）。 */
export const TERM_GRACE_MS = 2_000
