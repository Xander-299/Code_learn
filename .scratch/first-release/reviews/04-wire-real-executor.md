# 04-wire-real-executor 审查报告（第 1 轮）

Status: ready-for-human
固定点: `75832eafd6ee614ed83c317df8854ffa27491e0e`（HEAD；交付未提交，是工作树）
审查日期: 2026-12-15
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec（workbuddy-own/minimax-m4）
审查范围: 本张 04 交付：`apps/server/src/run/{realExecutor.ts, realExecutor.test.ts, realExecutor.integration.test.ts}`（新）、`apps/server/src/run/executor.ts`、`apps/server/src/app.ts`、`apps/server/src/index.ts`（恢复为 HEAD 的无假执行器版本）、`apps/server/package.json`、`apps/server/{tsconfig.json, tsconfig.build.json, vitest.config.ts}`、`packages/executor/src/{workerPool.ts, index.ts}`、`packages/executor/{package.json, tsconfig.build.json, README.md}`、`apps/web/src/components/FeedbackPanel.test.tsx`、根 `package.json`、`pnpm-lock.yaml`、`README.md`、工单 04 自身
未纳入: 02a–02f 与 03 的既有交付（`packages/executor` 其余文件、`apps/server/src/run/{fakeExecutor,route,route.test,contract}.ts`、`apps/web` 其余文件、`fixtures/executor/*`、`docs/measurements/*`、`docs/setup/*`、`docs/spec.md`、`AGENTS.md`、`docs/agents/*`、`docs/file-layout.md`、`eslint.config.js`、`pnpm-*/` 等）；01 骨架；05 起的后续工单

