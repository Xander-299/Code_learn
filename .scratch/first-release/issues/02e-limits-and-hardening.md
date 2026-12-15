# 02e: 上限与加固的证明

**What to build:** 让执行器在失控与恶意输入下仍然有界：编译 30 秒、运行 5 秒的墙钟上限（先 TERM 后 KILL，返回 `timeout` 并保留已捕获的输出），单流 256 KiB 截断并置位 `truncated`，容器无网络、cap 全丢、根文件系统只读且只有构建目录可写，pids 与内存有上限，OOM 偏向杀沙箱而不是宿主。**每一条都要有能复跑的验证**——代码里写了这个 flag 不算证明。

**规格：** [executor-contract/spec.md](../../executor-contract/spec.md) —— 「资源上限」「沙箱加固（不可协商）」两节。

**Blocked by:** 02d

**Status:** ready-for-human

- [x] 死循环 → `timeout`，且先前捕获到的输出仍在响应里 —— `src/driver.test.ts` 的「死循环 → timeout：运行阶段墙钟到点，编译阶段已捕获的诊断仍在响应里」：默认 5 s 运行墙钟到点判 `timeout`，断言 `diagnostics` 里仍有编译阶段的 `unused variable` warning、`runMs` 在 4–10 s；「运行阶段被掐掉时保留已完成的那条测试」另断言已经完成的 `tests` 也在响应里。按洞 2 的处置 (a)，运行阶段不暴露学员 stdout（02d 偏离第 4 条），保留的是已捕获的 **Diagnostic** / `tests` / 两段耗时。实跑 5973 ms。
- [x] 编译阶段超过 30 秒 → `timeout`，不是让调用方干等 —— 默认 30 s / 5 s 由 `src/protocol.test.ts`「默认墙钟预算就是规格的 30 s / 5 s」钉住；`src/driver.test.ts` 的「编译阶段超过预算 → timeout，不干等」用自定义 `compileMs: 250` 走同一代码路径，断言 `status: timeout`、`runMs: null`、`diagnostics.length > 0`（已捕获的诊断保留）、`compileMs >= 250`、整次调用 < 15 s。实跑 1075 ms。
- [x] 无限打印 → 单流截断到 256 KiB，`truncated` 置位 —— 编译阶段：3000 条 unused-variable 警告（cargo stdout 数 MB）→「编译阶段的输出超过 256 KiB → 单流截断并置位 truncated.stdout」，断言 `truncated.stdout true`、`truncated.stderr false`、`status test_error`（02b：解析不出 `build-finished` 就不猜判定）；运行阶段：`File::from_raw_fd(1)` 无限打印 →「运行阶段的流被无限打印灌满 → truncated.stdout 置位，墙钟到点判 timeout」。字节边界由 `src/phaseRunner.test.ts` 的「两条流各自按字节截断，恰好到上限不算截断」钉住。按洞 1 的处置 (A)，运行阶段 **Feedback**.stdout 仍为空串（02d 不变）。
- [x] 容器根文件系统只读，只有构建目录与临时目录可写；往根上写会失败 —— 行为：「沙箱里逐条验证：根只读、/work 与 /tmp 可写、/dev/shm 只读、…」里的 `root_is_read_only`（`std::fs::write("/nope")` 返回 Err）、`work_and_tmp_are_writable`（`/work/crate/probe.txt`、`/tmp/probe.txt` 都写成功）与 `dev_shm_is_read_only`（Docker 默认那块 `/dev/shm` 被显式设为只读）；容器参数：「容器加固参数：…」断言 `HostConfig.ReadonlyRootfs = true`、`HostConfig.Tmpfs` 恰为只读的 `/dev/shm` 与 `/tmp`、`/work`。
- [x] 容器无网络、cap 全丢、pids 512、编译 2 GiB / 运行 512 MiB 内存上限、OOM 偏向杀沙箱 —— `src/driver.test.ts`「容器加固参数：…」断言 `NetworkMode=none`、`CapDrop` 含 `ALL`、`PidsLimit=512`、`Memory=MemorySwap=2147483648`、`OomScoreAdj=500`、`Init=true`；「沙箱里逐条验证：…」的 `capabilities_are_all_dropped`（`CapEff` 全 0）、`there_is_no_network`（`connect_timeout` 返回 Err）、`run_phase_limits_are_visible`（`/proc/self/limits` 的 Max address space = 536870912、`/sys/fs/cgroup/memory.max = 2147483648`、`pids.max = 512`、`/proc/self/oom_score_adj = 500`、900 MiB `Buffer.alloc` 不成功）、`pids_limit_is_enforced`（1024 次 spawn 之内撞上 pids 上限）。
- [x] 每条上限都有可复跑的验证（一条命令或一个测试），并记录实际观察到的行为 —— 一条命令 `pnpm --filter @code-learn/executor test`（全仓 `pnpm test`）里的「怎么验证的」测试表；每个上限对应哪条测试见上面各条与 `## Comments` 的「实际观察到的行为」表。另 `src/phaseRunner.test.ts` 覆盖 TERM→宽限→KILL、按字节截断、CPU 预算与「后代攥着管道也能收尾」（CI 可跑），`src/driver.test.ts` 20 条协议缝用例对真容器、真编译器。
- [x] 一次 fork 炸弹或巨量输出之后，紧接着的一次正常 Run 仍然通过 —— `src/driver.test.ts`「一次 fork 炸弹之后，紧接着的一次正常 Run 仍然通过」：先 `runInSandbox` 跑 `FORK_BOMB_TESTS`（`runMs: 1500`，status `timeout`），紧接着 `COMPILES`（`tests: null`）→ `passed`。实跑 3540 ms。

## Comments

### 2026-12-15 开工前停手：三个洞要你定（实现者记录）

