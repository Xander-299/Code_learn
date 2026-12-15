# 02f-worker-reuse-and-measurements 审查报告（第 1 轮）

Status: ready-for-human
固定点: `75832eafd6ee614ed83c317df8854ffa27491e0e`（HEAD；交付**未提交**，是工作树）
审查日期: 2026-12-15
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec（workbuddy-own/minimax-m4）
审查范围: 本张交付：`packages/executor/src/workerPool.ts`（新）、`workerPool.test.ts`（新）、`worker.ts`（`writeCrate` → `resetCrate` 与符号链接安全写入）、`driver.test.ts`（新增 4 条协议缝用例）、`docs/measurements/worker-reuse.md`（新）、`docs/measurements/measure-worker-reuse.mjs`（新）、`README.md`（「当前状态」与文档地图）、`packages/executor/README.md`（文件表与「worker 复用（02f）」）、工单自身
未纳入: 02b–02e 已审过的历史未提交交付（解析缝、driver 加固、fixtures 录制、`docs/agents/*`、`docs/file-layout.md`、`docs/spec.md`、`docs/setup/*`、`infra/executor-image/*`、`AGENTS.md`、`eslint.config.js`、`pnpm-*` 等）；`packages/executor/src/driver.ts`（本张未改，只作为 `openWorkerSession` 的引用方阅读）；03 起的后续工单

