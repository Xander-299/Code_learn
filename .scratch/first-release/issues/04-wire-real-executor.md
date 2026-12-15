# 04: 接通真实执行器

**What to build:** 把 03 的假执行器换成 02f 交付的真执行器。**浏览器 → 后端 → 沙箱 → 编译器 → 页面**第一次真正贯通：学员改的代码真的在隔离环境里编译，页面上显示的是真诊断。

这是整个项目的风险顶点。做完这一张，「能不能做成」就不再是假设。

**Blocked by:** 02f, 03

**Status:** ready-for-human

- [x] 页面点「运行」后，反馈来自真实编译，不是替身 —— `apps/server/src/run/realExecutor.integration.test.ts` 用真 `WorkerPool` + 真 Docker 容器跑 `/api/run`（语法错误 → `compile_error`、能编译 → `passed`）；生产入口 `apps/server/src/index.ts` 走 `buildApp()` 默认的真执行器。`pnpm --filter @code-learn/server test` 的真执行器接缝全绿（命令与输出见 Comments）。
- [x] 一段语法错误的代码能看到真实 `rustc` 的诊断原文与行号 —— 上述 `realExecutor.integration.test.ts`「语法错误经 /api/run 返回真实 rustc 的 compile_error」断言 `rendered` 含 `src/main.rs:2:20`、`spans` 有第 2 行第 20 列、`toolchain` 以 `rustc 1.83.0` 开头；真执行器接缝全绿（见 Comments）。
- [x] 一段死循环的代码会被终止，学员看到明确的超时措辞，而不是空白或无限转圈 —— 本张在测试专用注入下证明：`realExecutor.integration.test.ts`「一段死循环的代码会被运行阶段终止，HTTP 响应是 timeout」用真运行阶段断言响应 `status: timeout`、记录里 `runMs` 非 `null`；`FeedbackPanel.test.tsx` 断言 `timeout` 渲染「超时」而不是平台出错的文案。**生产路径**（`tests` 来自题库、注入 Hidden Test）的同一验收转 06（第 1 轮审查 R-01，`06-two-judging-modes-and-test-injection.md` 已加验收行）。
- [x] 平台自身的失败与学员代码的失败在界面上**可区分** —— 执行器的 `test_error` 原样进入契约；`realExecutor.test.ts`「worker 起不来时（平台失败）落 test_error」断言沙箱启动失败是 `test_error` 且没有学员 Diagnostic；`FeedbackPanel.test.tsx`「平台自身的失败与学员代码的失败用不同状态文案」断言 `test_error` 显示「运行环境出错」、`compile_error` 显示「编译失败」。
- [x] 每次运行的耗时被记录，冷/热两条路径都能看出差别 —— `realExecutor.ts` 每次 Run 调 `recordRun`（`compileMs`、`runMs`、`durationMs`、`elapsedMs`、`worker: cold|warm`），`app.ts` 把它接到 Fastify 的 `run` 日志；`realExecutor.test.ts`「每个 Run 都记录耗时与冷/热路径」与 `realExecutor.integration.test.ts`「同一学员标识的第二次 Run 走热路径」断言两条记录分别是 `cold` / `warm`、耗时都大于 0。
- [x] 恶意输入（fork 炸弹、巨量输出）不会影响服务对其他人可用 —— 本张在测试专用注入下证明：`realExecutor.integration.test.ts`「fork 炸弹与巨量输出被沙箱收掉，服务对另一个学员仍然可用」：两个恶意 Run 都是 `timeout`（巨量输出同时置位 `truncated.stdout`），随后 `/api/health` 仍 200、另一个学员的正常 Run 仍 `passed`。**生产路径**的同一验收转 06（第 1 轮审查 R-01，`06-two-judging-modes-and-test-injection.md` 已加验收行）。

## Comments

### 2026-12-15 交付（实现者记录）

**做了什么**

