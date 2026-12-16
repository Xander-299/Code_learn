# @code-learn/executor

执行器。给它一段 Rust 源码与可选的一组 **Hidden Test**，它在 **Execution Sandbox** 里用锁定版本的工具链编译并运行，返回一份 **Feedback**。它不监听网络端口、不碰题库、不认识 **Exercise**。

生产部署里，这个包由独立的 [`@code-learn/runner`](../runner/README.md) 进程使用；Web 进程通过本机 unix socket 找 runner，自己不构造 `WorkerPool`、也不拿 Docker 权限。`WorkerPool` 仍在同进程内被 host 侧测试、`runInSandbox` 与 runner 直接调用；本文说的「宿主」在 `hosted` 档是 runner 账号，不是 Web。

包内按「两条缝」分开（[`docs/spec.md`](../../docs/spec.md) §6，[`.scratch/executor-contract/spec.md`](../../.scratch/executor-contract/spec.md)「Testing Decisions」）：

| 文件 | 是哪条缝 | 职责 |
|---|---|---|
| `src/feedback.ts` | — | **Feedback**、**Diagnostic**、**Hidden Test** 判定的数据形状（执行器契约的响应行；`docs/spec.md` §5.2 是学员最终看到的那一层，见下），以及平台自己出错时的 `failureFeedback` |
| `src/text.ts` | 两条缝共用 | 文本小工具：`excerpt(text, limit)` 与 `messageOf` |
| `src/capture.ts` | 解析缝 | 一次子进程调用的原始捕获：stdout、退出码、信号 |
| `src/budgets.ts` | 两条缝共用 | 规格「资源上限」里不随请求变化的几条：CPU、运行阶段内存、单流输出上限、TERM 到 KILL 的宽限期 |
| `src/parseCompile.ts` | 解析缝 | `cargo --message-format=json` 的 JSON Lines → **Diagnostic** 列表与编译判定 |
| `src/parseLibtest.ts` | 解析缝 | libtest（`--show-output`）的文本输出 → 逐条 **Hidden Test** 的判定、运行判定与学员测试期间打印内容 |
| `src/buildFeedback.ts` | 解析缝 | 两段判定 → 一份 **Feedback** |
| `src/hiddenTests.ts` | 两条缝共用 | 注入（包进独立模块、追加到源码末尾之后）与收回（libtest 的名字 → 测试函数名） |
| `src/protocol.ts` | 两条缝共用 | 行协议的线上形状、编解码与按行切流 |
| `src/phaseRunner.ts` | 协议缝 | 起一次受限子进程：墙钟、CPU、单流截断，先 TERM 后 KILL |
| `src/workerBundle.ts` | 协议缝 | 把 `dist/` 打成会话第一条 stdin 消息（只读根文件系统下 `docker cp` 不可用） |
| `src/worker.ts` | 协议缝 | **容器里**的那个进程：收一行 `run`、注入测试、写 crate、跑两段 `cargo`、回一行 `result` |
| `src/driver.ts` | 协议缝 | 宿主侧：起容器、把 worker 送进去、说一次 `run`、读回一条 `result` |
| `src/workerPool.ts` | 协议缝 | 宿主侧 worker 池：每个学员标识一个常驻 worker，空闲 60 s 回收（可配），跨 Run 保留构建目录 |
| `src/index.ts` | — | 跨包入口：导出 `WorkerPool`、请求/反馈契约与默认镜像 |
| `src/cli.ts` | 解析缝 / 协议缝 | 演示：样例输出 → **Feedback**；或源码 → 真容器 |

**两层不是一层。** 执行器给出的 **Feedback** 用 `compileMs` / `runMs` 报**分段耗时**，API 层的 `durationMs` 由 03 合成；**Test Label** 与 `sampleSolution` 不属于执行器，06 与 07 才有它们。`docs/spec.md` §5.2 描述的是学员最终看到的那一层。

## 协议缝：容器里的 worker 与宿主驱动

行协议是 **JSON Lines over stdin/stdout**，一问一答按 `runId` 配对（[`.scratch/executor-contract/spec.md`](../../.scratch/executor-contract/spec.md) 的「协议」一节）：