已读完 `AGENTS.md`、`GLOSSARY.md`、本工单、`executor-contract/spec.md` 的「资源上限」「沙箱加固（不可协商）」
「形态与边界」三节，以及 0002 / 0005 / 0006 / 0007 / 0009 与 02a–02d 的工单和审查报告。工单已认领
（`Status: claimed`），**代码一行未动**。按开工要求「规格有洞、或与 ADR 冲突，停下来写清楚并问」，下面三处
停下来等你定；每一处都附了在本机实测到的事实，所以不是空口问。

**已确认可行、等你放行就做的部分**（不需要你决策，只是让你知道卡住的不是这些）：无网络 / `--cap-drop=ALL`
/ 只读根文件系统 / 只留 `/work` 与 `/tmp` 两个带配额的 tmpfs / pids 512 / 容器内存 2 GiB /
`--oom-score-adj` 偏高 / 非 root——七条在本机 `runc` 上都验过行为（不是只验 flag）：往 `/` 写返回
`Read-only file system`、`CapEff` 五项全 0、`/sys/class/net` 只有 `lo`、`memory.max` 是 `2147483648`、
`pids.max` 是 `512`、`/proc/self/oom_score_adj` 是 `500`、fork 炸弹在 512 处撞墙（`pids.events` 的 `max`
计数 3）且容器外不留任何东西。

#### 洞 1（最重要）：验收第 3 条「无限打印 → 256 KiB 截断」在当前执行器形态下**没有承载它的那条流**
规格「资源上限」把「单流输出上限 256 KiB」同时写在编译与运行两列，`docs/spec.md` §6.3 同。但 02d 已经
（且经三轮审查）定下：运行阶段 **Feedback** 的 `stdout` / `stderr` 恒为空串，理由是 `cargo test` 的 stdout
是 libtest 的判定文本、不是学员程序说的话（02d 偏离第 4 条）。我在本机实测确认了它的后果：

| 学员写法 | 落到 `cargo` stdout/stderr 的字节 | 现在 **Feedback** 的 `stdout` |
|---|---|---|
| 通过的测试里 `println!` / `eprintln!` | 0（libtest 全部捕获并丢弃） | 空串 |
| 失败的测试里 `println!` | 进 `---- <名字> stdout ----` 段 → `tests[].panic` | 空串 |
| 绕过 libtest 直接写 fd 1（`File::from_raw_fd(1)`） | 67 MB 实测落到 cargo stdout | 仍然空串（02d 不透传） |

也就是说：**「无限打印」在当前形态下根本到不了 256 KiB 那一刀**，而加上 `--nocapture` 透传又会同时推翻
02d 偏离第 4 条与 `parseLibtest`（透传后学员的 `println!` 会插进 libtest 的骨架里，02b 正是靠「按结构读」
才顶住学员打出 `failures:` 这类行的）。所以这一条不是「实现一个截断」就行，它要么改 02d 的决定，要么
得由你重新定义「被截断的是哪条流」。

我的建议（等你点头）：截断**照规格字面**做在「worker 收下的每一条流」上——编译阶段 `cargo` 的 stdout 与
stderr、运行阶段同样两条流，各自 256 KiB 截断并置位 `truncated`。它不需要改 02d：编译阶段的截断标记本来
就有位置（`buildFeedback` 一直在合并两段标记，02b 为此专门留了用例）。代价是：**运行阶段**的无限打印仍然
到不了 `truncated`（因为那条流不进 **Feedback**），验收第 3 条只能由编译阶段的流来证明——而编译阶段的
`cargo` 输出是 rustc 的诊断流，不是「学员程序无限打印」。所以这条验收要么接受这个窄化，要么走下面的 (B)。

- **(A) 按上面对 `cargo` 的两条流做（推荐）**：不动 02d，验收第 3 条由编译阶段的流证明，工单里点名「运行
  阶段的无限打印在本形态下没有出口，留给 02f/07 或将来那条『跑程序』的路径」。
- **(B) 运行阶段加 `--nocapture`，把学员的 `println!` / `eprintln!` 真正作为 **Feedback** 的 `stdout` /
  `stderr`**：这样无限打印才真的被 256 KiB 砍到，但那要改 02d 的决定，并且要重新处理 libtest 骨架被学员
  输出污染的问题（02b 那套「按结构读」是按「段体里可以有任何行」设计的，但 `--nocapture` 下测试行本身
  会被插行，`parseTestLines` 会直接判 `test_error`）。
- **(C) 我认为不该选**：只在运行阶段加一个 256 KiB 的 `maxBuffer` 之类，声称「已截断」——那是把 02c/02d
  偏离里那条 8 MiB 自保换个数字，没有证明，也没有响应。

#### 洞 2：验收第 1 条「先前捕获到的输出仍在响应里」与 02d 的空 `stdout` 冲突

超时返回 `timeout` 并保留已捕获的输出（规格「资源上限」末句）。死循环发生在运行阶段时，**Feedback** 的
`stdout` / `stderr` 按 02d 是空串，所以「先前捕获到的输出仍在响应里」在运行阶段没有可看的东西——能看到的
只有 `compileMs` / `runMs`（`runMs` 会是那条 5 s 预算的数字）与 `tests`（运行被掐，libtest 没写汇总行，
解析器按 02b 的规矩落 `test_error` 而不是 `timeout`——**这里必须由本张改判成 `timeout`，否则验收第 1 条
的 `timeout` 根本不会出现**）。

编译阶段超时同理：cargo 被掐，JSON 流没有 `build-finished`，`parseCompileOutput` 会判 `test_error`。
所以本张必须让「被预算掐掉」优先于「解析不出来」。这一条我打算直接做（规格原话就是「返回 `timeout`」，
不涉及猜测），写在这里是为了让你知道它会覆盖 02b 的两条 `test_error` 路径。

