# 02f: 复用 worker 并量出三个数字

**What to build:** 同一个学员标识的连续 **Run** 交给同一个常驻 worker：构建目录跨 Run 保留（那是增量编译状态），源码每次重置，空闲 60 秒回收，产物不跨标识复用。然后在这条热路径上实测并记录三个数字——**冷编译**、**同一 worker 内第二次编译**、**编译阶段峰值内存**。这三个数字是整条 02 链唯一该被记住的输出，所以它排在最后，不被前面的活挤掉。

**规格：** [executor-contract/spec.md](../../executor-contract/spec.md) —— 「worker 生命周期」「必须产出的测量」两节。

**Blocked by:** 02e

**Status:** ready-for-human

- [x] 同一标识连续两次 Run 复用同一 worker 与同一构建目录 —— `src/driver.test.ts`「同一学员标识的连续两次 Run 复用同一个 worker 与同一个构建目录」：同一个 `runId` 前缀（`reuse-a:`）连发两次 Run，只从容器外部观察（按本池唯一 Docker label 过滤的容器集合两次相同、恰好一个），且第二次 Run 的 **Hidden Test** 能读到第一次写进 `/work/crate/target/reuse-marker` 的内容。实现是 `src/workerPool.ts` 的 `WorkerPool`。
- [x] 上一次 Run 写的源码不会出现在下一次（源码每次重置，磁盘不重置） —— `src/driver.test.ts`「上一次 Run 的源码、残留文件与符号链接不会出现在下一次，构建目录仍保留」：第一次 Run 留下 `src/main.rs` 的旧源码标记、写 `src/old_helper.rs`，并把 `src/main.rs` 换成指向 `/tmp/poisoned-main` 的符号链接；第二次 Run 断言旧标记与 `old_helper.rs` 都不在、当前源码在新文件里、`main.rs` 不是符号链接、`/tmp/poisoned-main` 未被改写，同时 `target/reuse-marker` 仍在。`src/worker.ts` 的 `resetCrate` 清掉 `/work/crate` 下除 `target/` 之外的一切，再用 `O_CREAT | O_EXCL | O_NOFOLLOW` 写 `Cargo.toml` 与 `src/main.rs`。
- [x] 空闲 60 秒回收，时长可配 —— `src/workerPool.test.ts`「默认空闲回收是规格的 60 秒」钉住 `DEFAULT_IDLE_RECYCLE_MS === 60_000`；`src/driver.test.ts`「空闲回收：超过配置的空闲时长后回收 worker，同一个标识的下一次 Run 起新 worker」用 `idleRecycleMs: 400` 证明有效、超时后旧容器被 `docker rm` 掉且同一个标识下一次 Run 拿到新容器。
- [x] 不同标识的 worker 与构建产物互不可见 —— `src/driver.test.ts`「不同学员标识的 worker 与构建产物互不可见」：`isolation-a` 写下自己的标记，`isolation-b` 断言看不到它并写自己的标记，`isolation-a` 再跑时只看得到自己的标记、看不到 `b` 的；同时用 `docker ps` 确认两个标识各有一个容器、A 的第二次 Run 不新建容器。
- [x] 三个数字写进 `docs/` 下新建的测量记录，并从 README「当前状态」链到它 —— 新文件 [`docs/measurements/worker-reuse.md`](../../docs/measurements/worker-reuse.md) 里有三个数字；`README.md` 的 `## 当前状态` 里有到它的链接；`grep -n 'docs/measurements' README.md` 命中当前状态那一段与文档地图。
- [x] 测量记录写明 runtime 档位、平台、机器、所用代码、取样次数与取中位数的方式 —— 记录的「测量的是什么」节有环境表（`local`/`runc`、WSL2 Ubuntu 24.04.5、内核、CPU/内存、Docker、镜像、工具链）、`SOURCE_A` / `SOURCE_B` 与 **Hidden Test** 全文、「怎么测的」节写明每项 9 个样本、升序取正中间的中位数，并逐个说明冷/热/峰值内存的取法。
- [x] 测的是实际部署的 runtime 档（本机 `runc`），并明确写下这些数字不能代表 `hosted` 档 —— 记录的环境表写的是 `local`（`runc`），并有独立小节「不能把这些数字当成 `hosted` 档的数字」：引 ADR 0009 的 gVisor `ptrace` 实测，写明将来切 `hosted` 必须重新测量。
- [x] 若热编译没有明显快于冷编译，把原因查清楚写下来，而不是只报一个数字 —— 记录里有独立小节「为什么热编译没有明显快于冷编译」：同镜像同 runtime 的手工对照实验（不经过 `resetCrate`）、`target/debug/incremental/` 存在、改源码后 cargo 仍输出 `Compiling exercise`；结论是单文件单 crate、无依赖，增量编译没有别的模块可复用，改动后仍要重新编译并链接，cargo 自身固定开销不随增量消失；并写明交付路径每次 Run 都重写文件，源码不变也不会走 31 ms 的 no-op。

