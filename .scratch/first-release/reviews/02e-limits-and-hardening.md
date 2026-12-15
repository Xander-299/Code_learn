# 02e-limits-and-hardening 审查报告（第 1 轮）

Status: ready-for-human
固定点: `75832eafd6ee614ed83c317df8854ffa27491e0e`（HEAD；本次交付**未提交**，是工作树，与 02b/02c/02d 同一未提交批）
审查日期: 2026-12-15
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec（workbuddy-own/minimax-m4）
审查范围: 本张交付：`packages/executor/src/` 的 `budgets.ts`（新）、`phaseRunner.ts`（新）、`phaseRunner.test.ts`（新）、`workerBundle.ts`（新）、`workerBundle.test.ts`（新）、`protocol.ts`（含 `worker` 消息）、`protocol.test.ts`、`worker.ts`、`driver.ts`、`driver.test.ts`、`parseCompile.ts` / `parseLibtest.ts`（status 联合类型加 `timeout`）、`buildFeedback.ts` / `buildFeedback.test.ts`；`packages/executor/README.md`；`infra/executor-image/README.md`、`infra/executor-image/Dockerfile`（注释）；`docs/spec.md` §6.4 那一句；`docs/setup/executor-prerequisites.md` 第 5 步那一句；`docs/setup/smoke-rust.sh` 第 8 段注释；`fixtures/executor/README.md` 两处；工单本身
未纳入: 02b / 02c / 02d 已审过的交付（`parseCompile` / `parseLibtest` 的解析逻辑、`buildFeedback` 的两段合成、`hiddenTests.ts`、驱动层的会话与行协议主体等；同一工作树里它们仍是未提交改动）；`AGENTS.md`、`README.md`、`docs/agents/`、`docs/file-layout.md`、`eslint.config.js`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`fixtures/executor/record.sh` 等上一批的改动；`.scratch/executor-contract/spec.md` 只读引用

