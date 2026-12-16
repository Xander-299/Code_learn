# 10-rate-limit-and-queue 审查报告（第 1 轮）

Status: ready-for-human
固定点: `d01539552e46b540f194174841113a93a692091c`（开工时 HEAD；交付是未提交工作树，`git log d015395..HEAD` 无新提交）
审查日期: 2026-12-16
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 `reviewer-standards-10-r1`（workbuddy-own/glm-5.3-flash）；规格轴 `reviewer-spec-10-r1`（workbuddy-own/hy4flash）
审查范围: 本张 10 交付：`.scratch/first-release/issues/10-rate-limit-and-queue.md`、`README.md`、`apps/server/src/{app.ts,run/admission.ts,run/admission.test.ts,run/executor.ts,run/realExecutor.ts,run/realExecutor.test.ts,run/route.ts,run/route.test.ts}`、`apps/web/src/{App.tsx,api/run.ts,api/run.test.ts,__tests__/App.test.tsx,components/FeedbackPanel.tsx,app.css}`、`packages/executor/src/workerPool.ts`
未纳入: 其它工单与审查报告、既有未提交残留、依赖/构建产物；WSL 副本里另有无关未跟踪文件 `.scratch/first-release/issues/02-sandbox-execution-contract.md`，不在本单范围

结论: 第 1 轮 **不通过** —— 必修 1 项（规格轴），判据 8 项（标准轴 6 + 规格轴 2）；第 2 轮复审 **通过** —— 必修清零，新增必修/判据均为 0