## Comments

### 2026-12-15 交付（实现者记录）

**做了什么**

- **`src/workerPool.ts`（新）**：`WorkerPool` 按学员标识管理常驻 `WorkerSession`。学员标识取 `runId` 第一个 `:` 之前的前缀（`<学员标识>:<本次 Run 的编号>`）；池强制要求带这个前缀的 `runId`，缺失或没有正长度前缀会报错，只在宿主侧使用、不进协议。同一个标识的 Run 串行复用同一个 Execution Sandbox；`active` 计数保证有 Run 在跑时不回收；最后一次 Run 结束后等 `idleRecycleMs`（默认 `DEFAULT_IDLE_RECYCLE_MS = 60_000`，可配）再删条目并 `close` 容器，定时器 `unref()`（因此空闲回收只在宿主进程存活期间生效，调用方收尾必须 `close()`）；`close()` 收掉全部 worker。每个池自动给容器打一个唯一 Docker label（`containerLabel`），`driver.ts` 的 `DriverOptions.label` 把它传给 `docker create --label`，宿主侧测试与测量按它过滤本池容器。容器起不来时和 `runInSandbox` 一样返回一份 `test_error` 的 **Feedback**，原因走日志。
- **`src/worker.ts`**：`writeCrate` 换成 `resetCrate`。每次 Run 清掉 `/work/crate` 下除 `target/` 之外的一切（`Cargo.toml`、`src/`、上一 Run 留下的任意文件），保留 `target/` 作为跨 Run 的增量编译状态，再用 `O_CREAT | O_EXCL | O_NOFOLLOW` 写全新的 `Cargo.toml` 与 `src/main.rs`。删除逐项 `lstat`、不跟随符号链接；`/work/crate` 或 `target/` 本身若被换成符号链接先拆掉（ADR 0003 的后果条款）。
- **测试**：`src/driver.test.ts` 加 4 条协议缝用例（复用 worker 与构建目录、源码重置与符号链接、不同标识隔离、空闲回收），容器同一性只从 `docker ps` 的外部状态断言（按本池唯一 label 过滤，并等容器集合稳定）；新增 CI 可跑的 `src/workerPool.test.ts` 4 条（默认 60 秒、`runId` 前缀解析与拒绝、池拒绝缺前缀/缺 runId、唯一容器 label）。executor 从 92 条到 **100** 条，全仓从 103 到 **111** 条。
- **文档**：新增 `docs/measurements/worker-reuse.md` 与可复跑的 `docs/measurements/measure-worker-reuse.mjs`；`README.md` 的「当前状态」加了测量记录链接（文档地图也挂了一行）；`packages/executor/README.md` 加 `src/workerPool.ts` 文件表行与「worker 复用（02f）」一节，删掉「还没有的」里的 02f 那条。

**怎么验证的**（全部在 WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）