结论: **通过（第 3 轮）** —— 第 1 轮必修 4 项（全部来自规格轴）已修复核；判据 11 项全部处置（7 已修 + 4 接受）

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是「看起来不对但需要判断」，不阻塞交付，但每一条都要有处置。
> 流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/agents/` 下的规则、`docs/file-layout.md`、`docs/adr/`（执行器相关的是 0002 / 0005 / 0007 / 0009），以及本批交付的文件。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、本工单、`.scratch/executor-contract/spec.md` 的「形态与边界」「资源上限」「沙箱加固（不可协商）」；引到的 ADR：0002 / 0005 / 0006 / 0007 / 0009。
3. 两个轴都是只读：只把发现作为最终回答交回，不修改仓库里的任何文件。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 规格 | `phaseRunner.ts:15-16`、`:136-137`、`:164`；`worker.ts:222`；`driver.ts:340` | 规格「资源上限」：「超时先 `SIGTERM`，宽限期后 `SIGKILL`，返回 `timeout` 并保留已捕获的输出」；User Story 8：「我想让超时返回一个明确的状态而不是挂住，以便调用方**永远在有限时间内拿到答复**」。实现把结果挂在 `child.on('close')` 上，而 `close` 要等**所有 stdio 管道关闭**；只要有一个逃出进程组（`setsid`）的后代还攥着管道，`SIGTERM`/`SIGKILL` 发的是 `-pid` 进程组、收不到它，`close` 永不触发。`phaseRunner.ts:15` 的注释「超时以后仍把管道里剩下的数据读完再交回」正是这个等待。 | 到点后以 `exit` 事件（或宽限期满后的硬截止）收尾，而不是等 `close`；或收尾前 `child.stdout/stderr.destroy()`，或按 pids/cgroup 收整棵树。驱动层另加一道宿主侧总超时兜底。 | 新增协议缝用例：运行阶段 `setsid` 一个长命后代，断言整次 `runInSandbox` 在 `runMs + grace + 余量` 内返回 `timeout`（例如 < 12 s），且 `runMs` 落在预算量级。 | 已修 | 修法：`phaseRunner.ts` 直接子进程 `exit` 后最多再等 `PIPE_DRAIN_AFTER_EXIT_MS = 500` ms 就收尾（并 `destroy` 两条流）；新用例 `phaseRunner.test.ts`「后代攥着管道时，直接子进程退出后仍按时收尾」（502 ms）、`driver.test.ts`「运行阶段的后代用 setsid 逃出进程组并攥着管道：Run 仍按时收场」（passed，1566 ms）与「被预算掐掉时，逃出进程组的后代不能阻止 timeout 返回」（timeout，3056 ms）。回归：executor 91 passed（见文末修订回归）。 |
| R-02 | 规格 | `worker.ts:143-146` | 同上「返回 `timeout` 并**保留已捕获的输出**」。编译阶段被预算掐掉时，代码把结果写死成 `{ status: 'timeout', diagnostics: [], errorReason: null }`——**已捕获的 JSON 流整段丢弃**。工单「人的处置」洞 2 写的是「超时返回 `timeout`，**Diagnostic** / `tests` / 两段耗时**照实保留**」，这是把决定说成已实现而实际没做到：运行阶段超时保留编译诊断，编译阶段超时一条都不保留。 | 被掐断时仍从已捕获的前缀里取**完整**的 JSON 行还原 `Diagnostic`（遇半行即停），`status` 仍由预算优先落 `timeout`。 | 协议缝用例：能产生大量警告且编译耗时超过预算的源码，断言 `status: timeout` 且 `diagnostics.length > 0`。 | 已修 | 修法：`parseCompile.ts` 新增 `readCompileDiagnosticsPrefix`（只读完整行、遇到读不出来的行就停、不要求 `build-finished`），worker 编译超时分支改用它；新增 `parseCompile.test.ts` 3 条，`driver.test.ts`「编译阶段超过预算…」改为 `compileMs: 250` + 3000 warnings 并断言 `diagnostics.length > 0`。实测 250 ms 预算下探针读到 185 条已完整到达的诊断；回归 executor 91 passed。 |
| R-03 | 规格 | `worker.ts:222-229` | 同上「保留已捕获的输出」。运行阶段被掐断时同样硬编码 `tests: []`，运行阶段已捕获的内容**一条都不进响应**。工单洞 2 处置 (a) 原文含「`tests` … 照实保留」。 | 二选一：(a) 从已捕获前缀里取**完整**的 `test … ok|FAILED` 行填 `tests`（`status` 仍 `timeout`）；(b) 若确实要「超时即空 `tests`」，把工单第 130 行的措辞改成实际行为并说明理由——不能既声称保留又不做。 | 协议缝用例：「第一条通过 + 第二条死循环」断言 `status: timeout` 且 `tests` 含那条已通过的（或工单措辞已改正且理由指向规格）。 | 已修 | 修法：`parseLibtest.ts` 新增 `readCompletedTestLines`（只读 `running N tests` 之后连续的完整 `test … ok|FAILED` 行），worker 运行超时分支取回并收回测试函数名；新增 `parseLibtest.test.ts` 2 条与 `driver.test.ts`「运行阶段被掐掉时保留已完成的那条测试」（timeout、`tests` 含 `a_passes`）。回归 executor 91 passed。 |
| R-04 | 规格 | `budgets.ts:12`；工单 `:16`、`:193` | 工单「What to build」：「**每一条都要有能复跑的验证**——代码里写了这个 flag 不算证明」；验收第 7 条：「每条上限都有可复跑的验证（一条命令或一个测试）」。编译阶段 CPU 20 s 目前**没有任何可复跑验证**：既没有实跑（工单自述「没有另做 20 s 的实跑」），也没有任何测试钉住这个常量——`grep COMPILE_CPU_MS` 只命中 `budgets.ts` 与 `worker.ts`；对照之下墙钟 30 s/5 s 由 `protocol.test.ts:111` 钉住、256 KiB 与运行 2 s CPU 有行为用例。 | 加一条 `budgets.test.ts`（或并入 `protocol.test.ts`）钉住 `COMPILE_CPU_MS === 20_000`、`RUN_CPU_MS === 2_000`、`OUTPUT_LIMIT_BYTES === 256*1024`、`RUN_MEMORY_LIMIT_KIB === 512*1024`；与 `DEFAULT_LIMITS` 的既有做法一致。 | `pnpm --filter @code-learn/executor test` 里出现钉住这四个规格值的用例，且把 `COMPILE_CPU_MS` 改成别的值会红。 | 已修 | 修法：新增 `budgets.test.ts`（1 条）钉住这五个常量（含 `TERM_GRACE_MS`）；回归 executor 91 passed。 |

## 判据项

标准轴（J-01–J-03）与规格轴（J-04–J-08）各自独立编号，处置由人定。

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `worker.ts:145` | 编译阶段被预算掐掉时 `compileOutcome = { status: 'timeout', diagnostics: [], errorReason: null }`——被掐断前已捕获的诊断被丢弃。规格说「返回 `timeout` 并**保留已捕获的输出**」。运行阶段超时确实保留了编译阶段的诊断，但编译阶段自身的超时把 `diagnostics` 硬置为空数组，且没有任何测试覆盖这个场景。截断的 JSON 流确实不能整体解析（会落 `test_error`），但流中已完整的 diagnostic 事件行理论上可以单独提取。 | 要么在超时路径上尝试对已收到的完整行提取诊断，要么在工单 Comments 的偏离清单里点名「编译阶段超时不保留部分诊断、理由是截断流不解析」并写清选择。 | 已修 | 人批「已修（随 R-02 落地）」；R-02 已按提取完整诊断修，`driver.test.ts` 编译超时用例断言 `diagnostics.length > 0` |
| J-02 | 标准 | `worker.ts:159-161` | 注释写「编译没成功就停在 compile_error」，但 `compileOutcome.status` 现在也可以是 `timeout`（02e 加的）。注释措辞还停留在 02e 之前的样子，读它的人会以为只有 `compile_error` 这一种「没成功」。 | 注释改为「编译没成功（`compile_error` 或 `timeout`）就停在这里：运行阶段一次都不调用」。 | 已修 | 人批「已修（改注释）」；`src/worker.ts` 注释已改为「编译没成功（`compile_error` 或 `timeout`）就停在这里」 |
| J-03 | 标准 | `phaseRunner.ts:50-58` | `readCgroupCpuUsec()` 读不到 `/sys/fs/cgroup/cpu.stat` 时静默返回 null，CPU 预算就不施加——行为正确（只降级到墙钟），但**没人知道它降级了**。当前镜像里 cgroup v2 一定有这个文件（测试验证过），但将来跑在 cgroup v1 或别的环境里，CPU 预算会无声消失。 | 至少在 `worker.ts` 启动时探一次并写一行 stderr 日志（「CPU 预算不可用，只按墙钟收」），让运维看得见降级；或在工单偏离清单里点名这个前提。 | 已修 | 人批「已修（启动时探测并写 stderr 日志）」；`worker.ts` 启动时 `readCgroupCpuUsec()` 为 null 就写「CPU 预算不可用：读不到 /sys/fs/cgroup/cpu.stat，只按墙钟收」 |
| J-04 | 规格 | `driver.ts:40-41`、`:188-191`；`driver.test.ts:462-465`；工单 `:14`、`:198` | 工单与测试都声称「只有 `/work` 与 `/tmp` 可写」（`Tmpfs` 恰为这两项）。实测容器里 **`/dev/shm` 也可写**（Docker 默认 64 MiB tmpfs，不在 `HostConfig.Tmpfs` 里，所以那条断言管不到它）。规格「沙箱加固（不可协商）」：「根文件系统只读，**只有**构建目录与临时目录可写且有配额」。`/dev/shm` 算不算「临时目录」需要判断，但它确实没被声明。 | 二选一：把它声明进可写集合（文档 + 断言 `ShmSize`/挂载），或显式收掉（只读挂载）。无论哪种，让「只有这两个可写」这句话为真。 | 已修 | 人批「已修：/dev/shm 设为只读」；`driver.ts` 加 `SHM_TMPFS = '/dev/shm:ro,size=64m'`，`driver.test.ts` 的 `Tmpfs` 断言含只读 `/dev/shm` 并新增 `dev_shm_is_read_only` 行为断言；README 同步 |
| J-05 | 规格 | `phaseRunner.ts:51-59`、`:141-151` | `readCgroupCpuUsec()` 读不到 `/sys/fs/cgroup/cpu.stat` 时返回 `null`，CPU 预算**静默不施加**，只留墙钟。规格表把 CPU 20 s / 2 s 列为硬上限。当前镜像里是 cgroup v2、读得到，所以现在不成立；但降级没有任何日志或标记。 | 读不到时往 stderr 写一行（worker 日志会被驱动收走），或让该段直接落 `test_error` 而非悄悄放行。 | 已修 | 同 J-03：`worker.ts` 启动时探测并写 stderr 日志（人批「已修（启动时探测并写 stderr 日志）」） |
| J-06 | 规格 | `phaseRunner.ts:141-151`；工单 `:226` | CPU 预算量的是**整个容器 cgroup** 的 `usage_usec` 增量，含 worker 自身与同容器其它开销（工单偏离第 6 条已点名）。运行阶段 2 s 预算因此可能被 worker 自身的 CPU 吃掉一部分。 | 已点名，接受即可；若要更准，可改为读子 cgroup 或 `RLIMIT_CPU`（本机无子层，需另议）。 | 接受 | 人批「接受（已在偏离第 6 条点名）」 |
| J-07 | 规格 | `worker.ts:141-152`；工单 `:229` | 工单偏离第 9 条说「编译阶段输出超过 256 KiB 会被截断，按 02b 的规矩落 `test_error`」——这只在 `build-finished` 落在 256 KiB 之外时成立；若汇总行落在保留的前缀里，`parseCompileOutput` 会照常判 `ok`/`compile_error`，`status` 就不是 `test_error`（`truncated` 仍置位）。**未实测**，属静态推断。 | 把措辞改成「截断后解析不出 `build-finished` 时落 `test_error`」，或补一条用例把这条边界钉住。 | 已修 | 人批「已修（把措辞改准）」；工单偏离第 9 条与 `packages/executor/README.md` 已改成「截断后若解析不出 `build-finished` → `test_error`；汇总行落在保留前缀里仍可判 `ok`/`compile_error`（`truncated` 置位）」 |
| J-08 | 规格 | `protocol.ts:129-145` vs `driver.ts:58-98` | 行协议多出的 `worker` 消息在 `protocol.ts` 里有正式读取器 `readWorkerMessage`（并有测试），但真正在容器里读这条消息的是 bootstrap 里手写的 `JSON.parse` + 字段判断，两套判据。规格「协议」一节只列了 `run` / `result` / `ready`（工单偏离第 1 条已点名，人的决定是 (iii)）。 | 接受（人的决定 + 已点名）；但可以让 bootstrap 与 `readWorkerMessage` 的判据一致，或在工单里注明「容器侧不 import 协议模块」的理由。 | 接受 | 人批「接受（在工单写明容器侧不 import 协议模块的理由）」；理由已写进工单偏离第 1 条：bootstrap 必须在 `worker.js` 落地之前运行，协议模块也还在那条消息里 |
| N-01 | 标准 | `parseLibtest.ts:114-132` | `readCompletedTestLines` 先找 `running N tests` 头行才开始收测试行；若输出恰被截断/掐断在**头行本身**（无换行被丢，或 256 KiB 窗口不含头行），即使已有完成的测试行也全部返回空。运行超时的 `tests` 因此可能比实际完成的少。范围极窄（头行是首行，只有 stdout 被截断到丢弃头行才触发），不阻塞。 | 可在工单「发现但没动的」点名一句，或让该函数在找不到头行但存在完整 `test … ok` 行时退化为按行收——留给人定。 | 接受 | 人批「接受（在工单「发现但没动的」点名）」；已写进修订后工单「发现但没动的」第 5 条 |
| J-09 | 规格 | `phaseRunner.ts:185-200`（`PIPE_DRAIN_AFTER_EXIT_MS = 500`） | 规格「资源上限」：「返回 `timeout` 并**保留已捕获的输出**」。R-01 的收尾改成「`exit` 后最多再等 500 ms 就 `destroy` 两条流」，因此在「后代攥着管道」这一类场景下，**管道里尚未读完的已捕获输出会被硬性丢掉**，而不是保留。现有用例证明的是「按时收场」（`driver.test.ts:621-651` 断言 `passed`/`timeout` 与耗时），没有一条断言「后代攥着管道时，exit 前已写出的输出仍在结果里」——所以这一侧没有被钉住。 | 接受现状（500 ms 对 ≤256 KiB 的本地管道足够，且这是「有限时间内拿到答复」的必要取舍）**或**补一条用例：子进程 `printf` 一段可辨识内容后 `exit 0`、同时留一个 `setsid` 长命后代攥着管道，断言 `result.stdout` 仍含那段内容（断言能红：把 drain 改成 `destroy` 且不排空即红）。 | 已修 | 人批「已修（补一条断言 stdout 内容的用例）」；`phaseRunner.test.ts` 新增「exit 前写出的内容仍保留：后代攥着管道也一样」；工单偏离清单新增第 14 条点名 500 ms 排空窗口的取舍 |
| J-10 | 标准 | `phaseRunner.test.ts:110-121` | 新内容用例的 `printf` 前置于后台化之前完成，数据在 `exit` 事件前已到达管道读端；因此「删掉排空窗口、exit 即收尾」这一最直接的回归不会让它变红；断言内容这一步是真的，但红条件比第 2 轮 J-09 建议的窄。行为本身正确，不阻塞。 | 用例改成后台延迟写 + 立即 exit，或接受并注明红条件。 | 接受 | 人批「接受（在工单注明红条件）」；已写进工单「发现但没动的」第 6 条 |

## 已核对成立（下一轮不要重做）

- **标准轴：全部测试在 WSL 原生盘跑通**：`pnpm --filter @code-learn/executor test` → 81 tests / 8 files 全绿（29.85 s）；`pnpm lint` 与 `pnpm typecheck`（三个包）均 exit 0。协议缝 17 条对着真容器、真编译器跑过，包括容器加固参数、沙箱里逐条行为验证（CapEff 全 0、无网络、只读根、pids/memory/OOM）、截断、超时、CPU 预算、fork 炸弹后恢复。
- **标准轴：文件落点合规**（`docs/file-layout.md`）：五个新文件全部在 `packages/executor/src/`，测试文件在被测代码旁边用 `*.test.ts` 后缀；`README.md` 的文件表已更新列入全部新文件；无根级散落、无多余目录。
- **标准轴：ADR 合规**：`DEFAULT_RUNTIME = 'runc'`（ADR 0009 local 档）；无宿主目录挂进沙箱（只用 tmpfs，`driver.ts` 无 `-v` 参数）；`--user 10001:10001` 对齐镜像的 runner uid（ADR 0002 / 规格非 root）；工具链版本取自容器内 `rustc --version`，不写死（ADR 0005）。
- **标准轴：规格「资源上限」的数字全部对上**：`budgets.ts` 的 `COMPILE_CPU_MS=20_000`、`RUN_CPU_MS=2_000`、`RUN_MEMORY_LIMIT_KIB=512*1024`、`OUTPUT_LIMIT_BYTES=256*1024`、`TERM_GRACE_MS=2_000`；`protocol.ts` 的 `DEFAULT_LIMITS={30_000, 5_000}`；`driver.ts` 的 `CONTAINER_PIDS_LIMIT=512`、`CONTAINER_MEMORY_BYTES=2*1024^3`、`CONTAINER_OOM_SCORE_ADJ=500`——每一项与 `.scratch/executor-contract/spec.md` 的表及 `docs/spec.md` §6.3 一一对应。
- **标准轴：GLOSSARY 术语使用正确**：代码、注释与 README 全程用 **Run**、**Feedback**、**Diagnostic**、**Hidden Test**、**Execution Sandbox**、**Learner**，未漂移到 avoid 列的近义词。
- **标准轴：worker 进容器的机制三处一致**：`packages/executor/README.md`、`infra/executor-image/README.md`、`driver.ts` 注释三处都描述「`dist/` 作为第一条 stdin 消息、bootstrap 解到 `/tmp/executor`、`node -e` 起 worker.js」，且各自只写自己读者需要的部分，没有同一段事实的完整复制。
- **标准轴：工单 Comments 记录了三个洞的停手问人、人的处置、实施细节、偏离点名与「发现但没动的」**——符合 `docs/agents/ticket-kickoff.md` 第 3 条与 `code-review-loop.md` 的证据规则。
- **规格轴：构建与测试**：`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 `exit=0`；executor 81 条全绿（协议缝 17 条逐条通过，耗时与工单自述同量级）。WSL 副本与 Windows 源逐文件 md5 一致（7 个关键文件全 `same`）。
- **规格轴：规格常量逐条对上**：`DEFAULT_LIMITS` 30 s / 5 s（`protocol.ts:41`，有测试钉住）；`OUTPUT_LIMIT_BYTES = 256 * 1024`；`COMPILE_CPU_MS = 20_000` / `RUN_CPU_MS = 2_000`；`RUN_MEMORY_LIMIT_KIB = 512 * 1024` 且真的以 `ulimit -v 524288` 施加（`worker.ts:67`）；宽限期 2 s。
- **规格轴：沙箱加固参数齐全**（`driver.ts:178-208`）：`--network=none`、`--cap-drop=ALL`、`--runtime runc`（ADR 0009 的 `local` 档）、`--init`、`--read-only`、`--tmpfs /work`（带 `exec`）与 `/tmp`、`--pids-limit 512`、`--memory = --memory-swap = 2 GiB`、`--oom-score-adj 500`、`--user 10001:10001`；`driver.test.ts` 的 inspect 断言与容器内行为断言都通过。
- **规格轴：只读根 / 可写区**：审查者独立复跑同参数容器——`touch /nope` → `Read-only file system`，`/sys` 只读，`/dev` 拒写，`/work`、`/tmp` 可写（`/dev/shm` 见 J-04）。
- **规格轴：TERM → 宽限 → KILL、按字节截断（恰到上限不置位）、两条流各自独立、spawn 失败不抛异常**：`phaseRunner.test.ts` 6 条全绿。
- **规格轴：超时优先于解析**：编译/运行被预算掐掉都落 `timeout` 而非 `test_error`（`buildFeedback.ts:56-62`，探针实测 `status: timeout`）。
- **规格轴：运行阶段超时保留编译诊断**：`SLEEP_LOOP` 用例 + 审查者 `run-partial` 探针（`diagnostics: 1`）都成立。
- **规格轴：无限打印**：`File::from_raw_fd(1)` 灌满 → `truncated.stdout: true` + `timeout`，`Feedback.stdout` 仍为空串（洞 1 决定 A 如实落地）。
- **规格轴：fork 炸弹后紧接着的正常 Run 通过**（3478 ms）。
- **规格轴：worker 投送改为第一条 stdin 消息**（洞 3 决定 (iii)）实现与文档一致：bootstrap 手动读一行、`unshift` 余下字节、写到 `/tmp/executor`；`docker cp` 已从驱动层移除。
- **规格轴：工单 13 条自述偏离逐条在代码/文档里找得到**（`MAX_OUTPUT_BYTES` 已不在 `worker.ts`；`docs/spec.md` §6.4 已改成「构建目录（`/work`）与 `/tmp`」）。注：`git diff docs/spec.md` 有**两行**变化，另一行是 §6.2 第 3 步（02d 的 R-01 修复），与本张无关，工单「只改了 §6.4 那一句」的说法在划界后成立。