**需要你定的是**：「先前捕获到的输出仍在响应里」在运行阶段指哪一条流？两种读法：(a) 死循环前已经产生的
**Diagnostic** / `tests` / 耗时这类已有字段都还在（运行阶段没有学员输出可留）；(b) 顺带把运行阶段
`cargo` 的 stderr（进度行）也透出来，那样运行阶段的 `stderr` 就不恒为空串了——与 02d 偏离第 4 条冲突。
建议 (a)，与 02d 一致；选 (b) 等于顺手改 02d。

#### 洞 3：验收第 5 条里的「编译 2 GiB / 运行 512 MiB」在一个容器里放不下，需要你定落法

容器只有一个，`--memory` 是整只容器的：设成 2 GiB 就管不住运行阶段，设成 512 MiB 编译阶段的 rustc 直接
死（本机实测：一份类型层膨胀的源码在 2 GiB 容器里 14 s 撞上 `oom_kill 1`、`SIGKILL`；而 512 MiB 容器
连 hello-world 的链接都过不去，`docs/spec.md` §6.3 也写着「2 GiB 是编译阶段的下限，不是宽裕值」）。

本机实测可行、也是我建议的落法：**容器 `--memory=2g --memory-swap=2g`（无 swap 可换页），运行阶段由
worker 用 `ulimit -v 524288`（512 MiB 地址空间）单独施加**。已验：一份 64 MiB 的正常测试在
`ulimit -v 512m` 下照常通过；一份申请 900 MiB 的测试在同一条限制下以 `memory allocation of 943718400
bytes failed` + `SIGABRT` 收场，**cgroup 的 `oom_kill` 计数是 0**（即运行阶段撞的是进程级上限，不是容器
OOM）。两段各有各的上限，行为可复跑。

需要你确认两点：

1. 「OOM 偏向杀沙箱」是否接受用 `--oom-score-adj=500` 实现（容器内 `/proc/self/oom_score_adj` 实测为 500，
   宿主进程默认 0）。**诚实说明**：在 WSL2 + cgroup v2 上，它只影响**宿主**内存紧张时内核挑谁；容器自己
   撞 `memory.max` 时走的是 cgroup OOM killer，与这个分数无关。我会把「偏杀沙箱」验到「分数确实是 500 且
   容器自己 OOM 时死的是容器里那个进程、宿主没事」这两条，不声称它验证了更多。
2. 容器设 2 GiB 后，运行阶段那条 512 MiB 是 `ulimit -v`（地址空间，非 RSS）——**地址空间上限会连带限制
   线程栈与 mmap**，比 RSS 严；要不要换成 cgroup 子层（本机 `/sys/fs/cgroup` 里没有可写子层，容器无特权，
   做不到）或保持 `ulimit -v`。建议保持 `ulimit -v`，并把这个差异点名写进工单。

#### 另外两处小的，一并问了

- **`--init`**：fork 炸弹在 `--init` 下收场干净（`pids.events max 3`，容器退出后 `docker ps -a` 为 0）。
  不加 `--init` 时 pids 上限照样生效，但僵尸进程要靠 worker 自己收。我打算加 `--init`（tini），并在工单里
  点名它是容器参数、不改镜像。
- **只读根文件系统下 worker 怎么进容器**：`--read-only` 之后 `docker cp` 被 daemon 拒绝
  （`Error response from daemon: container rootfs is marked read-only`），而且 `/tmp` 上一旦挂了 tmpfs，
  先 `cp` 再起的文件会被挂载盖掉（实测 `/tmp/executor` 消失）。02c 选 `docker cp` 的前提是根可写。可行的
  替代：worker 仍然走 stdin——**但 stdin 是行协议**，所以更实际的是把 `dist/`（实测 gzip+base64 后约
  37 KB）作为请求之前的**第一条消息**喂进去，或把 `/tmp/executor` 改到 `/work` 下再 `cp`（`/work` 是 tmpfs，
  同样有被盖的问题；先 `cp` 再 `start` 时 `/work` 的 tmpfs 会在 `start` 时才挂上，所以会被盖）。我倾向
  **在启动参数里用 tmpfs 之外的办法**：给 worker 目录单独一个不覆盖的路径行不通（根只读），所以要你定：
  (i) 启动前 `docker cp` 到一个**不在任何 tmpfs 之下**的路径并放宽那一个路径（`--tmpfs` 只给 `/work` 与
  `/tmp`，worker 目录放 `/opt/executor`——但根只读时 `cp` 仍被拒，**实测已否掉**）；(ii) 改用
  **`docker create` 时不带 `--read-only`，`start` 之后……** 不成立；(iii) **worker 源码作为启动容器的
  第一条 stdin 消息**（`{"type":"worker","files":{...}}`），worker 起来先读它、写进 `/tmp/executor`（`/tmp`
  是 tmpfs 可写），再发 `ready`。这一条干净且不需要放宽任何加固，代价是行协议多一种消息类型。

请你定：洞 1 选 A/B/C；洞 2 选 (a)/(b)；洞 3 的两点确认；以及 worker 进容器的落法（我建议 (iii)）。

### 2026-12-15 人的处置（已定，照此施工）

| 洞 | 决定 |
|---|---|
| 洞 1 | **A**：截断做在 worker 收下的每一条流上（两段 `cargo` 的 stdout 与 stderr，各 256 KiB，置位 `truncated`）。不动 02d；验收第 3 条由**编译阶段**的流证明；「运行阶段的无限打印在本形态下没有出口」点名写进本工单。 |
| 洞 2 | **(a)**：超时返回 `timeout`，**Diagnostic** / `tests` / 两段耗时照实保留；运行阶段不因此透出 `cargo` 的 stderr，不动 02d 偏离第 4 条。 |
| 洞 3 | **容器 2 GiB + 运行期 `ulimit -v 524288`**，`--memory=2g --memory-swap=2g`，`--oom-score-adj=500`；按实测诚实描述「偏杀沙箱」只影响宿主内存紧张时内核的挑选。 |
| worker 进容器 | **(iii)**：`dist/` 作为启动容器的**第一条 stdin 消息**喂进去，worker 写进 `/tmp/executor`（tmpfs 可写）再发 `ready`；行协议多一种消息类型，不放宽任何加固。 |