```sh
pnpm lint ; echo "exit=$?"        # eslint .
pnpm typecheck ; echo "exit=$?"   # 三个包
pnpm build ; echo "exit=$?"       # 三个包（协议缝与测量脚本用编好的 dist/）
pnpm test ; echo "exit=$?"        # executor 100 + server 2 + web 9
```

四条均 `exit=0`；`pnpm test` 合计 **111 条通过**（executor 100 / server 2 / web 9），executor 10 个测试文件。协议缝 24 条全绿，本张新增的 4 条：

```
 ✓ 同一学员标识的连续两次 Run 复用同一个 worker 与同一个构建目录 1633ms
 ✓ 上一次 Run 的源码、残留文件与符号链接不会出现在下一次，构建目录仍保留 1316ms
 ✓ 不同学员标识的 worker 与构建产物互不可见 2461ms
 ✓ 空闲回收：超过配置的空闲时长后回收 worker，同一个标识的下一次 Run 起新 worker 2978ms
```

测量（`pnpm --filter @code-learn/executor build` 后）：

```sh
node docs/measurements/measure-worker-reuse.mjs
```

```
{"samples":9,"toolchain":"rustc 1.83.0 (90b35a623 2024-11-26)",
 "coldCompileMs":{"median":218},
 "warmCompileMs":{"median":174},
 "compilePhasePeakMemoryMiB":{"median":69.27},
 "warmColdRatio":0.798}
```

**偏离规格 / 字面的地方（点名）**

1. **学员标识的分隔符由本张定，且池强制要求带前缀的 `runId`**：规格只说「工单 02 阶段用 `runId` 前缀模拟」，没写分隔符。这里取 `runId` 第一个 `:` 之前的部分（`<学员标识>:<本次 Run 的编号>`）；`runId` 缺失或没有正长度前缀时池直接报错（`runInSandbox` 的单次调用不变，仍可省略 `runId`）。只在宿主侧使用、不进协议。写在 `src/workerPool.ts`、`packages/executor/README.md` 与本工单。
2. **复用入口是新的 `WorkerPool`，`runInSandbox` 仍是一次调用起停容器**：单次调用（CLI 演示与既有测试）保持原语义；「同一个学员标识连续 Run 交给同一个常驻 worker」由 `WorkerPool` 承担，04 接真执行器时用它。
3. **每次 Run 重置的范围比「覆盖 `Cargo.toml` 与 `src/main.rs`」大**：`resetCrate` 清掉 `/work/crate` 下除 `target/` 之外的所有条目（含 `Cargo.lock` 与上一 Run 留下的任意文件），以此收口 02c「发现但没动的」第 7 条（同一会话残留文件）；`target/` 保留。代价是 `Cargo.lock` 每次重新生成（本 crate 无依赖，影响可忽略；测量数字就是在这个行为下取的）。
4. **重置路径不跟随符号链接**：删除逐项 `lstat`，写入用 `O_CREAT | O_EXCL | O_NOFOLLOW`；`/work/crate` 与 `target/` 本身被换成符号链接时先拆掉再建真目录。这是 ADR 0003 后果条款与 `docs/spec.md` §6.4 的要求，工单验收没有单列，但跨 Run 复用让它从「每会话一次」变成「每个 Run 都走」。
5. **峰值内存的测法是定义过的容器高水位**：取编译阶段所在 Execution Sandbox 容器的 cgroup v2 `memory.peak`（含 worker 的 Node 进程，不是 `rustc` 单独进程的 RSS）；用 `tests: null` 的只编译 Run 把读数限定在编译阶段，因此这份读数不含注入的 **Hidden Test** 模块与运行阶段。测量记录里写明了这个定义。
6. **热编译测的是「改过一行源码」的第二次 Run**：交付路径每次 Run 都重写 `Cargo.toml` 与 `src/main.rs`，即使请求源码不变，文件 mtime 变化也让 cargo 重新编译（经 `WorkerPool` 实测仍在 170–190 ms 量级）；记录里的 31 ms 只是**不经过 `resetCrate` 的手工对照**，用来说明 cargo 自身的固定开销，不是交付路径能走的 no-op。三个数字采用改过源码的 174 ms。
7. **测量脚本放在 `docs/measurements/measure-worker-reuse.mjs`**（跟随所属测量记录，按 `docs/file-layout.md`）；`README.md` 的文档地图加了一行 `docs/measurements/` 入口。
8. **空闲回收只在宿主进程存活期间生效**：定时器用了 `unref()`，短命进程不会因它被吊到 60 秒；代价是宿主进程退出后容器不会被自动回收，调用方收尾必须显式 `close()`。写在 `packages/executor/README.md` 与 `src/workerPool.ts` 注释里。