> 两个轴用独立上下文、只读子代理分开审（`subagent`，不是 fork）；结论不合并、不重排。主代理只把两轴发现原样并入，下面保留各自轴的判定。复审只做逐条闭环与回归面，不重做全量审查。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/`、`docs/file-layout.md`、`docs/adr/`，以及交付文件的直接引用方。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、`.scratch/first-release/issues/10-rate-limit-and-queue.md`、`.scratch/first-release/spec.md`、`docs/spec.md` 的「2. 核心循环的时序」「5. Run 协议」「7. 前端」「8. 部署」、`docs/specs/0001-first-release.md` 的「Feedback 契约」及引到的 ADR，并把工单 Comments 中负责人对规格洞的选择作为已确认口径。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 规格 | `apps/web/src/api/run.ts:38-55` | 浏览器侧 `quota` 重试是 `for (;;)` + 无界 `await`，没有重试次数、总等待上限或放弃路径。工单 Comments 确认口径是「浏览器保留这次点击并显示『排队中』，窗口释放后自动重试，直到拿到真正的 **Feedback**；不把限流当失败，也不丢弃这次运行」。但若服务端持续返回 `quota`（例如 `Retry-After` 缺失/为 0/`NaN` 时前端退化为 1 秒轮询，或代理改写/配置异常），点击永久 pending，既拿不到 Feedback 也无明确说明，实际把限流变成无限等待 | 给一次点击的总重试次数/总等待设上限（至少覆盖一个 60 秒窗口的正常恢复），缺头/非法头退化为保守间隔；耗尽后结束这次 Run，把最后一份可展示的 **Feedback** 交回（建议 `timeout` 或按已确认口径给出明确降级），让「排队中」消失、按钮恢复；把上限做成可测缝。补 API 与 App 测试 | `apps/web/src/api/run.test.ts` 连续 `quota` 且 `Retry-After: 0`/缺头时，`runExercise` 在有限重试/有限等待后 resolve 或 reject，不挂住；正常 `quota → passed` 路径请求体仍一致；App 在耗尽后「排队中」消失、按钮恢复、右栏有明确说明；重跑 web 与全量测试 | 已修 | `apps/web/src/api/run.ts:5-67` 现在默认最多 6 次、累计等待 65 秒，耗尽交回最后一份完整 `quota` **Feedback**；`apps/web/src/api/run.test.ts`「异常 Retry-After（0、负数、缺失）退化为保守等待；重试次数耗尽后交回最后一份 quota，不永久挂起」通过（`quota`，3 次 fetch，等待 `[1000,1000]`），App 测试「quota 持续到重试预算耗尽时结束等待…」通过（右栏「稍后再试」、`role=status` 消失、按钮恢复、7 次 fetch）；WSL 全量 `pnpm test` exit=0（executor 116 + server 133 + web 49 = 298） |

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `apps/server/src/run/admission.ts:72-84`；`realExecutor.ts:155-167`；`route.ts:122-148` | **Duplicated Code**（判据）：空壳 **Feedback** 构造在 3 个文件 4 处重复（`timeoutFeedback`×2、`quotaFeedback`、`route` 的 `platformFailure`），字段清单逐字相同；`quotaFeedback` 与 `platformFailure` 只差 `status`。Fowler 基线：改动时必须修多处，漏一处即腐化 | 在 `contract.ts` 旁落一个 `emptyFeedback(runId, status, durationMs?, toolchain?)` 工厂；本轮可不修 | 已修 | 负责人 2026-12-16 批「已修」。`apps/server/src/run/contract.ts:74-93` 新增 `emptyFeedback`；`admission.ts`、`route.ts`、`realExecutor.ts` 的四处手工空壳均改用它，无重复字段清单。`pnpm typecheck` exit=0；定向 server 3 文件 `vitest run` 60 条通过，全量 `pnpm test` exit=0。 |
| J-02 | 标准 | `apps/server/src/run/admission.ts:43,174` | **Speculative Generality**（判据）：`ScheduledRun.startedAt` 在仓库没有生产调用方或测试传入它，却设计了两套语义（「路由收到请求的时刻」与「入队时刻」） | 删除该可选字段，或补一个实际传入方 + 能红的测试；留给负责人处置 | 接受 | 负责人 2026-12-16 批「接受」：保留这个未使用的测试/扩展缝，不额外改代码。 |
| J-03 | 标准 | `apps/web/src/api/run.ts:36-47` | 前端 `for (;;)` 重试无上限、无放弃条件（判据）：若用户已切题（`selectionToken` 已变），`App.tsx:103-133` 不中断循环，旧请求会继续打限流窗口；learnerId 被限流且每次命中 `quota` 时理论上死循环。**与规格轴 R-01 同一根因，标准轴列为判据** | 给重试次数/总时长上限，或让 `onQueued` 返回 false / 传 abort 信号时停止 | 已修 | 负责人 2026-12-16 批「已修（随 R-01 一并修）」。`runExercise` 现有重试/累计等待上限、`onQueued` 返回 `false` 与 `shouldContinue` 两条停止缝；`App.tsx` 传入 `selectionToken` 判断。`api/run.test.ts`「累计等待上限与切题信号都…停止重试」通过；`App.test.tsx`「排队等待中切题后不再重试旧点击…」通过（切题后等待超过 Retry-After，`/api/run` 仍只 1 次）。 |
| J-04 | 标准 | `apps/web/src/__tests__/App.test.tsx:122-130`；`apps/server/src/run/{admission.test.ts:27,route.test.ts:321}` | **Duplicated Code**（判据）：`waitUntil` 轮询助手在 server 两个测试文件重复，App 测试的 header-getter 假 Response 结构与 `api/run.test.ts:24-30` 重复；测试代码，优先级低 | 合并到各自包的测试助手 | 已修 | 负责人 2026-12-16 批「已修」。server 两个测试的 `waitUntil` 删除，改用 Vitest `vi.waitFor`；`apps/web/src/api/testSupport.ts` 提供唯一 `jsonResponse`，`api/run.test.ts` 与 `App.test.tsx` 共用。`pnpm typecheck` / `lint` exit=0；web 49 条、全量 298 条通过。 |
| J-05 | 标准 | `apps/server/src/run/route.test.ts`（限流用例附近）；`admission.ts:3-16` | 常量即文档可以，但 5 个 `DEFAULT_*` 靠单测逐个 `toBe` 钉住是断言配置而非行为；默认值将来合理调整会先红测试（Fowler 视角） | 可接受（工单确实把数值当口径），或改测默认值驱动的外部行为；留人决定默认值是否有契约地位 | 已修 | 负责人 2026-12-16 批「已修」。删除逐常量 `toBe` 的配置断言；默认值现在由行为驱动：`admission.test.ts`「默认每匿名标识每分钟 10 次…」（未传 rate 选项，注入时钟）、「默认全局 2 个槽、单 Learner 最多 1 个…」（未传并发选项）、「默认总时限 30 秒…」用 fake timers 在 29,999ms 仍未结束、满 30,000ms 返回 `timeout` 并取消。 |
| J-06 | 标准 | `apps/web/src/api/run.ts:44-52` | `retryAfterMilliseconds` 把负数落默认值但 `seconds === 0` 合法，`Math.round` 后可能为 0ms，存在紧循环风险 | 下限钳到至少 1ms（与 server `Math.max(1, …)` 对齐），或把 0 当非法头退化到默认间隔 | 已修 | 负责人 2026-12-16 批「已修（随 R-01 一并修）」。`apps/web/src/api/run.ts:72-79` 对缺失/空白/`NaN`/≤0 退化为 1000ms，正数结果 `Math.max(1, Math.round(...))`。`api/run.test.ts`「异常 Retry-After（0、负数、缺失）退化为保守等待…」通过，`queued=[1000,1000]`。 |
| J-07 | 规格 | `apps/server/src/run/route.ts:70-76`；`route.test.ts:320-378` | 测试没有在 HTTP 外部契约上直接统计第 11 次及后续限流尝试。`randomUUID()` 在限流判断前生成，quota 的 runId 不同不能证明被拒尝试不延长窗口；该计数口径只在 `admission.test.ts` 直接断言 `consumeRateLimit` 上覆盖，route 覆盖是间接的 | 把「限流尝试不进入滑动窗口」提到 HTTP seam：连续超额请求时确认 `Retry-After` 不递增，重试后第 11 次 quota 等；若认为单测足够，可接受并记录为间接证据 | 已修 | 负责人 2026-12-16 批「已修」。`route.test.ts` 限流用例在同一时刻再发 2 次被拒 HTTP 请求：均 `200 quota`、`Retry-After: 55` 不递增、执行器仍调用 10 次；随后推进到窗口结束仍恢复 `passed`，证明拒绝未延长窗口。该文件 34 条通过。 |
| J-08 | 规格 | `apps/server/src/run/admission.ts:203-215,240-271`；`route.ts:54-61` | 除已确认的「前端自动重试限流」外，另实现了服务端并发等待队列：槽位满时持有 HTTP 连接直到拿槽位或撞同一 30 秒 deadline 返回 `timeout`。确认口径只规定超额返回 `quota` + 前端重试及并发 2/单 learner 1，未明确要服务端队列；这允许每 HTTP 请求 ≤30 秒，却改变了负载传播方式：浏览器无法区分限流排队与执行排队，排队超时还显示成「死循环或死锁」。既非明显 bug，也非已确认范围 | 请负责人裁定：(a) 严格执行已确认口径，删除服务端并发等待队列，超额并发也返回独立 `quota` + `Retry-After`，共用前端重试；或 (b) 保留服务端队列，补正式规格/主代理确认排队进度、最长等待语义与文案。无论哪种，为 queue 等待→timeout 加外部契约测试（目前只测执行中 timeout） | 已修 | 负责人 2026-12-16 决定保留有界服务端队列并按已修处理：补 API 排队超时测试 + 修正 timeout 文案。`admission.ts` 的 `pump` 在腾槽时先让已到点的排队者超时、不启动其执行器；`route.test.ts`「并发槽位被占满时超额 Learner 进入有界队列…」用 fake timers 断言两请求满 100ms 才结束、第二个从未启动执行器、只取消第一个；`FeedbackPanel.tsx` 的 timeout 说明现提「排队…平台繁忙…也可能死循环或死锁」；`FeedbackPanel.test.tsx` 断言含「排队」「平台繁忙」。 |

## 已核对成立（下一轮不要重做）

### 标准轴

- 固定点与范围：`git log d015395..HEAD` 为空、diff 与范围一致，未跟踪的 `admission.ts`、`admission.test.ts`、`api/run.test.ts` 属交付本体。
- 契约六状态含 `quota`；`quota`/`timeout` 响应不带 `sampleSolution`，`completeFeedback` 继续剥离非 `passed` 的误带字段（`route.ts:108-120`）。
- `learnerId` 只用于限流与 worker/cache 归属，不建用户记录；`admission.ts` 只有匿名标识+时间戳滑动窗口与 sweep（`:145-163,194-201`）。
- 30 秒 deadline 覆盖排队+执行，到点 resolve `timeout` 并尽力 cancel；late 回来的执行结果不覆盖已 resolve 的 promise（`state !== 'running'` 守卫）。
- 单 Learner 积压只占 1 槽、全局 2 槽的调度逻辑与 admission/route 两侧测试一致。
- `realExecutor` 取消链路：`running` Map → `cancelled` Set → `pool.cancelRun`；重复 cancel 只发一次，被取消结果归 `timeout` 不冒充 `test_error`。
- `poolRunId` 转义 learnerId 中 `%`/`:`，不同标识不串池。
- 前端 `quota` 不渲染为失败：`FeedbackPanel` 独立 `role=status` 提示、按钮保持禁用；`App.test.tsx` 断言无「稍后再试」「运行环境出错」文案。
- 文件落点合规：测试在被测代码旁/`__tests__/`，新文件 camelCase；ADR 0002/0003/0007/0009 的结构未被破坏；`cancelRun` 只是摘条目+retire。

### 规格轴

- `learnerId` 由前端生成并 localStorage 持久化，重试请求体一致；服务端没有用户表，admission 只存匿名标识与时间戳。
- 同一匿名标识 60 秒 10 次，第 11 次 HTTP 200 `quota`、完整 **Feedback** 字段、`Retry-After: 55`、不调用执行器；其他 Learner 不受影响；被拒尝试不延长窗口由 `admission.test.ts` 直接覆盖。
- `quota` 与 `test_error`/`test_failed`/`compile_error` 状态分离；`FeedbackPanel` 有不同标题/语气，原有六种状态测试仍通过。
- 30 秒 deadline + 取消：`route.test.ts` 证明执行器永不回话时按时返回、调用 `cancel(runId)`、随后其他 Learner 可用；`realExecutor.test.ts` 证明取消只一次、落到 `<learnerId>:<runId>` 前缀会话且结果落 `timeout`、日志不误记 `test_error`。
- 并发隔离：同一 Learner 积压只启动 1 个；另一 Learner 立即启动并拿到 `passed`（admission + route 两边）。
- `WorkerPool.cancelRun` 摘条目、清闲置计时、retire 旧会话，下一次同 Learner 起新 worker。
- `learnerId` 长度上限 128：128 个字符通过、129 个 `400 invalid_request` 且不调用执行器。
- 进度缓存只在真实 Run 结束后更新；quota 自动重试不会作为最终状态写进度，符合 §7；`progress.ts` 对 `quota` 保持原状。
- WSL 原生盘全量 `pnpm test`：executor 116 + server 132 + web 45 = 293 条通过；`pnpm typecheck`、`pnpm lint`、`pnpm build` 均 exit=0（build 只有既有 Vite chunk-size warning）。

## 第 1 轮处置与回归（实现者，2026-12-16）

负责人对第 1 轮 8 条判据的批示：标准 J-01 已修、J-02 接受、J-03 已修（随 R-01）、J-04 已修、J-05 已修、J-06 已修（随 R-01）、规格 J-07 已修、J-08 保留服务端队列并按已修处理（补 API 排队超时测试 + 修正 timeout 文案）。只改了必修 R-01 和批准「已修」的判据；J-02 保持原样并回填接受理由。未新增其它行为；过程中遇到的实现问题按规则作为本轮改动修完（TypeScript 回调返回类型）。

**修订摘要**

- R-01（规格必修）+ J-03 + J-06：`apps/web/src/api/run.ts` 给一次点击默认最多 6 次自动重试、累计等待上限 65 秒；缺失/空白/非法/≤0 的 `Retry-After` 退化为 1000ms，正数至少钳到 1ms；耗尽后交回最后一份完整 `quota` **Feedback**，让既有「稍后再试」卡片显示，而不是永久 pending。`onQueued` 返回 `false` 与 `shouldContinue` 两处阻止继续重试；`App.tsx` 用 `selectionTokenRef` 判断切题。
- J-01：`apps/server/src/run/contract.ts` 增加 `emptyFeedback` 工厂；`admission.ts`、`route.ts`、`realExecutor.ts` 的四处空壳 **Feedback** 都复用。
- J-04：server 测试的 `waitUntil` 轮询改 Vitest `vi.waitFor`；新增 `apps/web/src/api/testSupport.ts` 的 `jsonResponse` 给 `api/run.test.ts` 与 `App.test.tsx` 共用。
- J-05：删除逐常量 `toBe`；默认限流窗口/次数、默认全局与单 Learner 并发、默认 30 秒 deadline 改由行为测试 + fake timers 驱动。
- J-07：`route.test.ts` 的 HTTP 限流用例在同一时刻再发 2 次被拒请求，断言 `Retry-After` 不递增、执行器不被调用且窗口到点仍恢复；不只依赖 admission 单测。
- J-08：负责人裁定保留有界服务端并发队列。`admission.ts` 的 `pump` 在腾出槽位时先让已到点的排队者按 `timeout` 收尾、绝不启动其执行器；`route.test.ts` 新增 API 级并发队列超时用例（fake timers、两请求共用 deadline、第二个从未进入执行器）；`FeedbackPanel` 的 `timeout` 文案补「排队」「平台繁忙」，仍保留「死循环或死锁」提示。README 同步「有限重试」。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
cd /home/panda/code-learn
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0
pnpm test ; echo "exit=$?"        # exit=0；executor 116 + server 133 + web 49 = 298 条通过
```