结论: 第 1 轮**不通过**（规格轴必修 2 项：R-01、R-02；判据 10 项）→ 第 2 轮复审**通过**（必修清零，判据 10 项全部有处置）

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是看起来不对但需要判断，不阻塞交付，但每一条都要有处置。流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/agents/` 下的规则、`docs/file-layout.md`、`docs/adr/`，以及本批交付文件的直接引用方。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、工单 04、`.scratch/first-release/spec.md`、`docs/spec.md` 的「5. Run 协议」「7. 前端」、`docs/specs/0001-first-release.md` 的「Feedback 契约」，以及引到的 ADR（0002 / 0003 / 0005 / 0006 / 0008 / 0009）。
3. 两个轴都是只读：只把发现作为最终回答交回，不修改仓库里的任何文件。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 规格 | `.scratch/first-release/issues/04-wire-real-executor.md:13,16`；`apps/server/src/run/realExecutor.ts:68`；`realExecutor.integration.test.ts:68-82` | 生产路径把 `tests` 写死为 `null`（`realExecutor.ts:68`），运行阶段永不进入。验收第 3 条「一段死循环的代码会被终止，学员看到明确的超时措辞，而不是空白或无限转圈」与第 6 条「恶意输入（fork 炸弹、巨量输出）不会影响服务对其他人可用」只在测试专用的 `poolWithHostileTests()` 包装下成立——那个包装在源码带 `// 04-hostile:` 标记时才注入一段 Hidden Test，并把 `runMs` 预算改成 1500 ms；生产入口没有它。实测生产入口（`node apps/server/dist/index.js` + `buildApp()` 默认执行器）：死循环 `fn main(){ loop { sleep } }` → `200 passed`（`durationMs 430`、`runMs null`），学员看到的是「通过」；写在 `main` 里的 fork 炸弹/刷屏输出根本不执行。偏离清单第 4 条点了名，但**没有把这两条验收转给任何工单**：`06-two-judging-modes-and-test-injection.md:9-14` 的六条验收里没有「生产路径下死循环被终止并返回 `timeout`」或「生产路径下 fork 炸弹/巨量输出被收掉且服务对他人可用」。按 `docs/agents/code-review-loop.md:21`「必修必须修，或**明确转出**到另一张工单」，现在既没修也没转出 | 把 04 验收第 3、6 条改成「仅在测试专用注入下成立；生产路径转 06」，并在 06 的验收清单加两行：①`judge: tests` 的题在生产路径下死循环 → `timeout`（不是 `passed`）；②生产路径下 fork 炸弹与巨量输出被沙箱收掉，另一个学员仍能拿到反馈。本张不为此造「跑程序」的路径（02d/02e 已把它明确留白） | 06 工单存在这两行验收；04 的两条验收措辞与实际一致；`Select-String -Path .scratch/first-release/issues/06-*.md -Pattern '死循环\|fork'` 命中；届时 06 有能变红的用例 | 转 06 | 06 工单第 15–16 行已加两条验收（`Select-String -Path .scratch/first-release/issues/06-two-judging-modes-and-test-injection.md -Pattern '死循环'` 与 `-Pattern 'fork'` 均命中）；04 验收第 3、6 条已改成「测试专用注入下证明；生产路径转 06」。 |
| R-02 | 规格 | `apps/server/src/run/route.ts:36-80`；`realExecutor.ts:59-99`；`packages/executor/src/driver.ts:390-397`；`workerPool.ts:96-123` | 规格写明「只有一个会执行代码的端点，**同步**，单次最长 30 秒」（`docs/specs/0001-first-release.md:83`；`docs/spec.md` §5.2 的 `timeout` 行）。04 是第一条让真实执行经 HTTP 可达的工单，但交付里没有任何 API 层时限：路由没有 deadline，最坏情况 = 容器冷启动 + 编译 30 s 墙钟（06 之后再加运行 5 s），超过 30 秒；更硬的一条是 02f「发现但没动的」第 1 条——宿主侧没有看门狗，`ContainerSession.nextLine()`（`driver.ts:390-397`）只在收到一行或子进程关闭时兑现，worker 进程活着但不再回话时 `runWithInfo` 永不返回，HTTP 请求无限挂住，正是验收第 3 条要排除的「无限转圈」。这条规格要求目前没有任何工单拥有（10 是限流排队，12 只管反向代理读超时）。**静态结论，未实测超时** | 按 03 审查 R-01 的先例做最小处置：明确转出——在 10 或 12 的验收清单加一行「单次 Run 的服务端时限 ≤ 30 秒，到点返回 `timeout` 的完整 **Feedback**；worker 不再回话时请求不会无限挂住」，本轮报告记 `转 10`/`转 12`。若选择真修：给 `/api/run` 加 30 s 请求级 deadline，到点返回 `timeout` 的完整 Feedback | 目标工单存在该验收行；届时有能变红的用例（注入一个永不 resolve 的池或把 `limits.compileMs` 调大，断言响应在 30 s 内返回 `timeout`） | 转 10 | 10 工单第 14 行已加「单次 Run 的服务端时限不超过 30 秒，到点返回 `timeout` 的完整 Feedback；worker 不再回话时请求不会无限挂住」验收（`Select-String -Path .scratch/first-release/issues/10-rate-limit-and-queue.md -Pattern '30 秒'` 命中）。 |

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `AGENTS.md`、`docs/agents/code-review-loop.md`、`docs/agents/ticket-kickoff.md`、`docs/file-layout.md` | 审查闭环规则的成体系改写（子代理两轴、换模型、修复子代理、状态代填）出现在本张 diff 里，但工单 04 的 Comments 没有认领它；违反「只做这一张」的出处纪律，下一轮 diff 归因会说不清。内容本身自洽、与 AGENTS.md 一致，不是质量问题 | 若是人授意的独立改动：在工单 04 Comments 里点名「非本张交付」，或落一条独立记录；若确属顺手改：回滚这四个文件的 hunk，另行开工单 | 接受 | 人批 2026-12-15 接受：04 未触碰这些文件，属 02/03 链未提交改动，不由本张处理。 |
| J-02 | 标准 | `.scratch/executor-contract/spec.md`（工单映射表） | 纯空白/对齐重排（表格重新格式化，内容零变化），属于另一功能规格的无关 churn | 回滚该 hunk，或在 Comments 写明改动理由 | 接受 | 人批 2026-12-15 接受：属 02/03 链既有空白重排，04 未改该文件。 |
| J-03 | 标准 | `apps/server/src/run/realExecutor.ts:87-89` | `recordRun` 失败被静默吞掉（`catch {}`）。注释写明了理由（学员反馈优先于日志），但日志系统挂了时宿主侧连一条痕迹都没有 | 建议 `catch` 里 `process.stderr.write` 一行，或接受现状并在该注释里补「连 stderr 也不打是有意的」 | 已修 | 人批 2026-12-15 已修：`catch` 里补 `process.stderr.write`（`realExecutor.ts:90`）；`pnpm test` 全绿（server 42）。 |
| J-04 | 标准 | `apps/server/src/run/realExecutor.test.ts:144` | `expect(feedback.tests[0] && 'panic' in feedback.tests[0]).toBe(false)` 语义绕（`&&` 混入断言，靠 `noUncheckedIndexedAccess` 兜住 undefined） | 改成 `expect(feedback.tests[0]?.panic).toBeUndefined()` 一类直陈写法 | 已修 | 人批 2026-12-15 已修：改为 `expect(feedback.tests[0]?.panic).toBeUndefined()`；`pnpm test` 全绿。 |
| J-05 | 标准 | `apps/web/src/components/FeedbackPanel.tsx:55` | diagnostics 列表用数组下标做 React `key`（诊断列表是纯追加渲染，风险低） | 可改为 `key={\`${diagnostic.code ?? 'none'}-${index}\`}` 或保持现状留 07 做行号跳转时一并处理 | 已修 | 人批 2026-12-15 已修：key 改为 `${diagnostic.code ?? 'none'}-${index}`；web 18 tests passed。 |
| J-01 | 规格 | 工单 `04-wire-real-executor.md:11,12,13,16` | 验收清单里回填了实现输出：「4 files / 42 tests passed」「3 files / 18 tests passed」「42 条通过」。`code-review-loop.md:138`：「**数字不进验收清单**……验收清单只留判据」；02f 的规格 J-02 正是按这条把数字从验收清单删掉的 | 把条数移回 `## Comments`，验收行只留判据；或接受并写明理由 | 已修 | 人批 2026-12-15 已修：验收清单删掉测试条数，条数留在 Comments；`Select-String -Path .scratch/first-release/issues/04-wire-real-executor.md -Pattern '4 files / 42'` 在验收清单无命中。 |
| J-02 | 规格 | `apps/server/src/run/route.ts:84-105`；`realExecutor.ts:105-108`；`app.ts:26-33` | `learnerId` 只校验非空，没有长度/字符集上限。**实测**：20 万字符的 `learnerId` 被接受，原样成为 worker 池的键，并被原样写进 `run` 日志（单行日志约 200 KB）。另外每个不同标识起一个 2 GiB / pids 512 的容器，没有全局并发上限——与验收第 6 条相关，但限流与排队归 10 | 建议转 10：加「`learnerId` 长度上限 + 全局并发上限」的验收行；或在本张加长度上限（如 128 字符，超长落 `invalid_request`） | 转 10 | 人批 2026-12-15 转 10：10 工单第 15 行新增 `learnerId` 长度上限与全局并发上限验收（`Select-String -Path .scratch/first-release/issues/10-rate-limit-and-queue.md -Pattern 'learnerId'` 命中）。 |
| J-03 | 规格 | `.scratch/first-release/issues/03-run-contract-with-fake-executor.md:16,25,33` | 03 已 `ready-for-human`，其验收第 5 条与 Comments 仍写「服务端用 `FAKE_RUN_STATUS` 选择」「`fakeStatusFromValue` 对六种状态逐条断言通过」；04 已把这两样删掉（`fakeExecutor.ts` 只剩 `createFakeExecutor`，`route.test.ts` 30 → 23 条）。03 的文本与仓库现状不一致 | 在 03 工单加一行注记「04 已删除 `FAKE_RUN_STATUS`/`fakeStatusFromValue`，假执行器仅作测试替身」；或接受 | 接受 | 人批 2026-12-15 接受：不修别人的工单；04 Comments 已记明删除 `FAKE_RUN_STATUS`/`fakeStatusFromValue`。 |
| J-04 | 规格 | `realExecutor.integration.test.ts:222-264` | 验收第 6 条的「服务对另一个学员仍然可用」是串行验证：fork → flood → `/api/health` → 正常 Run 依次发生，恶意 Run 都已结束；没有并发下的证据（恶意 Run 正在跑时另一个学员能否拿到反馈） | 接受（本张只证明恶意 Run 被收掉）；或把并发用例转给 06/10 | 接受 | 人批 2026-12-15 接受：本张只证明恶意 Run 被收掉，并发可用性留给 06/10。 |
| J-05 | 规格 | 根 `package.json:10`；`apps/server/package.json:8`；`packages/executor/package.json:6-14` | `pnpm --filter @code-learn/server dev` 单独跑时，`@code-learn/executor` 走 workspace 链接的 `dist/`，没先构建执行器就起不来（根 `pnpm dev` 已先构建，README 也只写了 `pnpm dev`）。静态结论，未实测 | README「本地开发」补一句「单独起 server 前先 `pnpm --filter @code-learn/executor build`」；或接受 | 已修 | 人批 2026-12-15 已修：README「本地开发」补「单独起 server 前先 `pnpm --filter @code-learn/executor build`」；`Select-String -Path README.md -Pattern '单独起 server'` 命中。 |