- `apps/server/src/run/realExecutor.ts`（新）把 02f 的 `WorkerPool` 接到 03 的 `RunExecutor` 缝：每次 Run 用 `WorkerPool.runWithInfo`，把执行器五种状态、**Diagnostic**、`stdout`/`stderr`、截断标记、工具链原样映射到 `docs/spec.md` §5.2 的 **Feedback** 契约；`durationMs` 用执行器的 `compileMs + runMs`（没跑运行阶段只算编译）合成；响应的 `runId` 一律用 API 层的 `runId`，不是 worker 池带学员标识前缀的 `runId`。
- `apps/server/src/run/realExecutor.ts` 每次 Run 记一条 `RunRecord`：`compileMs` / `runMs` / `durationMs` / `elapsedMs` / `worker: cold|warm`。`apps/server/src/app.ts` 默认用真执行器并把记录接到 `app.log.info(record, 'run')`；`apps/server/src/index.ts` 去掉假执行器与 `FAKE_RUN_STATUS`，只走真执行器。`app.close()` 通过 `onClose` 回收 worker 池。
- `packages/executor/src/workerPool.ts` 增加 `runWithInfo`（`run` 语义不变）报告本次 Run 是新建了 worker（冷）还是复用了常驻 worker（热）；`packages/executor/src/index.ts`、`package.json` 的 `exports`/`types` 与 `tsconfig.build.json` 的 `declaration` 让后端能以包名引用执行器。
- 学员标识来自不可信输入，进入 `WorkerPool` 的 `runId` 前缀前把 `%` 与 `:` 转义，两个不同的学员标识不会共享 worker（`realExecutor.test.ts` 有断言）。
- 配置：`apps/server/package.json` 依赖 `@code-learn/executor`；server 的 typecheck 通过 `paths` 指向执行器源码、测试通过 Vitest alias 指向执行器源码，构建产物仍走执行器 `dist/`；根 `pnpm dev` 先构建执行器（容器里跑的是 `dist/worker.js`）。
- 测试：`apps/server/src/run/realExecutor.test.ts`（确定性，13 条）、`apps/server/src/run/realExecutor.integration.test.ts`（真容器，4 条，Docker/镜像缺失时跳过并打印原因）、`apps/web/src/components/FeedbackPanel.test.tsx` 增加平台失败与超时文案断言；删除仅供 `FAKE_RUN_STATUS` 使用的 `fakeStatusFromValue` 及其测试，假执行器保留为测试替身。
- 文档：`README.md` 更新当前状态、本地开发前提（Docker + 镜像）与下一步；`packages/executor/README.md` 补 `runWithInfo` 与 `src/index.ts`。

**怎么验证的（全部在 WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm install ; echo "exit=$?"     # workspace 链接已就绪
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0
pnpm test ; echo "exit=$?"        # exit=0；executor 100 + server 42 + web 18 = 160 条
```

真执行器接缝（`pnpm --filter @code-learn/server test`，Docker/runc 与镜像可用时）：

```
 ✓ 真执行器接缝：HTTP → 真 worker → 真编译器 (4)
   ✓ 语法错误经 /api/run 返回真实 rustc 的 compile_error：诊断原文、行号与 API 的 runId
   ✓ 能编译的代码返回 passed；同一学员标识的第二次 Run 走热路径，两次都记录耗时与冷/热
   ✓ 一段死循环的代码会被运行阶段终止，HTTP 响应是 timeout 而不是空白或挂住
   ✓ fork 炸弹与巨量输出被沙箱收掉，服务对另一个学员仍然可用