### 2026-12-15 交付（实现者记录）

**做了什么**

- **`src/phaseRunner.ts`（新）**：一次受限子进程。三件事一起施加——墙钟（到点给整个进程组 `SIGTERM`，2 s 宽限期后 `SIGKILL`）、CPU（读 `/sys/fs/cgroup/cpu.stat` 的 `usage_usec` 增量，100 ms 采样）、单流输出（每条流按**字节**只留前 256 KiB，管道继续被读，免得子进程堵在写管道上）。子进程自己一组（`detached: true`，`kill(-pid)`），所以 cargo 拉起的 rustc / 测试进程一起被收掉。子进程起不来通过 `spawnError` 交回，不抛异常。
- **`src/budgets.ts`（新）**：规格「资源上限」表里不随请求变化的几条——`COMPILE_CPU_MS = 20_000`、`RUN_CPU_MS = 2_000`、`RUN_MEMORY_LIMIT_KIB = 512 * 1024`、`OUTPUT_LIMIT_BYTES = 256 * 1024`、`TERM_GRACE_MS = 2_000`。两段墙钟仍在请求的 `limits` 里（`DEFAULT_LIMITS` 30 s / 5 s）。
- **`src/workerBundle.ts`（新）**：把 `dist/` 走一遍、按相对路径排序、每个文件 gzip 后 base64，打成 `WorkerFile[]`；没有 `worker.js` 就失败。实测 28 个文件、一条消息 56,996 字节。
- **`src/protocol.ts`**：加 `WorkerFile` / `WorkerMessage` / `readWorkerMessage`；`encodeLine` 的联合类型收进 `WorkerMessage`。行协议因此多一种只在会话开头出现一次的 `worker` 消息，其余 `run` / `result` / `ready` 不变。
- **`src/worker.ts`**：不再用 `execFile`（8 MiB 的 `maxBuffer` 自保随之删除，换成真正的 256 KiB 执行截断）。编译阶段 `cargo test --no-run --message-format=json`；运行阶段 `sh -c 'ulimit -v 524288; exec cargo test --offline -- --test-threads=1 "$1"' sh <模块>`。两段都走 `runProcess`；被预算掐掉就优先落 `timeout`（覆盖解析器的 `test_error`），其余照旧走 02b 的解析。`readToolchain` 也改走 `runProcess`（10 s 墙钟兜底，不是规格的两段预算）。
- **`src/driver.ts`**：`docker create` 补齐加固参数——`--network=none`、`--cap-drop=ALL`、`--runtime runc`、`--init`、`--read-only`、`--tmpfs /work:rw,size=512m,mode=1777,exec`、`--tmpfs /tmp:rw,size=64m,mode=1777`、`--pids-limit 512`、`--memory 2147483648`、`--memory-swap 2147483648`、`--oom-score-adj 500`、`--user 10001:10001`。worker 不再 `docker cp`（只读根下 daemon 拒绝，且 `/tmp` 的 tmpfs 会盖掉先拷进去的文件）：容器命令改成 `node -e <bootstrap>`，bootstrap 手动读第一条 stdin 消息（不用 `readline`，它会吞掉后面的 `run` 行）、解到 `/tmp/executor` 再起 `worker.js`；`ContainerSession.boot()` 在 `handshake()` 之前写这一条 `worker` 消息。
- **`src/buildFeedback.ts` / `src/parseCompile.ts` / `src/parseLibtest.ts`**：给 `CompileOutcome` / `RunOutcome` 的 `status` 加 `timeout`（只有 worker 会写，解析器仍只产出 `ok` / `compile_error` / `test_error` / `passed` / `test_failed`）；`statusOf` 里预算超时优先于 `test_error` 与 `compile_error`。
- **测试**：`src/phaseRunner.test.ts`（6 条，CI 可跑：正常退出、精确字节边界、TERM 宽限、KILL、注入 CPU 计数器的 CPU 预算、spawn 失败）；`src/workerBundle.test.ts`（2 条）；`src/protocol.test.ts` 加 2 条（worker 消息、默认 30 s / 5 s）；`src/buildFeedback.test.ts` 加 2 条（两段的 timeout 状态）；`src/driver.test.ts` 从 9 条加到 17 条（见下）。
- **文档**：`packages/executor/README.md`（文件表、worker 进容器改成第一条 stdin、新「上限与加固（02e）」一节、把已实现的 02e 从「还没有的」删掉）、`infra/executor-image/README.md`（worker 投送与启动参数、`CARGO_HOME` 在只读根下的前提）、`docs/setup/executor-prerequisites.md` 第 5 步指向 `driver.ts` 的启动参数、`docs/setup/smoke-rust.sh` 第 8 段注释、`fixtures/executor/README.md` 两处「那是 02e 的事」、`docs/spec.md` §6.4 的可写路径改成「构建目录与 `/tmp`」、`infra/executor-image/Dockerfile` 的注释。

**怎么验证的**（全部在 WSL 原生盘的 `/home/panda/code-learn` 里跑，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）

```sh
pnpm lint ; echo "exit=$?"        # eslint .
pnpm typecheck ; echo "exit=$?"   # 三个包
pnpm build ; echo "exit=$?"       # 三个包（协议缝用编好的 dist/）
pnpm test ; echo "exit=$?"        # executor 81 + server 2 + web 9
```

四条均 `exit=0`；`pnpm test` 合计 **92 条通过**（executor 81 / server 2 / web 9）。executor 的协议缝 17 条（本张新增 8 条）逐条全绿。（这是第 1 轮审查**修订前**的记录；修订后的条数与输出见文末「第 1 轮审查后的修订」，最终 executor 91 / 全仓 102。）