定向输出：

```text
✓ src/api/run.test.ts (4 tests)
✓ src/__tests__/App.test.tsx (21 tests)
  ✓ quota 持续到重试预算耗尽时结束等待：提示消失、按钮恢复并展示「稍后再试」
  ✓ 排队等待中切题后不再重试旧点击，提示与按钮只服务新题
✓ src/run/admission.test.ts (4 tests)
  ✓ 默认每匿名标识每分钟 10 次：第 11 次在窗口内被限流，窗口到点恢复，被拒尝试不延长窗口
  ✓ 默认全局 2 个槽、单 Learner 最多 1 个：积压不挤掉另一个 Learner 的 Feedback
  ✓ 默认总时限 30 秒：到点前仍挂起，满 30 秒返回 timeout 并取消 worker
✓ src/run/route.test.ts (34 tests)
  ✓ 并发槽位被占满时超额 Learner 进入有界队列；同一 deadline 到点返回 timeout 且从未启动执行器
```

## 复核清单（给下一轮）

- [ ] R-01（规格）：前端 quota 重试是否有有限重试/总等待上限；异常 `Retry-After` 是否不再紧循环或无限 pending；耗尽后 `queuedWaitSeconds` 是否清掉、按钮恢复、有明确反馈；正常 `quota → passed` 路径和请求体一致是否仍成立；重跑 web 与全量。
- [ ] J-01~J-08：逐条核对负责人处置已回填；仅复核批「已修」项的代码/测试证据，其余只确认处置已回填。
- [ ] 回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test`；改动文件的直接引用方（若 R-01/J-03 改动前端重试，`App.tsx`、`api/run.ts`、`api/run.test.ts`、`App.test.tsx`；若 J-08 决定改并发语义，`admission.ts`、`route.ts`、两侧测试与反馈文案）。
- [ ] 若 J-08 保留队列：补 API 级「多个 Learner 占满槽位时，第三个请求在 deadline 内返回完整 timeout 且未调用执行器」；若改返回 quota：回归默认上限/并发/超时取消。

## 第 2 轮复审（reviewer-standards-10-r2 / reviewer-spec-10-r2，2026-12-16）

固定点仍为 `d01539552e46b540f194174841113a93a692091c`（未提交工作树）。两轴都是全新的独立上下文只读子代理：标准轴 `reviewer-standards-10-r2`（workbuddy-own/glm-5.3-flash）、规格轴 `reviewer-spec-10-r2`（workbuddy-own/hy4flash）。本轮只按阶段 4 做逐条闭环与回归面。

**两轴结论：均通过，必修 0 项，新增判据 0 项。**

- **标准轴逐条闭环**：R-01 已修的 6 次/65 秒预算、异常头退化、耗尽返回完整 `quota` 与测试证据成立；J-01 的 `emptyFeedback` 工厂已在 admission/route/realExecutor 复用、无重复残留；J-02 接受理由已回填、代码保持原样；J-03 的 `onQueued`/`shouldContinue` 与 `selectionTokenRef` 停止继续重试成立；J-04 已无 `waitUntil`/重复 Response 替身、前端两测试共用 `jsonResponse`；J-05 无逐常量 `toBe`、三项默认值均由行为/fake timers 证明；J-06 缺失/空白/NaN/≤0 退化 1000ms、正数至少 1ms；J-07 在 HTTP seam 连发 2 次被拒仍 `Retry-After:55`、执行器仍只调 10 次、55 秒后恢复；J-08 的 `pump` 在腾槽时让已到点排队者直接 `expire`、不启动其执行器，API 级 fake timers 用例与 timeout 文案断言成立。没有发现新的必修/判据问题。
- **规格轴逐条闭环**：R-01 与 J-01~J-08 的已修证据逐条成立；J-02「接受」处置已回填；J-08 保留有界队列的负责人决定、实现、API 级排队超时用例与文案一致，没有因保留队列引入偏离回归。
- **回归（两轴各自在 WSL 原生盘实跑）**：`pnpm lint`、`pnpm typecheck`、`pnpm build` 均 exit=0（build 只有既有 Vite chunk-size warning）；`pnpm test` exit=0，executor 116 + server 133 + web 49 = 298 条通过；定向前端 45 条、server run 三文件 60 条、workerPool/driver 相关 28 条通过。工作树仍为固定点上的未提交交付，无新提交。
- 未验证项：未做真实浏览器手工端到端与公网部署；本轮结论基于 WSL 原生盘测试与静态核对。两轴均未修改任何文件。

**收尾**：工单与报告 `Status` 由实现者按两轴结论代填为 `ready-for-human`，进入阶段 5 由人合并/发布。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | reviewer-standards-10-r1 / reviewer-spec-10-r1 | 1（规格 R-01） | 8（标准 6 + 规格 2） | 不通过 |
| 2 | 2026-12-16 | reviewer-standards-10-r2 / reviewer-spec-10-r2 | 0（新增） | 0（新增） | 通过 |