结论: **通过（第 1 轮）** —— 必修 0 项；判据 7 项（标准轴 3 + 规格轴 4），另有实现者对标准轴 J-03 的核对 1 行。

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是「看起来不对但需要判断」，不阻塞交付，但每一条都要有处置。流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/agents/` 下的规则、`docs/file-layout.md`、`docs/adr/`，以及本批交付的文件。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、本工单、`.scratch/executor-contract/spec.md` 的「形态与边界」「worker 生命周期」「必须产出的测量」；引到的 ADR（0003 / 0005 / 0006 / 0007 / 0009）。
3. 两个轴都是只读：只把发现作为最终回答交回，不修改仓库里的任何文件。

## 必修项

（两轴均为 0 项，无表。）

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `packages/executor/src/workerPool.ts:87-91` | `runId` 缺失时自动生成 `randomUUID()`（无冒号→整个 UUID 成为学员标识），但请求类型是 `SandboxRunRequest` 且协议要求 `runId` 配对；「补 runId」是否是池的职责没有工单或规格条目支持，且生成的标识每次都不同，永不复用 | 待处置：接受（理由）或转工单 | 已修 | 人批 2026-12-15「已修」。`WorkerPool.run` 强制要求带学员标识前缀的 `runId`（缺失或 `learnerKeyOf` 无正长度前缀都报错），去掉自动生成 UUID；`workerPool.test.ts` 第 3 条、`README.md` 同步。证据：`pnpm --filter @code-learn/executor test` → workerPool.test.ts 3 tests passed。 |
| J-02 | 标准 | `packages/executor/src/driver.test.ts:734,750,872,880` | 协议缝测试经 `pool.size` / `pool.activeWorkers()` 断言宿主侧内部池状态。规格 Testing Decisions：「任何需要知道『我们内部怎么拼』的测试都测错了位置」——容器同一性本质是外部可观察的（`docker ps` 可核），池条目数不是；断言仍能红（复用被拆就红），属边界情况 | 待处置：接受（理由）或转工单 | 已修 | 人批 2026-12-15「已修」。去掉 `size` / `activeWorkers()`；`driver.test.ts` 的复用、隔离、空闲回收改成只从 `docker ps` 的新容器集合与容器内标记断言；测量脚本同样改用 `docker ps`。证据：`pnpm --filter @code-learn/executor test` → 24 条协议缝全绿（复用 1885 ms、隔离 2638 ms、空闲回收 2758 ms）；`Select-String -Pattern 'activeWorkers|pool\.size'` 在代码/测试/脚本无命中。 |
| J-03 | 标准 | `.scratch/first-release/issues/02f-…md:26` 与 `docs/measurements/worker-reuse.md:63-66` | 工单与记录自称「95% 置信 ±6 ms / ±4 ms」，但交付前后两轮实测中位数差异（冷 218→246 ms、热 174→188 ms）远超该区间；要么是笔误（例如应为 ±26/±14 ms），要么区间不成立 | 待处置：修正或重算 | 驳回（误记） | 人批 2026-12-15「按误记驳回」。两处文件没有「95% 置信 / ±6 ms / ±4 ms」字样（`Select-String -Pattern '95%\|±\|置信'` 无命中），也无任何置信区间声明；不改文件。 |
| J-01 | 规格 | `docs/measurements/worker-reuse.md:91,99` | 记录里写「第二次编译，源码**没变** 31 ms（cargo 没有重新编译）」并推论「如果两次请求源码完全不变，cargo 可以走 31 ms 的 no-op 路径」。这条路径在交付的执行器里走不到：`resetCrate` 每次 Run 都重写 `Cargo.toml` 与 `src/main.rs`（新 mtime），cargo 的指纹必然失效。审查者经 `WorkerPool` 实测：同一 worker 内源码完全不变的第二次 Run 仍是 177 ms（改一行 187 ms、再不变 162 ms），不是 31 ms。工单第 8 条要求「把原因查清楚写下来」，这一句对交付系统的描述与实现不符（三个数字本身不受影响，记录也明确写了「那 31 ms 不能当成热编译数字」） | 把第 99 行改成：31 ms 那一格是**容器内手工对照**（不经过 `resetCrate`）的结果；执行器每次 Run 重写源码文件，mtime 变化使 cargo 每次都重新 `Compiling`，经 `WorkerPool` 实测源码不变的第二次 Run 仍在 170–190 ms 量级。或者在对照表旁加一句同样的限定 | 已修 | 人批 2026-12-15「已修」。对照表行与第 99 行都改成「手工在容器内连续调用 cargo，不经过 resetCrate」，并写明交付路径每次重写文件导致 cargo 仍重新编译（经 WorkerPool 实测 170–190 ms 量级，审查者探针 177 ms）；三个数字未改。 |
| J-02 | 规格 | `.scratch/first-release/issues/02f-worker-reuse-and-measurements.md:11-18` | 验收清单里回填了实现输出：第 5 条「冷编译中位数 **218 ms**、同一 worker 内第二次编译 **174 ms**、编译阶段峰值内存 **69.27 MiB**」、第 8 条「174 ms 对 218 ms 只快约 20%」，各条还带「实跑 1255 ms」等耗时。`docs/agents/code-review-loop.md`「证据规则」：「**数字不进验收清单。** 耗时、镜像大小、哈希写进 `## Comments`，验收清单只留判据……判据一旦被回填成实现输出，验收就变成了自述。」先例：02a–02e 的验收清单同样带「实跑 N ms」，已审过 | 把三个数字与「实跑 N ms」移到 `## Comments`，验收清单只留判据（如「记录里有三个数字及其环境/代码/取样/中位数方式」「热编译未明显更快时记录里有原因小节」）。或接受现状并注明沿用 02a–02e 先例 | 已修 | 人批 2026-12-15「已修」。验收清单删掉三个数字与「实跑 N ms」，只留判据；数字与测试耗时留在 `## Comments`。证据：`Select-String -Pattern '218|174|69\.27|实跑'` 只命中 Comments 的测量输出与偏离说明。 |
| J-03 | 规格 | `packages/executor/src/workerPool.ts:143-154` | 空闲回收的定时器 `timer.unref()`：规格「worker 生命周期」写「空闲 60 秒回收，可调」。`unref()` 之后，只要宿主进程事件循环上没有别的工作，Node 会在 60 秒到点之前退出，回收不会发生；容器是 `docker create --rm -i` + `docker start -a -i`，宿主进程退出后容器仍在跑，只能靠调用方显式 `close()` 收。工单「做了什么」记了 `unref()`，但「偏离规格/字面的地方」没有把它列为一条。长期运行的执行器进程里不触发，测试里也都显式 `close()` | 在 `packages/executor/README.md`「worker 复用（02f）」或工单偏离清单里补一句：空闲回收只在宿主进程存活期间生效，调用方收尾必须调 `close()`；或去掉 `unref()` | 已修 | 人批 2026-12-15「已修」。`packages/executor/README.md` 的「worker 复用（02f）」与工单偏离第 8 条写明：`unref()` 下空闲回收只在宿主进程存活期间生效、收尾必须显式 `close()`；`workerPool.ts` 注释同步。 |
| J-04 | 规格 | `packages/executor/src/driver.ts:150-170`、`packages/executor/src/cli.ts:81-92` | 规格「形态与边界」：「它每次 **Run** 启动（或复用）一个容器」；「worker 生命周期」：「**每个调用的「学员标识」一个 worker**……不是每次 **Run** 一个」。交付里复用入口是新的 `WorkerPool`，而执行器现有的两个对外入口 `runInSandbox`（一次调用起停容器）与 CLI 演示 `demo sandbox` 仍走「一次 Run 一个容器」，即复用能力目前没有任何生产入口在用。工单已把它列为偏离第 2 条（「04 接真执行器时用它」） | 接受（已点名，04 接线）；或本张顺手让 `cli.ts` 的 `sandbox` 演示经 `WorkerPool` 走一次连续两次 Run | 接受 | 人批 2026-12-15「接受」：已点名（工单偏离第 2 条）；`runInSandbox` 与 CLI 演示保持单次调用语义，04 接真执行器时改用 `WorkerPool`。 |
| M-01 | 实现者核对（对标准轴 J-03） | `.scratch/first-release/issues/02f-…md:26`、`docs/measurements/worker-reuse.md:63-66` | 实现者核对两处引文：文件中没有「95% 置信」「±6 ms」「±4 ms」字样（`grep -n '置信\|±'` 无命中）；两轮实测汇总（本工单 Comments 与审查者复跑）只报中位数与原始样本，没有声称置信区间。此条疑为审查者误记，请人裁决按驳回 / 误记处理 | 待处置：请人裁决 | 已关闭 | 随标准轴 J-03 按误记驳回关闭（人批 2026-12-15）。 |