```
 ✓ src/driver.test.ts (17 tests) 28988ms
   ✓ 协议缝：真容器 + 真编译器 (17)
     ✓ 容器加固参数：只读根、tmpfs、pids、内存、OOM 分数、--init 869ms
     ✓ 沙箱里逐条验证：根只读、/work 与 /tmp 可写、cap 全丢、无网络、pids 512、内存上限、OOM 分数 1311ms
     ✓ 编译阶段的输出超过 256 KiB → 单流截断并置位 truncated.stdout 1002ms
     ✓ 运行阶段的流被无限打印灌满 → truncated.stdout 置位，墙钟到点判 timeout 2027ms
     ✓ 死循环 → timeout：运行阶段墙钟到点，编译阶段已捕获的诊断仍在响应里 5905ms
     ✓ 编译阶段超过预算 → timeout，不干等（默认 30 s 由 DEFAULT_LIMITS 钉住，这里用自定义预算走同一代码路径） 840ms
     ✓ 运行阶段的 2 s CPU 预算先于墙钟到点：纯 CPU 空转判 timeout 2910ms
     ✓ 一次 fork 炸弹之后，紧接着的一次正常 Run 仍然通过 3321ms
```

```sh
pnpm --filter @code-learn/executor test ; echo "exit=$?"
```

```
 ✓ src/workerBundle.test.ts (2 tests) 11ms
 ✓ src/protocol.test.ts (15 tests) 26ms
 ✓ src/buildFeedback.test.ts (9 tests) 24ms
 ✓ src/phaseRunner.test.ts (6 tests) 536ms
 ✓ src/driver.test.ts (17 tests) 28988ms
 Test Files  8 passed (8)
      Tests  81 passed (81)
```

**实际观察到的行为**

| 上限 / 加固 | 怎么验证的（测试 / 命令） | 实际观察 |
|---|---|---|
| 运行墙钟 5 s（默认） | `driver.test.ts`「死循环 → timeout…」：`SLEEP_LOOP_TESTS` 用默认 `runMs` | `status: timeout`，`runMs` 在 4–10 s（实跑 5973 ms），编译阶段的 `unused variable` warning 仍在 `diagnostics` 里；已完成的 `tests` 也保留 |
| 编译墙钟 30 s（默认） | `protocol.test.ts`「默认墙钟预算就是规格的 30 s / 5 s」；`driver.test.ts`「编译阶段超过预算…」用自定义 `compileMs: 250` | 默认常量恰为 30000 / 5000；250 ms 预算实跑整次调用 1075 ms、`status: timeout`、`runMs: null`、`diagnostics.length > 0`（180 余条已完整到达的 warning）、`compileMs >= 250` |
| 运行 CPU 2 s | `driver.test.ts`「运行阶段的 2 s CPU 预算先于墙钟到点：纯 CPU 空转判 timeout」（`runMs: 20_000`） | `status: timeout`，实跑 3018 ms，远小于 20 s 的墙钟；`phaseRunner.test.ts` 用注入计数器钉住「CPU 到预算就收」 |
| 编译 CPU 20 s | `budgets.test.ts` 钉住 `COMPILE_CPU_MS === 20_000`；worker 走与运行段同一个 `runProcess`（`cpuBudgetMs: COMPILE_CPU_MS`） | 常量与规格表一致（改它会红）；同一机制；没有另做 20 s 的实跑（会拖慢协议缝） |
| 单流 256 KiB（编译） | `driver.test.ts`「编译阶段的输出超过 256 KiB…」：3000 条 unused-variable warning（cargo stdout 数 MB） | `truncated.stdout: true`、`truncated.stderr: false`、`status: test_error`（02b：解析不出 `build-finished` 不猜） |
| 单流 256 KiB（运行） | `driver.test.ts`「运行阶段的流被无限打印灌满…」：`File::from_raw_fd(1)` 死循环写 fd 1，`runMs: 1500` | `status: timeout`、`truncated.stdout: true`；`Feedback.stdout` 仍为 `""` |
| 字节边界 | `phaseRunner.test.ts`「两条流各自按字节截断，恰好到上限不算截断」 | 100 字节上限：恰 100 不置位，4096 截到 100 并置位（两条流各自独立） |
| TERM → 宽限 → KILL | `phaseRunner.test.ts`「墙钟到点先 TERM…」与「忽略 TERM 的进程在宽限期后被 KILL 收掉」 | 正常收到 TERM 的 ~100 ms 内收场；`trap "" TERM` 的在 wall+grace（约 305 ms）后才 `SIGKILL` |
| 只读根 / 可写区 | `driver.test.ts`「容器加固参数…」+「沙箱里逐条验证…」 | `ReadonlyRootfs: true`；`Tmpfs` 恰为只读的 `/dev/shm` 与 `/tmp`、`/work`；行为上 `write("/nope")` 返回 Err，`/work/crate/probe.txt` 与 `/tmp/probe.txt` 都写成功，`/dev/shm` 写入返回 Err |
| 无网络 / cap 全丢 | 同上 | inspect 的 `NetworkMode: none`、`CapDrop: ["ALL"]`；行为上 `CapEff` 全 0、`TcpStream::connect_timeout(1.1.1.1:80)` 返回 Err |
| pids 512 / 编译内存 2 GiB / 运行内存 512 MiB / OOM 分数 | 同上 | inspect 的 `PidsLimit: 512`、`Memory = MemorySwap = 2147483648`、`OomScoreAdj: 500`、`Init: true`；容器内读到 `pids.max = 512`、`memory.max = 2147483648`、`/proc/self/oom_score_adj = 500`、`Max address space = 536870912`（512 MiB）；900 MiB `Buffer.alloc` 不成功；1024 次 spawn 之内真的撞上 pids 上限 |
| fork 炸弹之后正常 Run | `driver.test.ts`「一次 fork 炸弹之后…」 | 炸弹响应 `status: timeout`；紧接着 `COMPILES` / `tests: null` → `passed` |
| `setsid` 后代攥着管道 | `driver.test.ts`「运行阶段的后代用 setsid 逃出进程组并攥着管道…」与「被预算掐掉时，逃出进程组的后代不能阻止 timeout 返回」；`phaseRunner.test.ts`「后代攥着管道时…」 | 直接子进程 `exit` 后至多再等 500 ms 就收尾；正常测试 `passed`（1566 ms），被掐掉的在 1.5 s 预算下 `timeout`（3056 ms），不再等后代寿命 |
| 超时保留已完成的 `tests` | `driver.test.ts`「运行阶段被掐掉时保留已完成的那条测试」 | 第一条 `a_passes` 已 `passed`、第二条死循环：`status: timeout`，`tests` 含 `a_passes` |