**发现但没动的（点名，留给后面）**

1. **宿主侧看门狗仍没有**（02e「发现但没动的」第 1 条的延续）：worker 进程自身彻底挂起时，`WorkerSession.run` 仍会一直等；现在 worker 常驻，同一个标识后续的 Run 会排在它后面。这不在 02f 的验收清单里，本张不扩范围，留给后续判断。
2. **容器意外死掉后池里的条目要到空闲回收才被摘掉**：`WorkerSession` 没有暴露「还活着没有」，`WorkerPool` 无法在下次 Run 前立刻重建；期间该标识的 Run 会得到 `test_error` 并如实记日志。是否要加会话健康检查留给后续。

### 2026-12-15 第 1 轮审查后的修订（实现者记录）

第 1 轮两轴均**通过**、必修 0 项；7 条判据按人 2026-12-15 的批示处置（报告见 `reviews/02f-worker-reuse-and-measurements.md`）。只动了人批「已修」的项。

| ID | 轴 | 处置 | 落点 / 证据 |
|---|---|---|---|
| J-01 | 标准 | 已修 | `WorkerPool.run` 强制要求带学员标识前缀的 `runId`（缺失或 `learnerKeyOf` 无正长度前缀都报错），去掉自动生成 UUID；`packages/executor/src/workerPool.test.ts` 加第 3 条（3 条全绿），`README.md` 同步。 |
| J-02 | 标准 | 已修 | `workerPool.ts` 去掉 `size` / `activeWorkers()` 内部观察面；`driver.test.ts` 的复用、隔离、空闲回收三条改成只从 `docker ps` 的新容器集合与容器内标记断言；测量脚本也改用 `docker ps` 找容器。`pnpm --filter @code-learn/executor test` 24 条协议缝全绿（复用 1885 ms、隔离 2638 ms、空闲回收 2758 ms）。 |
| J-03 | 标准（+ 实现者 M-01 核对） | 驳回（误记） | 两处文件没有「95% 置信 / ±6 ms / ±4 ms」字样（`Select-String -Pattern '95%\|±\|置信'` 无命中），无内容可改；按人 2026-12-15 的批示关闭。 |
| J-01 | 规格 | 已修 | `docs/measurements/worker-reuse.md` 的对照表与第 99 行改成「手工在容器内连续调用 `cargo`，不经过 `resetCrate`」；写明交付路径每次 Run 重写源文件、mtime 变化让 cargo 仍重新编译，经 `WorkerPool` 实测同源码第二次仍在 170–190 ms 量级（审查者探针 177 ms）。 |
| J-02 | 规格 | 已修 | 验收清单删掉三个数字与「实跑 N ms」，只留判据；三个数字与测试耗时留在 `## Comments`。`Select-String -Pattern '218\|174\|69\.27\|实跑'` 只命中 Comments 的测量输出与偏离说明。 |
| J-03 | 规格 | 已修 | `packages/executor/README.md` 的「worker 复用（02f）」与工单偏离第 8 条写明：`unref()` 下空闲回收只在宿主进程存活期间生效，调用方收尾必须显式 `close()`；`workerPool.ts` 注释同步。 |
| J-04 | 规格 | 接受 | 已点名（偏离第 2 条）；`runInSandbox` 与 CLI 演示保持单次调用语义，04 接真执行器时改用 `WorkerPool`。 |