- worker 起来先发一行 `{"type":"ready","toolchain":"rustc 1.83.0 …"}`，版本取自容器里的 `rustc --version`，不写死。
- 宿主发一行 `{"type":"run","runId":…,"source":…,"tests":null,"limits":{…}}`，读回一行 `{"type":"result",…}`。
- **stdout 只走协议。** `cargo` 的输出被 worker 收进自己手里交给 `parseCompile`，绝不落到容器 stdout 上；否则诊断文本里随便一个换行就能插进一条假消息。给人看的日志一律走 stderr，驱动层在失败时把它打出来。

**worker 怎么进容器：第一条 stdin 消息。** 容器里有 `node` 没有 `tsc`，所以进容器的是 `pnpm build` 产出的 `dist/`（整个目录几十 KB，gzip + base64 后约 57 KB）；镜像仍然不 `COPY` worker——worker 改一次不必重建那个 1.3 GB 的镜像（[`infra/executor-image/README.md`](../../infra/executor-image/README.md)）。只读根文件系统之后 02c 的 `docker cp` 会被 daemon 拒绝（`container rootfs is marked read-only`），而 `/tmp` 上的 tmpfs 会把先拷进去的文件盖掉；所以驱动层把 `dist/` 打成一条 `{"type":"worker","files":[…]}` 消息，作为容器启动后的**第一条 stdin 消息**送进去。容器命令是 `node -e <bootstrap>`：它手动读这一行（不用 `readline`，那会吞掉后面的 `run` 行），解到 `/tmp/executor`（tmpfs 可写）再起 `worker.js`。bootstrap 不 import 协议模块——它要在 `worker.js` 落地之前跑，而协议模块本身也还在那条消息里；最小结构校验留在 bootstrap，其余协议读取器用在宿主/worker 一侧与测试里。行协议因此多一种只在会话开头出现一次的 `worker` 消息；之后仍是 `run` / `result` 的一问一答。ADR 0009 禁止的是把宿主目录**挂进** **Execution Sandbox**，这条消息是单向写入内存流，容器里看不到宿主路径。

`runInSandbox` 仍按一次调用起容器、说一次 `run`、收工（CLI 演示与单次测试用）；`openWorkerSession` 是它拆开的形态——`ready` 已经收到，可以按顺序问多次。

**worker 复用（02f）**：`WorkerPool` 按学员标识管理常驻 worker。工单 02 阶段用 `runId` 前缀模拟学员标识：`<学员标识>:<本次 Run 的编号>`，取第一个冒号之前的部分；池要求 `runId` 必须带这个前缀，缺失或没有正长度前缀会报错（`runInSandbox` 的单次调用仍可省略 `runId`，由驱动层生成）。同一标识的连续 Run 落在同一个 worker、同一个 **Execution Sandbox** 与同一个 `/work/crate/target` 上；空闲 `DEFAULT_IDLE_RECYCLE_MS = 60_000` 毫秒回收，可用 `idleRecycleMs` 配置。**空闲回收定时器用了 `unref()`：它只在宿主进程存活期间生效，不会把短命进程吊到 60 秒；调用方收尾必须显式 `close()`**，否则宿主进程退出后容器不会被回收。每个 `WorkerPool` 自动给它的容器打一个唯一 Docker label（`containerLabel`），宿主侧测试与测量按这个 label 过滤容器，不受同机并行进程影响。不同标识各有自己的 worker 与容器，构建产物互不可见。`runWithInfo` 与 `run` 走同一条路径，额外回答这次 Run 是新建了 worker（冷路径）还是复用了常驻 worker（热路径），供 API 层记录每次 Run 的耗时（工单 04）。

每次 Run 开始时 worker 重置源码、保留构建目录：清掉 `/work/crate` 下除 `target/` 之外的一切（包括上一次留下的文件与符号链接），再用 `O_CREAT | O_EXCL | O_NOFOLLOW` 写全新的 `Cargo.toml` 与 `src/main.rs`。重置路径不跟随符号链接（ADR 0003 的后果）。热路径的实测数字见 [`docs/measurements/worker-reuse.md`](../../docs/measurements/worker-reuse.md)。

## 编译与运行：两次调用

`cargo test` 把编译与运行揉在一次调用里：那样既没法对两段施加不同预算，也分不清慢在哪。所以 worker 分两次调 `cargo`（规格「编译与运行必须分两次调用」）：

1. `cargo test --no-run --message-format=json` —— `judge: tests` 的编译阶段，**诊断只从这一次的 JSON 流里取**。失败就停在 `compile_error`，运行阶段一次都不调用。
2. `cargo test --offline -- --test-threads=1 --show-output <模块>` —— 运行阶段，**只跑注入的那个模块**，学员自己写的 `#[test]` 不参与判定；`--show-output` 让 libtest 把测试期间捕获的 `println!` / `eprintln!` 放进结果段。