Test Files  4 passed (4)
Tests  42 passed (42)
```

**偏离规格 / 字面的地方（点名）**

1. **`tests: null` 直到 06**：题库在 05、**Hidden Test** 注入在 06，所以本张的真执行器每次 Run 都不带测试、只编译；`status: passed` 现在等价于「编译通过」，不是「全部 Hidden Test 通过」。`realExecutor.ts` 预留了逐条测试的映射，**Test Label** 暂时放测试函数名（06 会用题库的标签替换）。
2. **执行器仍在 Web 进程内**：本张只是把 `RunExecutor` 缝换成真 `WorkerPool`；`docs/spec.md` §8 与 ADR 0002 要求的独立 runner 进程与 unix socket 由工单 12 落地，本张不提前造。
3. **`WorkerPool` 新增 `runWithInfo`**：为了给每次 Run 标注冷/热路径（02f 只给 `run`，返回值没有路由信息）；`run` 的行为与返回形状不变，新增方法在 `packages/executor/src/workerPool.ts` 与 README 里写明。
4. **测试专用注入包装**：死循环、fork 炸弹与巨量输出的 HTTP 用例为了走到运行阶段，用测试专用的 `WorkerPoolLike` 包装在源码带 `// 04-hostile:` 标记时附上一段 Hidden Test（`runMs` 预算 1500 ms）；生产路径没有这个包装、仍然 `tests: null`。
5. **超时文案仍是 03 的短状态词**：`FeedbackPanel` 的 `timeout` 只显示「超时」；07 的专门说明（死循环/死锁建议）与视觉区分未提前做（03 偏离第 8 条已转 07）。
6. **生产入口不再支持 `FAKE_RUN_STATUS`**：03 的假执行器保留为测试替身（`createFakeExecutor`），但 `index.ts` 只接真执行器；README 已同步删除环境变量说明。
7. **本轮新增/修改了 02f 的包**：`WorkerPool.runWithInfo` 与 `src/index.ts` 是 04 为接线对 02f 交付的包做的最小扩展，02f 的既有测试与行为未改。

**发现但没动的（点名，留给后面）**

- **`passed` 对 `judge: tests` 的题不代表隐藏测试全绿**：等 06 注入 **Hidden Test** 后才会改变；本张不提前写题库。
- **浏览器里对真 server 的视觉验收**仍只有 jsdom 测试与 `app.inject()` 的真执行器接缝，没有无头浏览器；与 01/03 的验收口径一致。
- **真执行器接缝在 GitHub 托管 runner 上跳过**（没有 Docker 与 1.3 GB 镜像），与执行器协议缝相同；解析缝与服务端确定性用例照常在 CI 跑。

### 2026-12-15 第 1 轮审查后的修订（实现者记录）

第 1 轮审查报告：`.scratch/first-release/reviews/04-wire-real-executor.md`（标准轴通过、0 必修；规格轴 2 必修；判据 10 项）。只改了人 2026-12-15 批「已修」的判据项，必修项按规则转出：

- **R-01（转 06）**：04 验收第 3、6 条改成「测试专用注入下证明；生产路径转 06」；`06-two-judging-modes-and-test-injection.md` 加「生产路径下死循环 → `timeout`」「生产路径下 fork 炸弹与巨量输出被沙箱收掉、另一个学员仍能拿到反馈」两条验收。
- **R-02（转 10）**：`10-rate-limit-and-queue.md` 加「单次 Run 服务端时限 ≤ 30 秒、worker 不回话不无限挂住」验收。
- 标准 J-03 已修（`recordRun` 失败在宿主 stderr 留一行）；标准 J-04 已修（panic 断言改成 `?.panic`）；标准 J-05 已修（Diagnostic key 加 `code`）；规格 J-01 已修（验收清单删测试条数）；规格 J-05 已修（README 补单独起 server 前先构建执行器）。规格 J-02 转 10（`learnerId` 长度上限与全局并发上限）。其余判据按人批示接受（标准 J-01/J-02 非本张交付；规格 J-03 不修别人的工单；规格 J-04 本张只证恶意 Run 被收掉）。
- 回归（WSL 原生盘）：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 均 exit=0；executor 100 + server 42 + web 18 = 160 条通过；无残留执行器容器。

### 2026-12-15 第 2 轮复审（reviewer-standards-r2 / reviewer-spec-r2）

两轴均按阶段 4 只做逐条闭环与回归面。第 1 轮必修 R-01（转 06）、R-02（转 10）复核成立；10 条判据处置均已回填，人批「已修」的 5 项证据复核成立；新增必修 0 项、判据 0 项。回归：`pnpm test` exit=0（executor 100 / server 42 / web 18，共 160 条），`pnpm lint` / `pnpm typecheck` / `pnpm build` exit=0；`docker ps` 无残留执行器容器。结论：通过，必修清零，`Status` 代填为 `ready-for-human`。