## 第 1 轮修订记录（实现者，2026-12-15）

工单 `Status:` 已从 `changes-requested` 改回 `in-review`，请下一轮复核。

- **R-01**：`phaseRunner.ts` 在直接子进程 `exit` 后最多再等 500 ms 就收尾（`PIPE_DRAIN_AFTER_EXIT_MS`），不再等 `close`，并在收尾时销毁两条流；新用例 `phaseRunner.test.ts`「后代攥着管道时，直接子进程退出后仍按时收尾（不等 close）」、`driver.test.ts`「运行阶段的后代用 setsid 逃出进程组并攥着管道：Run 仍按时收场」与「被预算掐掉时，逃出进程组的后代不能阻止 timeout 返回」。
- **R-02**：`parseCompile.ts` 新增 `readCompileDiagnosticsPrefix`（完整行、遇坏行停、不要求 `build-finished`），worker 编译超时分支用它；`parseCompile.test.ts` 新增 3 条；`driver.test.ts` 编译超时用例改为 `compileMs: 250` + 3000 warnings 并断言 `diagnostics.length > 0`。
- **R-03**：`parseLibtest.ts` 新增 `readCompletedTestLines`（只取完整 `test … ok|FAILED` 行），worker 运行超时分支取回并经 `readHiddenTestResults` 收回测试函数名；`parseLibtest.test.ts` 新增 2 条；`driver.test.ts` 新增「运行阶段被掐掉时保留已完成的那条测试」。
- **R-04**：新增 `budgets.test.ts`（1 条）钉住 `COMPILE_CPU_MS` / `RUN_CPU_MS` / `RUN_MEMORY_LIMIT_KIB` / `OUTPUT_LIMIT_BYTES` / `TERM_GRACE_MS`。
- **判据处置**（按人 2026-12-15 的批示）：J-01 / J-02 / J-03 / J-04 / J-05 / J-07 已修，J-06 / J-08 接受；逐条证据已回填上表与工单「第 1 轮审查后的修订」。
- **回归**（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`；`pnpm test` 合计 **102 条通过**（executor 91 / server 2 / web 9）；driver 协议缝 **20** 条全绿（含 `/dev/shm` 只读、setsid 两条、保留已完成 test 一条）。新的 `dev_shm_is_read_only` 行为断言通过了 `--tmpfs /dev/shm:ro,size=64m` 的容器。J-03/J-05 的启动 stderr 日志在 `worker.ts`（读不到 `cpu.stat` 时打印）。

## 第 2 轮复核（审查者 reviewer-standards-r2 / reviewer-spec-r2，2026-12-15）

结论：**两轴均通过，必修 0 项**。R-01–R-04 逐条复核证据成立（`phaseRunner` 的 exit 排空、`readCompileDiagnosticsPrefix`、`readCompletedTestLines`、`budgets.test.ts`）；J-01–J-08 的「已修」逐条复核成立、「接受」只确认处置已回填。回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`，executor 91 条（driver 20 条协议缝）全绿；直接引用方（`cli.ts` / `buildFeedback.ts` / `hiddenTests.ts` / 各测试）都在绿灯里。