## 已核对成立（下一轮不要重做）

### 标准轴

- **全量测试绿**：`pnpm test`（WSL 原生盘）→ executor 100 + server 42 + web 18 = 160 条全过；其中 `realExecutor.integration.test.ts` 4 条真容器用例（语法错误 → `compile_error` 带 `src/main.rs:2:20`、热路径 cold/warm、死循环 → timeout、fork/巨量输出被收且 `/api/health` 仍 200）全部绿。
- **lint / typecheck / build 退出码 0**：三包全过；`apps/server` 的 typecheck 走执行器源码 `paths`、build 走 `dist/index.d.ts` 双轨成立（root `pnpm build` 按依赖拓扑先建 executor）。
- **runtime 合规**：`docker info` → `Default Runtime: runc`，`/usr/bin/runc` 存在；`driver.ts` 的 `DEFAULT_RUNTIME = 'runc'`，符合 ADR 0009（未注册 runsc）。
- **`runWithInfo` 是纯扩展**：`WorkerPool.run`（`workerPool.ts:87-89`）只是 `runWithInfo(...).feedback` 的包装，`run` 返回形状与 02f 行为未变；`workerPool.test.ts` 原有 4 条仍绿。
- **学员标识转义正确**：`poolRunId` 先 `%`→`%25` 再 `:`→`%3A`，与 `learnerKeyOf` 的「第一个冒号前缀」组合后三个不同标识（`a`、`a:b`、`a%3Ab`）得到三个不同 key，测试钉住。
- **响应 `runId` 用 API 层的**：`realExecutor.ts:112` 用 `input.runId`，测试同时断言请求带前缀、响应不带。
- **集成用例的跳过护栏**：`probeSandbox()` 在 docker/镜像缺失时 `describe.skip` 并 `console.warn` 原因，不会静默通过。
- **文件落点全部合规**：新测试在被测代码旁（`.test.ts`/`.test.tsx`）、`packages/executor` 已同步 `pnpm-workspace.yaml` 且 `docs/file-layout.md` 更新了说明；没有根级新目录、没有空目录。
- **工单 Comments 的验证命令全部存在于仓库且可复跑**（`pnpm lint/typecheck/build/test`、`pnpm --filter … test`）；偏离（`tests: null` 至 06、执行器在 Web 进程内、测试专用注入包装、超时短文案、`FAKE_RUN_STATUS` 移除）逐条点名，符合「偏离要写进 Comments」的规矩。
- **记录失败不影响 Run 结果**：`recordRun` 抛错时 `execute` 仍 resolves `passed`（有测试钉住）。