## 已核对成立（下一轮不要重做）

（以下是第 1 轮审查时核对成立的项目，反映修订前状态；修订后的回归证据见文末「第 1 轮处置与回归」。）

### 标准轴

- **落点与命名全部合规** —— `docs/file-layout.md`:46「测量记录 → `docs/measurements/<topic>.md`，第一份记录出现时再建目录」：目录随本张首份记录创建 ✓；脚本跟随所属文档（:40）✓；测试在 `packages/executor/src/*.test.ts` 旁边（:35）✓；包建在 `packages/` 并同步 `pnpm-workspace.yaml` 与 lock（:33，diff 已核）✓；kebab-case、`workerPool.ts` camelCase ✓。
- **文档引用全部可达** —— `docs/measurements/worker-reuse.md` 内 8 处相对链接（ADR 0009、executor-prerequisites、measure-worker-reuse.mjs、workerPool.ts 等）逐一存在；README 文档地图挂了 `docs/measurements/` 入口。
- **术语使用合规** —— GLOSSARY 五个执行域术语（**Run**/**Feedback**/**Diagnostic**/**Hidden Test**/**Execution Sandbox**）在文档中按加粗引用格式使用；未引入与 GLOSSARY 冲突的新造词。「学员标识」一词源自规格原文（`.scratch/executor-contract/spec.md:125`），不是实现者杜撰。
- **测试真实通过** —— `pnpm test`（WSL 原生盘）全量 exit=0；executor 10 文件 98 条通过，其中本张 4 条实跑通过：复用 1439ms、重置 1450ms、隔离 2363ms、空闲回收 2435ms（与工单声称的四条逐一对应）。断言可红：复用断言 `activeWorkers` 同名 + 构建目录残留、重置断言符号链接拆掉且 poison 文件未被改写、隔离断言双向不可见、空闲回收断言容器被 `docker rm` 且下次是新容器。
- **测量可复跑** —— `pnpm --filter @code-learn/executor build && node docs/measurements/measure-worker-reuse.mjs`（SAMPLES=3）exit=0，输出结构与文档一致（冷/热/峰值内存 + 中位数）；量级与文档一致（冷 231–256 vs 记录 210–224、热 186–191 vs 170–179、内存 69.07–69.69 vs 68.94–69.56）。
- **环境事实属实** —— uname 内核 `6.18.58.1-microsoft-standard-WSL2`、12 vCPU、11Gi、Docker 29.9.2、Ubuntu 24.04.5，与记录环境表逐项一致；runtime 未显式传参 → `DEFAULT_RUNTIME='runc'`（driver.ts:30），即「测的是实际部署的 local 档」成立；「不能代表 hosted 档」小节与 ADR 0009 数字（331→3906、323→3828，10–13 倍）逐字一致。
- **README 声称的链接可 grep 命中** —— `grep -n 'measurements' README.md` 命中当前状态段与文档地图两处。
- **02f 的 7 条偏离全部已在工单 `## Comments` 点名**（分隔符、WorkerPool 入口、重置范围、不跟链接、峰值内存定义、热编译取改源码的路径、脚本落点），符合 code-review-loop 交付判据第 4 条。
- **静态代码复核** —— `resetCrate` 的 `O_CREAT|O_EXCL|O_NOFOLLOW` 写入、逐项 `lstat` 删除、`/work/crate` 与 `target/` 符号链接先拆，与 ADR 0003 Consequences（「写操作前必须拒绝符号链接」）一致；`timer.unref()`、`active` 计数、`close()` 语义与注释描述一致，未见注释与代码不符。

### 规格轴