**回归（修订后）**：WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`，`pnpm test` 合计 **110 条通过**（executor **99** / server 2 / web 9）；`node docs/measurements/measure-worker-reuse.mjs` 复跑 `exit=0`（冷 212 / 热 172 / 峰值 69.21 MiB，与记录的 218 / 174 / 69.27 同量级）。

### 2026-12-15 第 2 轮审查后的修订（实现者记录）

第 2 轮两轴均**通过**、必修 0 项；4 条新判据按人 2026-12-15 的批示处置：标准 N-01 已修、规格 J-05 已修、规格 J-06 已修、规格 J-07 接受。只动了人批「已修」的项。

| ID | 轴 | 处置 | 落点 / 证据 |
|---|---|---|---|
| N-01 | 标准 | 已修 | 容器观察改为按本池唯一 Docker label 过滤（`driver.ts` 的 `DriverOptions.label` → `docker create --label`；`workerPool.ts` 自动生成 `containerLabel`），`driver.test.ts` 的容器集合断言前等 `waitForPoolContainers`；同进程反复跑（`vitest run src/driver.test.ts -t '空闲回收|互不可见'` ×3）3/3 通过。 |
| J-05 | 规格 | 已修 | `docs/measurements/worker-reuse.md` 第 71 行改成：按本池唯一 Docker label 从 `docker ps` 看容器集合，断言两次 Run 落在同一个容器上。 |
| J-06 | 规格 | 已修 | 与 N-01 同一改动：测试与测量脚本不再对宿主全局 `docker ps` 做差集，只过滤本池 label；两个测量脚本并发跑（各 `SAMPLES=2`）均 `exit=0`（冷 236.5 / 238 ms、热 189 / 189 ms、峰值 69.22 / 69.45 MiB）。 |
| J-07 | 规格 | 接受 | 工单第 8 条末尾的「31 ms」是第 8 条要求写清的「原因」内容、不是验收判据；不改验收清单。 |

**回归（第 2 轮修订后）**：`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 `exit=0`；`pnpm test` 合计 **111 条通过**（executor **100** / server 2 / web 9；本张协议缝 24 条全绿：复用 1633 ms、重置 1316 ms、隔离 2461 ms、空闲回收 2978 ms）。测量脚本已复跑（见 J-06），记录里的三个数字仍保留最初 9 个样本未改。

### 2026-12-15 第 3 轮审查后的修订（实现者记录）

第 3 轮两轴均**通过**、必修 0 项；规格轴新判据 J-08 按人 2026-12-15 的批示「已修」：验收清单第 1 条的「`docker ps` 的新容器集合」改成「按本池唯一 Docker label 过滤的容器集合」。标准轴备注的 `driver.test.ts:655`「编译阶段超过预算」偶发是 **02e 的既有用例**，不属本张（本张不修别人的工单，留给 02e 后续或另开发现）。无代码改动，回归以第 2 轮修订后结果为准。

### 2026-12-15 第 4 轮复核（审查者 reviewer-standards-r4 / reviewer-spec-r4）

两轴均**通过**，必修 0 项、新增判据 0 项。J-08 的措辞修订复核成立（与 `driver.test.ts` 按 `containerLabel` 过滤 + `waitForPoolContainers`、脚本与测量记录一致）；第 1–3 轮全部判据维持闭环。回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 `exit=0`；`pnpm test` 两次均 **111 条通过**（executor 100 / server 2 / web 9，10 个测试文件）；容器断言 3 次 3/3；`SAMPLES=2` 测量脚本 `exit=0`（冷 238.5 / 热 189.5 / 峰值 69.425 MiB 等，与记录同量级）；无残留容器。`Status` 改为 `ready-for-human`，交付条件满足，进入阶段 5 由人核。