### 规格轴

- **生产入口确实接的是真执行器** —— 在 WSL 原生盘起 `node apps/server/dist/index.js`（`buildApp()` 默认执行器）实测：语法错误 → `200 compile_error`；能编译 → `200 passed`；`toolchain` 为 `rustc 1.83.0 (90b35a623 2024-11-26)`；日志里有 `{"msg":"run", …, "worker":"cold"}` 记录。工单第 1、2、5 条验收在这条路径上成立。
- **契约映射忠实** —— `realExecutor.ts:110-132` 把执行器五种状态、Diagnostic、`stdout`/`stderr`、`truncated`、`toolchain` 原样映射进 `docs/spec.md` §5.2；`durationMs = compileMs + (runMs ?? 0)`；响应用 API 层 `runId` 而非带前缀的池 `runId`；`tests: null` 与 `label` 暂放函数名都已在偏离清单点名（转 06）。`realExecutor.test.ts` 13 条逐条钉住。
- **平台失败与学员失败可区分** —— 沙箱起不来落 `test_error` 且无 Diagnostic（`realExecutor.test.ts`，实测绿）；路由层执行器抛错也返回完整 `test_error` Feedback 而非 500（03 既有）；`FeedbackPanel.test.tsx` 断言 `test_error`→「运行环境出错」、`compile_error`→「编译失败」、`timeout`→「超时」。
- **冷/热路径** —— `WorkerPool.runWithInfo` 的 `coldStart` 语义正确（新建条目为冷、复用为热；`run` 的返回形状未变，`workerPool.test.ts` 4 条仍绿）；集成用例断言两条记录 `['cold','warm']` 且耗时都 > 0。
- **学员标识转义** —— `poolRunId` 先转义 `%` 再转义 `:`，`learnerKeyOf` 取第一个冒号之前的前缀，`a` / `a:b` / `a%3Ab` 三个标识落到三个不同 worker 键（单测断言，另读代码确认无其它分隔符漏网）。
- **耗时记录失败不影响结果** —— `recordRun` 包在 try/catch 里（`realExecutor.ts:73-90`），有对应用例。
- **02f 包的扩展是最小的** —— 只新增 `runWithInfo` / `WorkerPoolRunInfo` / `src/index.ts` / `package.json` 的 `exports`+`types` / `tsconfig.build.json` 的 `declaration`；`run` 语义、容器参数、预算、截断、重置路径均未动。
- **构建配置自洽** —— server typecheck 走源码 `paths`、测试走 Vitest alias、构建产物走执行器 `dist/`；`pnpm --recursive build` 拓扑序保证执行器先构建；根 `pnpm dev` 先构建执行器。
- **资源收尾** —— `app.close()` 经 `onClose` 回收 worker 池；实测 SIGKILL 生产进程后 `docker ps` 中执行器镜像容器数为 0（worker 读到 stdin EOF 后退出，`--rm` 收掉），测试跑完也无残留容器。
- **自证命令可复跑** —— 工单 Comments 里的五条命令都是仓库里存在的命令，逐条复跑均 exit 0。
- **偏离点名完整** —— 7 条偏离都能对到具体代码位置；`tests: null`、执行器仍在 Web 进程（转 12）、`runWithInfo`、测试专用注入、超时文案（转 07）、去掉 `FAKE_RUN_STATUS`、改动 02f 包，理由都站得住。