**断言能红**（只在 WSL 副本上改一处，跑完用 `scripts/sync-to-wsl.sh` 从 Windows 副本还原，最后 `grep` 确认三处都回到交付值）

```sh
# 1. 单流上限放大成 100 MiB（budgets.ts 的 OUTPUT_LIMIT_BYTES）
vitest run src/driver.test.ts -t '编译阶段的输出超过'
#   → 1 failed：expect(feedback.truncated.stdout).toBe(true)，收到 false

# 2. 编译墙钟乘 1000（worker.ts 的 wallClockMs: request.limits.compileMs * 1000）
vitest run src/driver.test.ts -t '编译阶段超过预算'
#   → 1 failed：expect(feedback.status).toBe('timeout')，收到 test_error

# 3. pids 上限改成 1024（driver.ts 的 CONTAINER_PIDS_LIMIT）
vitest run src/driver.test.ts -t '容器加固参数'
#   → 1 failed：expect(info.HostConfig.PidsLimit).toBe(512)，收到 1024
```

**偏离规格 / 字面的地方（点名）**

1. **worker 由 `docker cp` 改成第一条 stdin 消息**（洞 3 决定 (iii)）。只读根文件系统下 `docker cp` 被 daemon 拒绝（`container rootfs is marked read-only`），且 `/tmp` 的 tmpfs 会盖掉先拷进去的文件。代价是行协议多一种只在会话开头出现一次的 `worker` 消息（`{"type":"worker","files":[{name,body}]}`，`body` 是 gzip 后的 base64）；执行器契约「协议」一节只写了 `run` / `result` / `ready`，这里没有改规格文件，本工单点名。之后仍是一问一答。容器里的 bootstrap **不** import 协议模块（`protocol.ts` 的 `readWorkerMessage`）：它必须在 `worker.js` 落地之前运行，而协议模块本身也还在那条消息里；最小结构校验留在 bootstrap，行协议读取器由宿主/worker 一侧与测试使用。
2. **截断做在 worker 收下的每条 `cargo` 流上，不是 **Feedback** 的 `stdout` / `stderr`**（洞 1 决定 A）。两段的 `cargo` stdout / stderr 各 256 KiB 截断，标志合并进响应的 `truncated`；而 **Feedback** 的两条输出字段按 02d 仍是空串。**因此运行阶段的无限打印没有出口**（不会变成学员可见的 stdout），但 `truncated.stdout` 会置位。这是 02d 偏离第 4 条的延续，不改 02d。
3. **超时只保留已有字段**（洞 2 决定 (a)）：`diagnostics`、`tests`、两段耗时照实保留，不因此透出运行阶段 `cargo` 的 stderr；运行阶段没有学员输出可留。
4. **运行阶段 512 MiB 用 `ulimit -v 524288`（地址空间，比 RSS 严）**；编译阶段 2 GiB 是容器整体的 `--memory`，`--memory-swap` 同为 2 GiB（无 swap 可换页）。两个阶段因此各有各的上限。
5. **「OOM 偏向杀沙箱」用 `--oom-score-adj=500`**。它影响的是宿主内存紧张时内核挑谁；容器自己撞 `memory.max` 时走 cgroup OOM killer，与这个分数无关。验收只声称验到了「分数确实是 500、容器内可读」以及容器自身 OOM 时死的是容器里的进程（探针里 `oom_kill 1`、宿主无事）。
6. **CPU 预算用容器 cgroup 的 `usage_usec` 增量**（编译 20 s / 运行 2 s，100 ms 采样），不是 `RLIMIT_CPU`；容器内计数包含 worker 自身的少量 CPU。`phaseRunner.test.ts` 用注入的计数器证明到预算会收；真实容器的 2 s CPU 用例实跑 3018 ms。读不到 `cpu.stat` 时 worker 启动会写一行 stderr 日志（「CPU 预算不可用，只按墙钟收」），不静默降级。
7. **`SIGTERM` 到 `SIGKILL` 的宽限期定为 2 s**（规格只说「宽限期后」，没给值），整组收进程（`detached` 进程组的负 pid）。
8. **新增 `--init`（tini）与显式 `--user 10001:10001`**，tmpfs 配额定为 `/work` 512 MiB、`/tmp` 64 MiB，并把 Docker 默认可写的 `/dev/shm` 显式设为只读（`--tmpfs /dev/shm:ro,size=64m`，否则「只有构建目录与临时目录可写」对它不成立）。规格没给这些具体值；`/work` 必须带 `exec`——Docker tmpfs 默认 `noexec`，漏掉第二位 `cargo` 调用会以 `Permission denied (os error 13)` 失败（实测）。
9. **编译阶段输出超过 256 KiB 会被截断**；截断后若解析不出 `build-finished`，按 02b 的规矩落 `test_error`（不是 `compile_error` / `passed`）：`src/driver.test.ts` 的 3000 warnings 用例就是这个行为。若 `build-finished` 恰好落在保留的 256 KiB 前缀里，仍可正常判 `ok` / `compile_error`（`truncated` 照样置位）。这是决策 A 的直接后果。
10. **`readToolchain` 的 10 s 墙钟兜底**不是规格的两段预算；只为 `rustc --version` 不无限等。
11. **`docs/spec.md` §6.4 的「仅 `target/` 与 `/tmp` 可写」改成「仅构建目录（`/work`）与 `/tmp` 可写」**，与本工单「What to build」的措辞对齐：worker 要在 `/work/crate` 写 `Cargo.toml` 与 `src/main.rs`（02c 已把 crate 放这里），只有 `/work` 整体可写才够。
12. **相关文档同步改了**：`packages/executor/README.md`、`infra/executor-image/README.md`、`docs/setup/executor-prerequisites.md`、`docs/setup/smoke-rust.sh`（仅第 8 段注释）、`fixtures/executor/README.md`（两处「那是 02e 的事」）与 `infra/executor-image/Dockerfile`（注释）。`docs/spec.md` 只改了 §6.4 那一句。
13. **`src/worker.ts` 的 `MAX_OUTPUT_BYTES`（02c/02d 的 8 MiB 自保）删掉了**，由 256 KiB 的执行截断取代；02c 偏离第 12 条与 02d 偏离第 10 条说的「8 MiB 不是规格截断」现在是历史。
14. **R-01 的收尾在直接子进程 `exit` 后最多再等 500 ms 排空管道**；若后代攥着管道，500 ms 之外仍滞留在管道里的已捕获输出不保证保留（这是「调用方在有限时间内拿到答复」的取舍）。已验证 exit 前写出的内容仍保留（`phaseRunner.test.ts`「exit 前写出的内容仍保留：后代攥着管道也一样」）。