- **固定点与副本一致** —— `git rev-parse HEAD` = `75832eafd6ee614ed83c317df8854ffa27491e0e`，工作树脏；WSL 原生盘 `/home/panda/code-learn` 与 Windows 工作树对 10 个本张文件逐个 `md5sum` 比对，全部 SAME。
- **按学员标识复用 worker 与构建目录** —— 规格「每个调用的「学员标识」一个 worker（工单 02 阶段用 `runId` 前缀模拟）」。`workerPool.ts:25-28` `learnerKeyOf` 取第一个 `:` 之前的前缀、无正长度前缀退回整个 `runId`；`entryFor` 按标识缓存 `WorkerSession`。实跑「同一学员标识的连续两次 Run 复用同一个 worker 与同一个构建目录」1367 ms 通过（断言 `pool.size === 1`、两次容器名相同、第二次 Run 的 Hidden Test 读到第一次写进 `/work/crate/target/reuse-marker` 的内容）。标识只在宿主侧用、不进协议，与工单偏离第 1 条一致。
- **构建目录保留、源码每次重置** —— `worker.ts:282-292` `resetCrate` 清掉 `/work/crate` 下除 `target/` 外的一切后重写 `Cargo.toml` 与 `src/main.rs`。实跑重置用例 1474 ms 通过；审查者独立探针看到 `/work/crate/target/debug/incremental` 存在、`/work/crate` 下为 `Cargo.lock Cargo.toml src target`。
- **重置路径的安全约束（ADR 0003 后果条款）** —— `removeEntry` 逐项 `lstat`、符号链接只 unlink 本身、目录逐层删不跟随；`ensureRealDirectory` 对 `/work/crate` 与 `target/` 本身是符号链接的情况先拆再建；`writeFreshFile` 用 `O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW`；写入失败落 `test_error`。
- **不同标识不共享** —— 每个标识一个容器、两块独立 tmpfs；实跑隔离用例 2261 ms 通过（双向看不到标记、两个容器名不同）。
- **空闲 60 秒可配** —— `DEFAULT_IDLE_RECYCLE_MS = 60_000`；`workerPool.test.ts` 钉住常量；实跑 `idleRecycleMs: 400` 用例 2405 ms 通过（池清零、旧容器被删、下一次 Run 新容器名）；`active` 计数保证有 Run 在跑时不回收。
- **三个数字的测量对象** —— 记录有环境表、代码全文、三项各 9 个样本与中位数方式、峰值内存定义（容器 cgroup v2 `memory.peak`、含 worker 的 Node 进程、`tests: null` 只编译 Run）；脚本每个样本新建 `WorkerPool` + 新学员标识，并断言同一标识两次 Run 时 `pool.size === 1`。
- **数字可复现** —— 审查者复跑 `node docs/measurements/measure-worker-reuse.mjs`：冷 228 ms、热 184 ms、峰值内存 69.23 MiB、`warmColdRatio` 0.807，与记录的 218 / 174 / 69.27 / 0.798 同量级。
- **runtime 档位** —— 记录环境表写 `local`（`runc`），独立小节写明不能代表 `hosted` 档；审查者核对 `docker info` → `29.9.2 2 runc`、镜像/机器/内核与环境表逐项一致。
- **热编译慢的原因调查** —— 记录有独立小节：同镜像同 runtime 的对照（冷 214 ms、源码没变 31 ms、改一行 172 ms）、`target/debug/incremental/` 存在、改源码后 cargo 仍输出 `Compiling exercise`、结论为单文件单 crate 无依赖 + cargo 固定开销约 30 ms。审查者确认 `incremental/` 存在、改源码后确实重新编译（其中「源码不变 31 ms」一句对交付路径不成立，见规格轴 J-01）。
- **README 链接** —— `grep -n 'docs/measurements' README.md` 命中 `README.md:9`（当前状态段内，链接 `docs/measurements/worker-reuse.md`，写明 `runc` 与不代表 `hosted`）与 `README.md:38`。
- **形态与边界未被池化破坏** —— `openWorkerSession` 的 `docker create` 参数未变（无网络、cap 全丢、`--runtime runc`、`--init`、只读根、三块 tmpfs、pids 512、2 GiB 内存、OOM 分数 500、uid 10001）；复用只发生在宿主侧，没有挂宿主目录。
- **工单自述** —— `Status: in-review`；`## Comments` 点名 7 条偏离与 2 条「发现但没动的」；「怎么验证的」四条都是仓库里存在的命令。
- **全量自证** —— `pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；`pnpm --filter @code-learn/executor test` → 10 files / 98 tests 全绿，协议缝 24 条含本张新增 4 条全绿；`pnpm test`（全仓）executor 98 条通过。

## 复核清单（给下一轮）

- [ ] 标准轴 J-01：处置回填（接受 / 转工单）
- [ ] 标准轴 J-02：处置回填（接受 / 转工单）
- [ ] 标准轴 J-03（含实现者 M-01 核对）：按人处置修正或驳回
- [ ] 规格轴 J-01：`docs/measurements/worker-reuse.md:91,99` 的 no-op 说法是否改掉或加「对照不经过 `resetCrate`」限定
- [ ] 规格轴 J-02：三个数字与「实跑 N ms」是否移出验收清单（若人批「已修」）
- [ ] 规格轴 J-03：`unref()` 的后果是否写进 README 或偏离清单（若人批「已修」）；或去掉 `unref()`
- [ ] 规格轴 J-04：处置回填（接受 / 已修）
- [ ] 回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test`；本张改过文件的直接引用方：`packages/executor/README.md`、`README.md`、`docs/measurements/worker-reuse.md`（链接与路径）
- [ ] 回归：测量脚本若被改动，需重建 `dist/` 后复跑 `node docs/measurements/measure-worker-reuse.mjs`

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | reviewer-standards / reviewer-spec | 0 | 7（标准 3 + 规格 4），另实现者核对 1 行 | 通过 |
| 2 | 2026-12-15 | reviewer-standards-r2 / reviewer-spec-r2 | 0 | 新增 4（标准 N-01；规格 J-05/J-06/J-07） | 通过 |
| 3 | 2026-12-15 | reviewer-standards-r3 / reviewer-spec-r3 | 0 | 新增 1（规格 J-08） | 通过 |
| 4 | 2026-12-15 | reviewer-standards-r4 / reviewer-spec-r4 | 0 | 0（新增） | 通过 |

## 第 1 轮处置与回归（实现者，2026-12-15）