`tests: null` 的请求是 `judge: compile`：不注入测试，编译阶段改为 `cargo build --message-format=json`（ADR 0008），编译成功即 `passed`，不进入运行阶段。

两段的耗时分开报：`compileMs` / `runMs`。编译失败或请求里没有测试时 `runMs` 是 `null`——没跑就是没跑。

**注入只往后追加。** 一组 **Hidden Test** 被包进 `mod <模块> { use super::*; … }`、追加到学员源码**末尾之后**（ADR 0006），学员看到的行号因此完全不变；协议缝里有一条用例拿「带测试 + 第 2 行语法错误」钉住 `src/main.rs:2:20`。`use super::*;` 让测试够得到学员没有 `pub` 的函数。

**跑出来的名字收回成测试函数名**（`src/hiddenTests.ts`）：libtest 报的是 `<模块>::<函数>`，**Feedback** 的 `tests[].name` 给的是函数名（契约响应行的写法，**Test Label** 按它去对上，06）。过滤器是子串匹配，所以 worker 还要核对「跑的是不是全属于那个模块」：混进别人的测试、或一条都没跑（模块里没有 `#[test]`），都落 `test_error`——没有判定就不能说全绿。

**学员输出与 libtest 骨架分开。** 跑测试时学员的 `main` 不执行；测试调用到的学员函数打印的 `println!` / `eprintln!` 被 libtest 捕获并合并到一路，解析器从 `successes:` / `failures:` 的 `---- <名字> stdout ----` 段剥出正文（失败段只取真正 panic 头之前的部分），按测试行顺序拼进 `Feedback.stdout`。libtest 的判定文本、cargo 的进度行与 panic 的 thread/路径外壳都不进 `stdout`；`Feedback.stderr` 仍为空串（libtest 捕获不区分两条流）。`judge: compile` 不进入运行阶段，因此没有运行期输出。

还没有的项见下面「还没有的」一节。

## 上限与加固（02e）

**容器参数**（`src/driver.ts` 的 `docker create`，`src/driver.test.ts` 有对应断言与行为验证）：无网络、`--cap-drop=ALL`、只读根文件系统、只留 `/work`（512 MiB tmpfs，必须 `exec`——cargo 要在 `/work/crate/target` 里跑测试二进制）与 `/tmp`（64 MiB tmpfs）可写；Docker 默认还会挂一块可写的 `/dev/shm`，这里显式设成只读（`--tmpfs /dev/shm:ro,size=64m`），所以「只有这两个可写区」才对它成立。另有 `--pids-limit=512`、`--memory=2g --memory-swap=2g`（无 swap）、`--oom-score-adj=500`、`--init`、`--user 10001:10001`。

**两段的预算**（`src/phaseRunner.ts` + `src/budgets.ts`）：墙钟来自请求的 `limits`（规格 30 s / 5 s）；CPU 20 s / 2 s 读容器 cgroup 的 `usage_usec` 增量；运行阶段内存 512 MiB 由 worker 在起 `cargo` 前用 `ulimit -v 524288`（地址空间，比 RSS 严）施加，编译阶段的 2 GiB 是容器整体的 `--memory`。到点先给整个进程组 `SIGTERM`，2 s 宽限期后 `SIGKILL`；被掐断的那一段返回 `timeout`，`diagnostics` / `tests` / 两段耗时按实际捕获保留。**预算优先于解析**：被掐断的输出不完整，不能按解析器的「读不出来」落 `test_error`。