**发现但没动的（点名，留给后面）**

1. **没有单独的宿主侧看门狗**。02c「发现但没动」第 1 条（worker 卡住不回答，调用方一直等）现在由 worker 里的两段预算兜住：cargo 卡住会被 worker 掐掉并回 `timeout`，worker 自己死掉则容器退出、驱动读到 EOF 落 `test_error`。如果 worker 进程自身在容器里彻底挂起（不是 cargo 卡住），驱动仍会等——这一条留给 02f / 后续判断。
2. **运行阶段的学员程序输出仍没有出口**（02d 偏离第 4 条，本张不改）：`Feedback.stdout` / `stderr` 恒空串；`truncated` 只是那条 `cargo` 流的截断标记。将来那条「跑程序」的路径或 07 决定怎么剥 libtest 层。
3. **`docs/spec.md` §2 / §6 / §8 仍写「gVisor 容器 / runsc」**（与 ADR 0009 的 `local = runc` 不一致，02c 登记在案）。本张只改了 §6.4 的可写路径，没有混入这一条。
4. **`docs/spec.md` §8 的运行时描述**与 `docs/setup/smoke-rust.sh` 第 8 段仍按「隔离现状」打印，不构成对上限的断言——上限的证明在 `packages/executor/src/driver.test.ts`（见上）。
5. **`readCompletedTestLines` 依赖 `running N tests` 头行**（第 2 轮标准轴 N-01，人批「接受」）：头行是 stdout 的第一行，只有流被截断在头行本身时才会出现「已有完成的测试行却没被收进 `tests`」；场景极窄，本张不改，留在这里点名。
6. **J-09 的新内容用例红条件偏窄**（第 3 轮标准轴 J-10，人批「接受」）：`phaseRunner.test.ts`「exit 前写出的内容仍保留：后代攥着管道也一样」里 `printf marker` 在 `exit` 之前已进管道，所以删掉 500 ms 排空窗口（exit 立即 destroy）它仍会绿；它证明的是「exit 前已到达的内容被保留」，不覆盖「排空窗口本身是必要的」这个回归。要覆盖需要「后台延迟写 + 立即 exit」的竞速用例（审查者探针已给出会红的写法），本张未加，留在这里点名。

### 2026-12-15 第 1 轮审查后的修订（实现者记录）

按 `reviews/02e-limits-and-hardening.md` 修 R-01–R-04（全部必修）；判据项按人 2026-12-15 的批示处置（J-01/J-02/J-03/J-04/J-05/J-07 已修，J-06/J-08 接受）。只把判据项里人批了「已修」的动了。

**R-01（setsid 后代攥住管道会挂住调用方）**

- `src/phaseRunner.ts`：直接子进程 `exit` 之后再等 `PIPE_DRAIN_AFTER_EXIT_MS = 500ms` 让管道排空就收尾，不再等 `close`（`close` 要等所有 stdio 关闭，逃出进程组的 `setsid` 后代攥着管道就永远不来）；收尾时 `destroy` 两条流，避免后代继续挂着它们。`exit` 时若已经决定超时，顺手对进程组补一刀 `SIGKILL`。
- 新增用例：`src/phaseRunner.test.ts`「后代攥着管道时，直接子进程退出后仍按时收尾（不等 close）」（`sh -c 'sleep 5 & exit 0'`，502 ms 收尾）；`src/driver.test.ts`「运行阶段的后代用 setsid 逃出进程组并攥着管道：Run 仍按时收场」（真容器，**passed**，1566 ms）与「被预算掐掉时，逃出进程组的后代不能阻止 timeout 返回」（`runMs: 1500`，**timeout**，3056 ms）。修前审查者探针：同样场景被拖到 45 s；换成 `setsid sleep 600` 在 30 s 内没有任何答复。

**R-02（编译超时丢掉已捕获的 Diagnostic）**