## 实现者注（不改写审查者判定）

- 标准轴 J-01、J-02 指向的 `AGENTS.md`、`docs/agents/*`、`docs/file-layout.md` 与 `.scratch/executor-contract/spec.md` 改动属于 02/03 链未提交的既有工作树内容；本张 04 没有触碰这些文件（工单 Comments 与 `git diff` 可核）。这两条仍按审查者原文保留，待处置。
- 规格轴指出的 `apps/server/src/index.ts` 与 HEAD 一致：03 的未提交版本曾把假执行器接进去，04 将其恢复为 HEAD 的无假执行器版本；因此 04 的 diff 里看不到这个文件的 hunk，Comment 里「去掉假执行器与 `FAKE_RUN_STATUS`」指的是相对 03 工作树的变化。

## 复核清单（给下一轮）

- [ ] R-01（规格）：04 验收第 3、6 条的措辞是否写明「生产路径转 06」；06 工单是否新增了生产路径的死循环与恶意输入两条验收
- [ ] R-02（规格）：10（或 12）工单是否新增「单次 Run 服务端时限 ≤ 30 秒 / worker 不回话不无限挂住」的验收
- [ ] 标准 J-01、J-02：处置回填（非本张 / 转出 / 接受）
- [ ] 标准 J-03、J-04、J-05：按人处置回填；若批「已修」则核对应修改
- [ ] 规格 J-01、J-02、J-03、J-04、J-05：按人处置回填；若批「已修」则核对应修改
- [ ] 回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test`；`realExecutor.integration.test.ts` 真容器用例；`docker ps` 无残留

## 第 1 轮处置与回归（实现者，2026-12-15）

人 2026-12-15 对 10 条判据的批示：标准 J-01 接受（非本张交付）、标准 J-02 接受（非本张交付）、标准 J-03 已修、标准 J-04 已修、标准 J-05 已修、规格 J-01 已修、规格 J-02 转 10、规格 J-03 接受（不修别人的工单）、规格 J-04 接受、规格 J-05 已修。只改了人批「已修」的项；R-01 转 06、R-02 转 10。

**修订摘要**

- R-01（转 06）：04 验收第 3、6 条改成「测试专用注入下证明；生产路径转 06」；`06-two-judging-modes-and-test-injection.md` 第 15–16 行新增「生产路径下死循环 → `timeout`」「生产路径下 fork 炸弹与巨量输出被沙箱收掉，另一个学员仍能拿到反馈」两条验收。
- R-02（转 10）：`10-rate-limit-and-queue.md` 第 14 行新增「单次 Run 服务端时限 ≤ 30 秒、worker 不回话不无限挂住」验收。
- 标准 J-03：`realExecutor.ts` 的 `recordRun` 失败改为在宿主 stderr 留一行（仍不改变 Run 结果）。
- 标准 J-04：`realExecutor.test.ts` 的 panic 断言改为 `expect(feedback.tests[0]?.panic).toBeUndefined()`。
- 标准 J-05：`FeedbackPanel.tsx` 的 Diagnostic key 加上 `diagnostic.code`。
- 规格 J-01：04 验收清单删掉测试条数，数字留在 Comments。
- 规格 J-02（转 10）：`10-rate-limit-and-queue.md` 第 15 行新增 `learnerId` 长度上限与全局并发上限验收。
- 规格 J-05：`README.md` 本地开发补「单独起 server 前先 `pnpm --filter @code-learn/executor build`」。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 runc）**

```sh
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0
pnpm test ; echo "exit=$?"        # exit=0；executor 100 + server 42 + web 18 = 160 条
```

回归后无残留执行器容器（`docker ps` 中 `code-learn` 镜像容器为空）。

## 第 2 轮复审（reviewer-standards-r2 / reviewer-spec-r2，2026-12-15）

固定点仍为 `75832eafd6ee614ed83c317df8854ffa27491e0e`（未提交工作树）。两轴都是全新独立上下文的只读子代理：标准轴 `reviewer-standards-r2`（workbuddy-own/glm-5.3-flash），规格轴 `reviewer-spec-r2`（workbuddy-own/minimax-m4）。本轮按阶段 4 只做逐条闭环与回归面。

**两轴结论：均通过，必修 0 项，新增判据 0 项。**

- **标准轴复核**：R-01 转 06、R-02 转 10 的目标工单验收行都存在；标准 J-01/J-02 的「非本张交付」接受回填成立；J-03（stderr 留痕）、J-04（`?.panic` 断言）、J-05（Diagnostic key）证据成立；规格 J-01/J-02/J-05 的处置与证据也复核成立。回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；`pnpm test` → executor 100 + server 42 + web 18 = 160 条全绿（真容器 4 条未跳过）；`docker ps -a --filter ancestor=code-learn/executor:rust1.83.0-node26.15.0` 为空；`sh docs/setup/smoke-rust.sh` exit=0。
- **规格轴复核**：R-01（04 第 13/16 行措辞 + 06 第 15–16 行两条验收）、R-02（10 第 14 行时限验收）成立；10 条判据处置均已回填，人批「已修」的 5 项证据复核成立（真实测试输出中也出现 `[server] 记录 Run … 的耗时失败：日志系统挂了`，证明 stderr 分支被走到）；`docker ps` 运行中为空、`git diff --check` exit=0；直接引用方由 `pnpm test` / `typecheck` / `build` 覆盖。
- 两轴均未发现新的必修项或判据项。**收尾**：工单与报告 `Status` 由实现者按两轴结论代填为 `ready-for-human`，进入阶段 5 由人核。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | reviewer-standards / reviewer-spec | 2（规格轴 R-01、R-02） | 10（标准 5 + 规格 5） | 不通过 |
| 2 | 2026-12-15 | reviewer-standards-r2 / reviewer-spec-r2 | 0（新增） | 0（新增） | 通过 |