人 2026-12-15 对 7 条判据的批示：标准 J-01 已修、标准 J-02 已修、标准 J-03 按误记驳回（实现者核对 M-01 随之关闭）、规格 J-01 已修、规格 J-02 已修、规格 J-03 已修、规格 J-04 接受。只改了人批「已修」的项，逐条证据已回填上面两张表的「状态 / 处置理由」列。

**修订摘要**

- `packages/executor/src/workerPool.ts`：`WorkerPool.run` 要求 `runId` 带学员标识前缀（缺失或 `learnerKeyOf` 无正长度前缀抛错），去掉自动生成 UUID；去掉 `size` / `activeWorkers()` 内部观察面；补 `unref()` 只在宿主存活期间生效的注释。
- `packages/executor/src/workerPool.test.ts`：3 条（默认 60 秒、前缀解析与拒绝、池拒绝缺前缀/缺 runId）。
- `packages/executor/src/driver.test.ts`：复用/隔离/空闲回改用 `docker ps` 的外部容器集合与容器内标记断言，不再读池内部状态。
- `docs/measurements/worker-reuse.md`：对照表与第 99 行改成「手工容器内对照、不经过 resetCrate」，写明交付路径每次重写源文件、同源码第二次仍重编（170–190 ms 量级）。三个数字未改。
- `docs/measurements/measure-worker-reuse.mjs`：容器发现改用 `docker ps`，不再调池内部访问器。
- `packages/executor/README.md`：前缀要求、`unref()`/`close()` 说明。
- `.scratch/first-release/issues/02f-worker-reuse-and-measurements.md`：验收清单去掉三个数字与「实跑 N ms」；偏离第 1、6 条改准，新增第 8 条（`unref()`）；第 1 轮修订与回归记录。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 runc）**

```sh
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0
pnpm test ; echo "exit=$?"        # exit=0；executor 99 + server 2 + web 9 = 110
pnpm --filter @code-learn/executor build && node docs/measurements/measure-worker-reuse.mjs
```

`pnpm test` 合计 **110 条通过**（executor 99 / server 2 / web 9；executor 10 个文件）。本张 4 条协议缝修订后实跑：复用 1885 ms、重置 1306 ms、隔离 2638 ms、空闲回收 2758 ms。测量脚本复跑 `exit=0`：冷 212 ms、热 172 ms、峰值内存 69.21 MiB（与记录的 218 / 174 / 69.27 同量级；记录里的数字仍是最初那 9 个样本，未改）。

**待第 2 轮复核**：上面 7 条判据的处置与证据（含标准 J-03 的误记驳回），以及回归面（`packages/executor/README.md`、`README.md`、`docs/measurements/worker-reuse.md`、测量脚本）。

## 第 2 轮复核（审查者 reviewer-standards-r2 / reviewer-spec-r2，2026-12-15）

固定点仍为 `75832eafd6ee614ed83c317df8854ffa27491e0e`（未提交工作树）。两轴都是全新独立上下文的只读子代理，模型与实现者不同：标准轴 `reviewer-standards-r2`（workbuddy-own/glm-5.3-flash），规格轴 `reviewer-spec-r2`（workbuddy-own/minimax-m4）。本轮按阶段 4 只做逐条闭环与回归面，不重做全量审查。

**两轴结论：均通过，必修 0 项。** 第 1 轮 7 条判据与实现者核对 M-01 的处置逐条复核成立；本轮新增 4 条判据（标准 N-01；规格 J-05 / J-06 / J-07），均待处置。

### 标准轴复核（reviewer-standards-r2）

第 1 轮 7 条 + M-01 全部闭环成立：标准 J-01 强制前缀（`workerPool.ts:72-77`，池内无 `randomUUID`）、标准 J-02 去掉池内部观察面（全仓 grep `activeWorkers|pool\.size` 零命中，测试与脚本改用 `docker ps`）、标准 J-03 误记驳回（工单与记录无置信区间字样，grep 零命中）、规格 J-01（测量记录 86/99 行已限定手工对照）、规格 J-02（验收清单无三个数字与实跑耗时）、规格 J-03（README 与注释写明 `unref()`/`close()`）、规格 J-04（接受处置已回填）。回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；`pnpm test` 复跑 exit=0，executor 99 + server 2 + web 9 = 110 条全绿（第 1 次跑的 2 条失败见新判据 N-01）；测量脚本复跑冷 230 / 热 187 / 峰值 69.38 MiB，与记录同量级。

**新判据（标准轴）**

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 |
|---|---|---|---|---|---|
| N-01 | 标准 | `packages/executor/src/driver.test.ts:744,887`（复用、空闲回收两条的「新容器集合」断言；同类出现在隔离/空闲回收） | 集合断言对容器收尾时序敏感、偶发红：全量 `pnpm test` 第 1 次跑出 2 条失败（「不同学员标识互不可见」「空闲回收」，均为集合断言多出一个容器，如 `第一次 Run 之后应恰有一个新容器：<uuid1>,<uuid2>`）；单独复跑 `driver.test.ts` 仍 1/7 次失败（run1 失败、run2/3 失败、run4–7 通过）；复现时 `docker ps -a` 事后无残留容器。失败形态是 `docker ps` 恰在上一条用例的 `close()` 尚未 `rm -f` 完成时采样。断言本身合规（正是第 1 轮 J-02 要求的外部可观察断言），脆性是时序问题不是规范违反，不阻塞 | 集合断言前对「容器数稳定」做一次短暂 `waitFor`，或按创建时间过滤；不改断言的外部观察性质 | 已处置（见第 2 轮处置与回归） |