- `src/parseCompile.ts` 新增 `readCompileDiagnosticsPrefix(stdout)`：只读完整行（没有换行的最后一段不猜），遇到第一处读不出来的行就停，不要求 `build-finished`，从 `compiler-message` 里取 **Diagnostic**。`src/worker.ts` 的编译超时分支改用它，`status` 仍由预算落 `timeout`。
- 测试：`src/parseCompile.test.ts` 新 3 条（半行不猜、遇到非 JSON 停、最后一行无换行按半行丢）；`src/driver.test.ts` 的「编译阶段超过预算…」改成 `compileMs: 250` + 3000 条 unused-variable 警告（3000 条时仓内探针在 250 ms 预算下读到 185 条已完整到达的 warning），断言 `diagnostics.length > 0`。修前探针 `diagnostics: 0`。

**R-03（运行超时丢掉已完成的 tests）**

- `src/parseLibtest.ts` 新增 `readCompletedTestLines(stdout)`：只认 `running N tests` 之后连续的 `test <名字> ... ok|FAILED` 完整行（正在跑、没有换行的那条不要）；`src/worker.ts` 的运行超时分支用它，再经 `readHiddenTestResults` 收回测试函数名后填进 `tests`，`status` 仍 `timeout`。
- 测试：`src/parseLibtest.test.ts` 新 2 条（只取完成的、名字保持 libtest 全名）；`src/driver.test.ts` 新增「运行阶段被掐掉时保留已完成的那条测试（status 仍是 timeout）」：`a_passes` 已通过、`b_hangs` 死循环，`status: timeout`、`tests` 含 `a_passes`。修前审查者探针 `tests: 0`。

**R-04（编译 CPU 20 s 没有可复跑验证）**

- 新增 `src/budgets.test.ts`（1 条）：`COMPILE_CPU_MS === 20_000`、`RUN_CPU_MS === 2_000`、`RUN_MEMORY_LIMIT_KIB === 512 * 1024`、`OUTPUT_LIMIT_BYTES === 256 * 1024`、`TERM_GRACE_MS === 2_000`，改 `COMPILE_CPU_MS` 就会红。

**判据项处置**

| ID | 处置 | 落点 / 证据 |
|---|---|---|
| J-01 | 已修（随 R-02 落地） | `readCompileDiagnosticsPrefix` 见上；`src/driver.test.ts` 编译超时用例断言 `diagnostics.length > 0` |
| J-02 | 已修 | `src/worker.ts` 注释改为「编译没成功（`compile_error` 或 `timeout`）就停在这里」 |
| J-03 / J-05 | 已修 | `src/worker.ts` 启动时 `readCgroupCpuUsec()`，读不到就写 stderr 日志「CPU 预算不可用：读不到 /sys/fs/cgroup/cpu.stat，只按墙钟收」 |
| J-04 | 已修 | `src/driver.ts` 新增 `SHM_TMPFS = '/dev/shm:ro,size=64m'`；`src/driver.test.ts` 的 `Tmpfs` 断言含只读 `/dev/shm`，`HARDENING_TESTS` 加 `dev_shm_is_read_only`；README 容器参数一节同步 |
| J-06 | 接受（已在偏离第 6 条点名） | 不改代码 |
| J-07 | 已修（措辞改准） | 本工单偏离第 9 条与 `packages/executor/README.md` 的同类措辞改成「截断后若解析不出 `build-finished` → `test_error`；若它落在保留前缀里仍可判 `ok` / `compile_error`（`truncated` 置位）」 |
| J-08 | 接受（在工单写明理由） | 见本工单偏离第 1 条：bootstrap 必须在 `worker.js` 落地之前运行，容器侧不 import 协议模块 |

**回归**（WSL 原生盘，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）

```sh
pnpm lint ; echo "exit=$?"
pnpm typecheck ; echo "exit=$?"
pnpm build ; echo "exit=$?"
pnpm test ; echo "exit=$?"
```

四条均 `exit=0`；`pnpm test` 合计 **102 条通过**（executor 91 / server 2 / web 9）。executor 9 个测试文件：`driver.test.ts` **20** 条（协议缝，真容器；含 R-01/R-02/R-03 的新用例与 `/dev/shm` 只读）、`phaseRunner.test.ts` **7** 条、`parseCompile.test.ts` **14** 条、`parseLibtest.test.ts` **15** 条、`protocol.test.ts` 15 条、`buildFeedback.test.ts` 9 条、`hiddenTests.test.ts` 8 条、`workerBundle.test.ts` 2 条、`budgets.test.ts` **1** 条。协议缝 20 条全绿（死循环 5973 ms、setsid 超时用例 3056 ms、已完成测试保留用例 2494 ms、fork 炸弹后正常 Run 3540 ms）。

### 2026-12-15 第 2 轮审查后的处置（实现者记录）

第 2 轮两轴均**通过**、必修 0；新判据两条按人 2026-12-15 的批示处置：

| ID | 轴 | 处置 | 落点 / 证据 |
|---|---|---|---|
| N-01 | 标准 | 接受（在工单「发现但没动的」点名） | 本工单「发现但没动的」第 5 条 |
| J-09 | 规格 | 已修（补断言 stdout 内容的用例） | `phaseRunner.test.ts` 新增「exit 前写出的内容仍保留：后代攥着管道也一样」；偏离清单新增第 14 条点名 500 ms 排空窗口的取舍 |

回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`；`pnpm test` 合计 **103 条通过**（executor 92 / server 2 / web 9），`phaseRunner.test.ts` 由 7 条变 **8** 条。

### 2026-12-15 第 3 轮审查后的处置（实现者记录）

第 3 轮两轴均**通过**、必修 0；标准轴新判据 **J-10** 的人批是「接受（在工单注明红条件）」。已写进本工单「发现但没动的」第 6 条，无代码变更。第 3 轮回归（审查者亲测，WSL 原生盘）：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`，合计 **103 条通过**（executor 92 / server 2 / web 9；`phaseRunner.test.ts` 8 条、driver 协议缝 20 条全绿）。N-01 的接受与 J-09 的内容断言均复核成立；R-01–R-04 无回退。