**本轮新判据 2 条**：

- **N-01（标准轴）**：`readCompletedTestLines` 依赖 `running N tests` 头行；头行被截断时已完成的测试行会被忽略。处置：人批「接受（在工单「发现但没动的」点名）」，已写进工单第 5 条。
- **J-09（规格轴）**：exit 后 500 ms 排空窗口之外、仍挂在管道里的已捕获输出不保证保留；现有用例只断状态与耗时，没断内容。处置：人批「已修（补一条断言 stdout 内容的用例）」，`phaseRunner.test.ts` 新增「exit 前写出的内容仍保留：后代攥着管道也一样」；工单偏离第 14 条点名 500 ms 窗口的取舍。

第 2 轮回归后又补了 J-09 的用例，最终回归 `pnpm test` 为 **103 条**（executor **92** / server 2 / web 9），`phaseRunner.test.ts` 8 条。待第 3 轮复核 N-01 / J-09 的处置。

## 第 3 轮复核（审查者 reviewer-standards-r3 / reviewer-spec-r3，2026-12-15）

结论：**两轴均通过，必修 0 项，本轮无新必修**。N-01（接受 / 已点名）与 J-09（已修 / 内容断言成立，偏离第 14 条已回填）闭环成立；R-01–R-04 无回退。回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`，合计 **103 条通过**（executor 92 / server 2 / web 9；`phaseRunner.test.ts` 8 条、driver 协议缝 20 条全绿）。

标准轴本轮提出 1 条新判据 **J-10**（J-09 的内容用例红条件偏窄：`printf marker` 在 exit 前已进管道，删掉排空窗口不会红；要覆盖需后台延迟写 + 立即 exit 的竞速用例），人批「接受（在工单注明红条件）」；已写进工单「发现但没动的」第 6 条，无代码变更。

## 复核清单（给下一轮）

- [ ] R-01：新增 `setsid` 长命后代的协议缝用例，整次调用必须在 `runMs + grace + 余量` 内拿到 `timeout`；顺带确认 `runMs` 不再被拖到后代寿命那么长。
- [ ] R-02：编译超时用例断言 `diagnostics.length > 0`（前提是预算设在 cargo 已吐出行之后）。
- [ ] R-03：「第一条通过 + 第二条死循环」用例断言 `tests` 的处置与工单措辞一致。
- [ ] R-04：`budgets` 常量钉住的用例存在，且改 `COMPILE_CPU_MS` 会红。
- [ ] 回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm --filter @code-learn/executor test`（全仓 `pnpm test` 本轮审查者未跑，server/web 两条留给下一轮）。
- [ ] J-01–J-08 每条有人的处置并回填（无人批「已修」的不要动）。
- [ ] 回归面：`phaseRunner.ts` / `worker.ts` 的直接引用方——`driver.test.ts` 与 `buildFeedback.test.ts`。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | reviewer-standards / reviewer-spec | 4（R-01–R-04，均为规格轴） | 8（标准 3 + 规格 5） | 不通过 |
| 2 | 2026-12-15 | reviewer-standards-r2 / reviewer-spec-r2 | 0 | 原 8 条复核通过；新增 2（N-01、J-09，后均处置） | 通过 |
| 3 | 2026-12-15 | reviewer-standards-r3 / reviewer-spec-r3 | 0 | 新增 1（J-10，接受）；N-01/J-09 复核成立 | 通过 |