### 规格轴复核（reviewer-spec-r2）

第 1 轮 7 条判据与 M-01 全部闭环成立：规格 J-01 三处改写互相自洽且与代码一致（交付路径没有 31 ms no-op）；规格 J-02 验收清单无 218/174/69.27 与「实跑」，grep 只在 Comments 命中；规格 J-03 README/注释/工单偏离第 8 条同义；规格 J-04 接受处置已回填；标准 J-01/J-02/J-03 的修正静态核对成立。测量记录取样与中位数自洽（9 个样本升序正中为 218 / 174 / 69.27）；环境、代码、`hosted` 小节、引用可达、单独复跑（冷 240 / 热 191 / 峰值 69.27 MiB）与全量自证（110 条）均成立。

**新判据（规格轴）**

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 |
|---|---|---|---|---|---|
| J-05 | 规格 | `docs/measurements/worker-reuse.md:71` | 记录写「两条请求用同一个学员标识，**测试同时断言池里只有一个 worker**」。标准轴 J-02 修完后，测量脚本已不再读池内部状态（无 `size` / `activeWorkers`），现在断言的是 `docker ps` 的新容器集合 `afterCold.length === 1 && afterCold[0] === afterWarm[0]`（`measure-worker-reuse.mjs:95-104`）。这是本轮改过文件里的过期描述——与第 1 轮规格轴 J-01 同类（记录对交付系统的描述与实现不符），不影响三个数字 | 把 :71 改成「脚本从 `docker ps` 的新容器集合断言两次 Run 落在同一个容器上」 | 已处置（见第 2 轮处置与回归） |
| J-06 | 规格（回归面，标准轴 J-02 修法引入） | `docs/measurements/measure-worker-reuse.mjs:64-75`；`packages/executor/src/driver.test.ts:731,744,827,854,884,897` | 容器发现改成宿主全局 `docker ps --format {{.Names}}` + `code-learn-executor-` 前缀差集后，测量脚本与协议缝对**同机并发的另一个执行器进程**不再免疫：别人的容器会被算进「本次新起的容器」，断言 `created.length === 1` 直接红。审查者实测复现：测量脚本与 `pnpm test` 并发时脚本以 `同一标识的两次 Run 没有复用同一 worker：{"afterCold":[c1,c2],"afterWarm":[c2]}` exit=1；同一次并发里 `driver.test.ts`「空闲回收」也以 `第一次 Run 之后应恰有一个新容器：c1,c2` 失败。两者单独跑都全绿 | 接受并写明「本机同时只能跑一个执行器测试/测量进程」这一前提；或把差集基线收窄（如按本进程 session 记录的容器名集合，而不是宿主全局 `docker ps`） | 已处置（见第 2 轮处置与回归） |
| J-07 | 规格 | `.scratch/first-release/issues/02f-worker-reuse-and-measurements.md:18` | J-02 处置的证据 grep（`218|174|69\.27|实跑`）没覆盖 `31 ms`，验收清单第 8 条末尾仍留着一个实现输出数字「源码不变也不会走 31 ms 的 no-op」。它属工单第 8 条要求写清的「原因」内容、不是验收自述，审查者判断**不构成退回**，但与「数字不进验收清单」的边界值得一条处置 | 接受（理由：第 8 条要求写原因，31 ms 是原因的一部分而非验收判据）；或改成不带数字的表述 | 已处置（见第 2 轮处置与回归） |