**单流输出 256 KiB**：对 worker 收下的每条流（两段 `cargo` 的 stdout / stderr）各自按字节截断并置位 `truncated`；管道继续被读，免得子进程堵住。运行阶段的 stdout 走 `LibtestOutputText`（`libtestOutputLimitBytes`）：单次 Run 总保留量不超过 256 KiB（骨架 7/8、panic 合计 1/16、学员段体 1/16），显式 `MAX_HIDDEN_TESTS = 256` 条上限，且单条测试全名（含模块前缀，UTF-8 字节）不超过 `MAX_HIDDEN_TEST_NAME_BYTES = 128`。逐行保留 libtest 骨架（测试行、段标题、`successes:` / `failures:` 关闭行与名单、汇总行）；进入结果区后段体外不再接受新测试行或 `running N tests`，只有真正的空行算骨架空行，纯空白行按未知行丢弃并置截断。关闭行必须在段体结束后与完整名单及终止行一起确认且候选本身有字节预算，汇总行只有直到流尾仍无更多非空内容才算真实；段体/panic 正文里的裸汇总行与伪造已知测试名标题、关闭块不消耗骨架预算、不重置 panic 预算，段体外延迟的汇总行若后面还有非空内容也丢弃。学员段体跨条测试共享段体预算，失败测试 panic 正文按失败条数分摊 panic 预算，超限保留已到正文并加「已截断」标记；未结束的超长行按字节切块，缓冲有界。超出只丢段体/panic 尾并置 `truncated.stdout`，不丢后续测试的 panic 或汇总行。解析后 `Feedback.stdout` 里的学员测试输出再按 UTF-8 字节裁到 256 KiB 以内；`Feedback.stderr` 仍为空串。编译阶段截断后若解析不出 `build-finished`，按 02b 的规矩是 `test_error`（输出不完整不猜判定）；若汇总行恰好落在保留的前缀里，仍可正常判 `ok` / `compile_error`（`truncated` 照样置位）。

## 解析缝为什么能信

输入不是手写的，是 [`fixtures/executor/`](../../fixtures/executor/) 里在工具链镜像中录下的真输出。**四份**真输出覆盖三种真结局：编译失败 → `compile_error`、编译成功（`build-finished success:true`）→ `passed`、测试失败 → `test_failed`；另有三份由真输出派生的事故形状对应 `test_error`。

读不出来就归 `test_error`，**不猜**一个判定出来：汇总行与逐条行对不上、半行、缺汇总行、退出码与判定矛盾、出现未收录的诊断级别或事件种类——全都落成 `test_error`。理由写在 [`docs/spec.md`](../../docs/spec.md) §5.2：把 `test_error` 混成 `test_failed`，学员会为自己写对的代码道歉。

代价是工具链升级会**红**，不会静默走偏。这正是要求的：工具链被 ADR 0005 钉死，形状变了就该有人看一眼。

协议缝同理：它对着**真容器、真编译器**跑，因为这层的行为就是风险本体（规格「协议缝（主）」）。契约只有一条——行协议，所以测试也只断言线上看得见的东西。

**`Diagnostic` 允许没有行列。** 链接失败、`aborting due to previous error` 这类诊断说的就是这段程序，只是没有位置可指；丢掉它等于让学员看不到失败原因，所以 `code` 与 `spans` 可以为空。唯一的例外是 `failure-note`（「用 `rustc --explain` 看更多」那条收尾提示）：它说的是这条错误本身，不针对学员写的哪一行，不算一条 **Diagnostic**。

## 命令

```sh
pnpm test        # 解析缝（含注入与名字收回）+ 行协议编解码：不需要容器、不需要编译器
pnpm typecheck
pnpm build       # 协议缝要用：容器里跑的是 dist/，不是源码
```

`pnpm test` 里的 `src/driver.test.ts` 是**协议缝**：它要 Linux 上的 Docker 与工具链镜像，跑起来会起容器、真编一次、真跑一次测试（注入的模块）。docker daemon 不在、或镜像还没构建的时候，这组用例**跳过并打印原因**（GitHub 托管的 runner 就是这种情况），不会静默通过；解析缝与行协议测试照常跑。镜像一次构建：

```sh
sh docs/setup/smoke-rust.sh     # 在 WSL 原生盘上跑，见该脚本头注释
```

演示（在仓库根目录跑，输出是一份 **Feedback** JSON）：

```sh
pnpm --filter @code-learn/executor demo compile ../../fixtures/executor/compile-error.cargo-test-no-run.jsonl
pnpm --filter @code-learn/executor demo run ../../fixtures/executor/tests-failed.cargo-test.txt
pnpm build
pnpm --filter @code-learn/executor demo sandbox ../../fixtures/executor/cases/compile-error/main.rs
```

前两条只有输出、没有耗时，所以 `compileMs` 是占位 `0`（`runMs` 是 `null`）——那是提示，不是测量值。第三条走真容器，`compileMs` 是真测出来的。实测数字在 02f。

## 还没有的

- **Test Label** 与 **Exercise** 的对应（06）：执行器按测试函数名报出判定，标签由题库那边配。