**第 2 轮实际跑过的命令（两轴，均在 WSL 原生盘 /home/panda/code-learn）**：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test`（标准轴两次、规格轴一次；单独跑全 exit=0，executor 99 + server 2 + web 9 = 110）、`pnpm exec vitest run src/driver.test.ts` 与 `-t '空闲回收'`（标准轴 7 次复现 N-01）、`node docs/measurements/measure-worker-reuse.mjs`（标准轴冷 230 / 热 187 / 峰值 69.38；规格轴 SAMPLES=3 冷 240 / 热 191 / 峰值 69.27）、`docker info`、`docker ps`、若干 grep；并发复现为规格轴把测量脚本与 `pnpm test` 同时跑。

## 第 2 轮处置与回归（实现者，2026-12-15）

人 2026-12-15 对第 2 轮 4 条新判据的批示：标准 N-01 已修、规格 J-05 已修、规格 J-06 已修、规格 J-07 接受。只改了人批「已修」的项。

**修订摘要**

- `packages/executor/src/driver.ts`：`DriverOptions.label?: string`，`docker create` 带 `--label <label>`；`packages/executor/src/workerPool.ts` 每个池自动生成唯一 `containerLabel = code-learn.executor-pool=<uuid>` 并传给 `openWorkerSession`。
- `packages/executor/src/driver.test.ts`：`runningExecutorContainers(label)` 按本池 label 过滤 `docker ps`，新增 `waitForPoolContainers(pool, expected)` 等容器集合稳定后再断言（复用、隔离、空闲回收三条都用它）。
- `docs/measurements/measure-worker-reuse.mjs`：同样按 `pool.containerLabel` 过滤并等待容器集合稳定；新增 `waitForPoolContainers`（用 `node:timers/promises` 的 `setTimeout`，避开 lint 的 no-undef）。
- `packages/executor/src/workerPool.test.ts`：第 4 条断言每个池的 `containerLabel` 唯一且格式正确。
- `docs/measurements/worker-reuse.md` 第 71 行改成「按本池唯一 Docker label 从 `docker ps` 看容器集合，断言两次 Run 落在同一个容器上」。
- `packages/executor/README.md`：补一句每个 `WorkerPool` 自动打唯一 Docker label、测试与测量按它过滤。
- `.scratch/first-release/issues/02f-worker-reuse-and-measurements.md`：第 2 轮修订记录；验收清单/最终计数同步为 executor 100、全仓 111；J-07 接受不改验收清单。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 runc）**

```sh
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0
pnpm test ; echo "exit=$?"        # exit=0；executor 100 + server 2 + web 9 = 111
# 容器断言反复跑
for i in 1 2 3; do pnpm --filter @code-learn/executor exec vitest run src/driver.test.ts -t '空闲回收|互不可见'; done
# 并发验证（两条命令同时在两个进程里跑）
SAMPLES=2 node docs/measurements/measure-worker-reuse.mjs &
SAMPLES=2 node docs/measurements/measure-worker-reuse.mjs &
wait
```

`pnpm test` 合计 **111 条通过**（executor 100 / server 2 / web 9；executor 10 个文件）。本张 4 条协议缝修订后实跑：复用 1633 ms、重置 1316 ms、隔离 2461 ms、空闲回收 2978 ms。容器断言反复跑 3 次均 2/2 通过（隔离 2431/2471/2443 ms、空闲回收 2763/2738/2816 ms）。两个测量脚本并发跑均 `exit=0`（冷 236.5 / 238 ms、热 189 / 189 ms、峰值 69.22 / 69.45 MiB）；记录里的三个数字仍保留最初 9 个样本，未改。

**待第 3 轮复核**：N-01、规格 J-05、规格 J-06 的修正是否成立，规格 J-07 的接受是否已回填，以及回归面（`driver.ts` 的 label 参数、`workerPool.ts` 的 `containerLabel`、测试与测量脚本、README/测量记录）。

## 第 3 轮复核（审查者 reviewer-standards-r3 / reviewer-spec-r3，2026-12-15）

固定点仍为 `75832eafd6ee614ed83c317df8854ffa27491e0e`（未提交工作树）。两轴都是全新独立上下文的只读子代理：标准轴 `reviewer-standards-r3`（workbuddy-own/glm-5.3-flash），规格轴 `reviewer-spec-r3`（workbuddy-own/minimax-m4）。本轮只做逐条闭环与回归面。

**两轴结论：均通过，必修 0 项。** 标准轴本轮无新发现；规格轴新增 1 条判据 **J-08**（措辞过期），待处置。

### 标准轴复核（reviewer-standards-r3）

第 2 轮 4 条判据全部闭环成立：N-01（按本池唯一 label 过滤 + `waitForPoolContainers` 等集合稳定，断言仍能红）、规格 J-05（记录第 71 行与脚本一致）、规格 J-06（3 个测量脚本并发全 exit=0；测量脚本与协议缝并发也全绿）、规格 J-07（接受处置已回填、理由成立）。标准轴特别核对：label 只加在宿主侧 `docker create` 参数首位，未动 02e 加固参数；不是宿主挂载、不进协议；等待有 10 s 超时上界，不会把红变绿。回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；`pnpm test` 第二次 exit=0（executor 100 + server 2 + web 9 = 111）；容器断言 3 次重复跑均通过；`docker ps -a` 无残留。

**标准轴回归残余（非 02f 阻塞，未修）**：`driver.test.ts:655`「编译阶段超过预算」在 250 ms 预算下偶发 `diagnostics.length` 为 0（本轮标准轴第 1 次全量 `pnpm test` 1 次失败，单独复跑两次通过）。这是 **02e 的既有用例**（不属 02f 改过的断言；本工单不修别人的工单），建议转 02e 后续轮次或另开发现处理。

### 规格轴复核（reviewer-spec-r3）

第 2 轮 4 条判据全部闭环成立：标准 N-01（结构性消除时序问题，断言仍能红）、规格 J-05（第 71 行与脚本一致）、规格 J-06（复现上轮失败场景：测量脚本 ∥ `driver.test.ts` 全量两边 exit=0，24/24 通过；测量 ∥ 测量 exit=0）、规格 J-07（处置已回填，不重新裁决）。形态/加固/测量可复现性均未被 label 改动破坏：02e 加固参数原样，label 走 `execFile` 参数数组无注入面；单独 `SAMPLES=3` 冷 227 / 热 195 / 峰值 69.36 MiB，与记录同量级；记录三个数字未回填。全量 `pnpm test` exit=0（executor 100 + server 2 + web 9 = 111）；容器断言 3 次重复跑 3/3；并发后无残留容器。

**新判据（规格轴）**

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 |
|---|---|---|---|---|---|
| J-08 | 规格 | `.scratch/first-release/issues/02f-worker-reuse-and-measurements.md:11` | 验收清单第 1 条仍写「只从容器外部观察（`docker ps` 的**新容器集合**两次相同、恰好一个）」。第 2 轮修法之后，测试断言的已经不是「宿主全局 `docker ps` 的新容器差集」，而是「按本池唯一 Docker label 过滤后的容器集合」（`driver.test.ts:288-318`）。与已修的 J-05 同一类（本轮改过文件里的过期描述），不影响任何判据成立，也不影响三个数字 | 把「`docker ps` 的新容器集合」改成「按本池唯一 Docker label 过滤的容器集合」；或接受（理由：仍是外部观察，措辞差异不影响验收） | 已修 |

**规格轴备注（不单列发现）**：`WorkerPool` 允许调用方自带 `label`（`options.label ?? …`），若给两个池传同一个 label，容器集合过滤会互相串；属调用方选择，`workerPool.test.ts` 仅钉默认唯一性。

**第 3 轮实际跑过的命令（两轴，均在 WSL 原生盘 /home/panda/code-learn，runc）**：`git rev-parse HEAD`；9 个本张文件 md5 对比（全部 SAME）；`pnpm lint` / `pnpm typecheck` / `pnpm build`（exit=0）；`pnpm test`（标准轴两次：1 次 02e 既有时序失败后复跑全绿；规格轴一次 exit=0，executor 100 + server 2 + web 9 = 111）；`vitest run src/driver.test.ts -t '空闲回收|互不可见'` ×3（3/3）；3 个测量脚本并发与「测量脚本 ∥ `driver.test.ts` 全量」并发（均 exit=0）；`SAMPLES=3 node docs/measurements/measure-worker-reuse.mjs`（冷 227 / 热 195 / 峰值 69.36 MiB）；`grep` 与 `docker ps --filter label=code-learn.executor-pool`（无残留）。

## 第 3 轮处置（实现者，2026-12-15）

人 2026-12-15 对 J-08 的批示：**已修**。工单验收清单第 1 条的「`docker ps` 的新容器集合」已改成「按本池唯一 Docker label 过滤的容器集合」（只改这一处措辞，无代码改动）。标准轴本轮无新发现。标准轴复核清单里的 `driver.test.ts:655`「编译阶段超过预算」偶发（`diagnostics.length` 为 0）是 **02e 的既有用例**，不属本张、未修改，留给 02e 后续或另开发现。

## 第 4 轮复核（审查者 reviewer-standards-r4 / reviewer-spec-r4，2026-12-15）

固定点仍为 `75832eafd6ee614ed83c317df8854ffa27491e0e`（未提交工作树）。两轴都是全新独立上下文的只读子代理：标准轴 `reviewer-standards-r4`（workbuddy-own/glm-5.3-flash），规格轴 `reviewer-spec-r4`（workbuddy-own/minimax-m4）。本轮只做 J-08 闭环与回归面。

**两轴结论：均通过，必修 0 项，新增判据 0 项。**

- 标准轴：J-08 成立（工单第 11 行只改了这一处措辞、无代码改动，与 `driver.test.ts` 按 `containerLabel` 过滤 + `waitForPoolContainers` 的断言一致）；第 1–3 轮全部判据维持闭环。回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；`pnpm test` exit=0（executor 100 + server 2 + web 9 = 111，10 个测试文件）；容器断言 3/3 通过；`SAMPLES=2` 测量脚本 exit=0（冷 256.5 / 热 215.5 / 峰值 69.58 MiB）；无过期措辞残留、无残留容器。
- 规格轴：J-08 成立（工单第 11 行 = 测试 `driver.test.ts:288-318,758-775` = 脚本 :68-105 = 记录 :71），J-05/J-06/J-07 与前轮各判据维持闭环；全量 `pnpm test` 两次均 111 条全绿（本张 4 条：复用 1875 ms、重置 1518 ms、隔离 2761 ms、空闲回收 3128 ms）；测量脚本复跑冷 238.5 / 热 189.5 / 峰值 69.425 MiB，与记录同量级，三个数字未被回填；记录 13 处相对链接全部可达；`README.md:9,38` 与 `packages/executor/README.md:22,39` 的引用与代码一致；容器断言 3 次 3/3、无残留；交付判据齐备（必修 0、判据各有处置、自证命令可复跑、偏离 8 条与「发现但没动的」2 条已点名）。
- 两轴均记录了同一项非阻塞遗留：`driver.test.ts:655`「编译阶段超过预算」偶发 `diagnostics.length` 为 0 属 **02e 既有用例**，不属 02f，本张未修，建议转 02e 后续或另开发现。
- **收尾**：工单与报告的 `Status:` 由实现者按两轴结论代填为 `ready-for-human`，进入阶段 5 由人核。
