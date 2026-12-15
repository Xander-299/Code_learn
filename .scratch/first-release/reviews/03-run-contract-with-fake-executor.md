# 03-run-contract-with-fake-executor 审查报告

Status: ready-for-human
固定点: `75832eafd6ee614ed83c317df8854ffa27491e0e`（开工时 HEAD；交付未提交，是工作树）
审查日期: 2026-12-15
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec（workbuddy-own/minimax-m4）
审查范围: 本张交付：`apps/server/src/run/{contract,executor,fakeExecutor,route,route.test}.ts`（新）、`apps/server/src/app.ts` / `index.ts`、`apps/web/src/api/run.ts`（新）、`apps/web/src/feedback/types.ts`（新）、`apps/web/src/components/FeedbackPanel.tsx` / `.test.tsx`（新）、`apps/web/src/App.tsx` / `app.css` / `__tests__/App.test.tsx`、`README.md`、工单自身
未纳入: 01 与 02a–02f 的既有交付及文档修改（`packages/`、`fixtures/executor/*`、`infra/executor-image/*`、`docs/measurements/`、`docs/setup/*`、`docs/spec.md`、`AGENTS.md`、`eslint.config.js`、`docs/agents/*`、`docs/file-layout.md`、`pnpm-*`、02x 工单与审查报告）；05/06/07/08/10 起的后续工作

结论: 第 1 轮**不通过**（必修 2 项，规格轴 2；判据 7 项：标准轴 4 + 规格轴 3）→ 第 2 轮复审**通过**（新增必修 0 项、新增判据 0 项）

## 必修项

| ID | 轴 | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 规格 | `apps/server/src/run/contract.ts:66-70`；`route.ts` 响应无该字段；工单 `.scratch/first-release/issues/03-run-contract-with-fake-executor.md:35` | `docs/spec.md:234`「`passed` … 「通过」+ **Sample Solution**（响应里附带 `sampleSolution` 字段）」、`docs/spec.md:243`「**Sample Solution 只通过响应附带，不设单独端点**」、`docs/specs/0001-first-release.md:79`「**Sample Solution 只随「全部通过」的那次响应附带**」——三次写明它属于**响应契约**，而 03 的 `passed` 响应不带。实现者已在工单 Comments 点名并转给 08；但 08 的验收清单（`08-drafts-progress-and-sample-solution.md:14`）只写「通过之后出现 Sample Solution」（展示侧），没有任何一条验收覆盖「`passed` 响应带 `sampleSolution` 字段」，08 又 blocked by 04,05——服务端这一半目前没有归属的验收 | 按闭环规则「必修必须修或明确转出」：把这半条**明确转出**——在 08（或 04/05）验收清单加一条「`status: passed` 的响应带 `sampleSolution`，其它五种状态永不带」，并在本轮报告里记为 `转 08`。无需在 03 里造数据 | 08 工单里存在该验收行；届时 `route.test.ts` 有「passed 带 sampleSolution、test_failed 等不带」的用例并能变红 | 转 08 | 在 `08-drafts-progress-and-sample-solution.md:16` 验收清单加入「全部通过的响应附带 **Sample Solution**（`sampleSolution` 字段），其它五种状态永不附带 —— 由工单 03 审查转出（R-01）」；`Select-String -Path .scratch/first-release/issues/08-drafts-progress-and-sample-solution.md -Pattern 'sampleSolution'` 命中该行。03 本张不造数据。 |
| R-02 | 规格 | `apps/server/src/app.ts:20` / `apps/server/src/run/route.ts:27-28`（路由未设 `bodyLimit`、无 `setErrorHandler`） | 工单验收第 2 条：「代码长度上限 64 KiB，超限被拒绝」。Fastify 默认 `bodyLimit` 1 MiB 在解析前生效：代码超过约 1 MiB 的请求根本到不了 `parseRunBody`，返回框架的 `{"statusCode":413,"code":"FST_ERR_CTP_BODY_TOO_LARGE","error":"Payload Too Large","message":"Request body is too large"}`——超限区间里有一整段不满足工单写明的响应体 `{ "error": "code_too_large" }`。测试只覆盖 64 KiB+1 与 32769 个双字节字符，盖不到这一段。活体证据：`code`=70000 字节 → `413 {"error":"code_too_large"}`（对）；`code`=1048577 字节 → 框架 413 体（错） | 给 `/api/run` 设一个既容得下合法请求、又远小于默认值的 `bodyLimit`（合法上限：64 KiB 代码经 JSON 转义最多膨胀 6 倍 ≈ 393 KiB + 开销，取 512 KiB），并在该路由加错误处理把 `FST_ERR_CTP_BODY_TOO_LARGE` 映射成 `{ "error": "code_too_large" }`（框架级 413 也统一成契约体） | 新增 `route.test.ts` 用例：整包 ~1 MiB 的超限请求 → `413` 且 body 恰为 `{ error: 'code_too_large' }`；同时保留现有 64 KiB 边界两条仍绿；`pnpm --filter @code-learn/server test` exit 0 | 已修 | `route.ts` 给 `/api/run` 设 `bodyLimit: RUN_BODY_LIMIT`（512 KiB）并在路由 `errorHandler` 把 `FST_ERR_CTP_BODY_TOO_LARGE` 映射为 `413 { error: 'code_too_large' }`；新增两条用例「64 KiB 的控制字符经 JSON 转义后仍在请求体上限内，仍然被判为合法」「超过请求体上限的请求（约 1 MiB）也返回 413 code_too_large，而不是 Fastify 默认错误体」。`pnpm --filter @code-learn/server test` → 2 files / 32 tests passed（route.test.ts 30），exit=0。 |

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `apps/server/src/run/route.ts:39`、`fakeExecutor.ts:6/9/25` 等 | 注释里出现「`**Feedback**`」这种 markdown 加粗符号写在 `//` 行注释里，符号本身不渲染，只是噪音；同文件 `route.ts:8` 的块注释内嵌了真实 markdown 链接，风格不统一 | 处置：接受（项目里多处注释已沿用 `**术语**` 强调风格，改动属纯格式，不值一轮 diff）或后续统一 | 接受 | 人批 2026-12-15「接受（保留现状）」。不改。 |
| J-02 | 标准 | `apps/web/src/api/run.ts:34` | `randomId()` 的 `Date.now()+Math.random()` 降级分支：目标环境是现代浏览器 + jsdom，两者都有 `crypto.randomUUID`，该分支不可达，也没有测试能走到它 | 处置：建议删掉降级分支直接用 `crypto.randomUUID()`；或接受并注明是为非安全上下文（http）兜底——`randomUUID` 在非安全上下文确实缺失，所以保留也算有理，但值得一条注释写明 | 接受 | 人批 2026-12-15「接受并补注释（非安全上下文兜底）」。`api/run.ts` 的 `randomId()` 补了一行注释说明非安全上下文（http 且非 localhost）没有 `crypto.randomUUID`，保留降级分支。 |
| J-03 | 标准 | `apps/server/src/run/fakeExecutor.ts:11` | 假执行器硬编码 `TOOLCHAIN = 'rustc 1.83.0'`，与 `infra/executor-image/Dockerfile` 钉的版本是同一事实的两处声明（0005 的版本锁定）。04 接真执行器后此常量整体消失，漂移窗口只有 03–04 之间 | 处置：接受（生命周期一个工单，且 `route.test.ts:55` 已把值钉进断言，改镜像版本时会红） | 接受 | 人批 2026-12-15「接受」。不改。 |
| J-04 | 标准 | `apps/web/src/App.tsx:18` | `handleRun` 未防「卸载后 setState」；jsdom 测试与现行单屏页面无实际影响 | 处置：接受（首版范围；AbortController 属 07/08 的打磨面） | 接受 | 人批 2026-12-15「接受」。不改。 |
| J-01 | 规格 | `apps/server/src/run/contract.ts` 与 `apps/web/src/feedback/types.ts:8-59` | 同一条 HTTP 契约在两个应用各声明一份（内容逐字段一致）。ADR 0007 要求「**单一事实来源必须显式指定**」，否则两端会悄悄漂移——现在的事实来源靠注释约定，没有能变红的漂移检查 | 接受（04 换真执行器时响应同样穿过这条契约，届时再决定是否加一份共享夹具）；或转 04 加一条「web 侧类型与 server 响应形状一致」的契约断言 | 接受 | 人批 2026-12-15「接受」。不改；04 接真执行器时再决定。 |
| J-02 | 规格 | `apps/server/src/run/route.ts:57-79`（`parseRunBody` 的 `invalid_request`） | 错误体不统一：路由自己的校验给 `{ error: 'invalid_request' }`，而 JSON 解析失败走 Fastify 默认体（`400 {"statusCode":400,"code":"FST_ERR_CTP_INVALID_JSON_BODY",…}`）。工单与规格都没规定 400 的形状（前端 `run.ts:23-25` 对任何 `!ok` 一律抛通用文案），所以不阻塞 | 接受（理由：规格未规定 400 体，前端不依赖）；或与 R-02 的错误处理一并统一 | 已修 | 人批 2026-12-15「已修（把非法 JSON 也映射成 invalid_request）」。路由 `errorHandler` 加一条 `FST_ERR_CTP_INVALID_JSON_BODY` → `400 { error: 'invalid_request' }`；新增用例「非法 JSON 也落成 400 invalid_request，不是 Fastify 的默认错误体」。`pnpm --filter @code-learn/server test` → 32 tests passed（route.test.ts 30），exit=0。 |
| J-03 | 规格 | `apps/web/src/components/FeedbackPanel.tsx:8-15,21`（`STATUS_TEXT`） | `docs/spec.md:237-239` 写明 `test_error` 学员看到「运行环境出错，这不是你的问题」、`timeout` 看到「超过 30 秒上限」+ 死循环/死锁建议、`quota` 看到「稍后再试」；面板现在只有「运行环境出错」「超时」「稍后再试」三个短词。转出理由只写在代码注释（`:21`「更细的文案与视觉区分…属于 07」），07 的验收清单确实覆盖这两条；但交付判据第 4 条要求工单 `## Comments` 点名偏离，目前工单的 7 条偏离里没有这一条 | 接受（07 已拥有），但把这条偏离补进 03 工单 `## Comments` 的偏离清单，写明「转 07」 | 接受 | 人批 2026-12-15「接受并补进 03 偏离清单，写明转 07」。已补进 03 工单 `## Comments` 的偏离第 8 条。 |

## 已核对成立（下一轮不要重做）

### 标准轴

- **术语与规范**：Diagnostic / Feedback / Hidden Test / Test Label / Starting Code / Sample Solution / Run / Exercise / Execution Sandbox 全部按 `GLOSSARY.md` 使用，未用 Avoid 词；`docs/file-layout.md` 的落点规则全部合规（server 业务在 `apps/server/src/run/`，前端 API 在 `apps/web/src/api/`，测试与代码同目录）；ADR 0002/0005/0007/0009 相关约束在注释或实现里点明。
- **测试真实通过**：`pnpm --filter @code-learn/server test` → 2 files / 29 tests，`route.test.ts` 27 条；`pnpm --filter @code-learn/web test` → 3 files / 17 tests；`pnpm --filter @code-learn/executor test` → 10 files / 100 tests；`pnpm test` exit 0。
- **契约细节**：`runId` 由 route 生成并传给执行器、响应沿用同一 `runId`（`route.test.ts`）；执行器抛错返回 `test_error` 完整 Feedback 而非 500，且与 `test_failed` 区分有测试钉住；64 KiB 按 UTF-8 字节计（`Buffer.byteLength`），边界（恰好/超 1 字节/双字节字符）测试齐备，超限不调用执行器；六种状态在服务端契约、假执行器、FeedbackPanel 三处一一对应且逐条有测试；`index.ts` 启动即校验 `FAKE_RUN_STATUS`，未知值报错不静默降级；`app.inject()` + 注入 `runExecutor`，测试不起容器、不调 `rustc`。

### 规格轴

- **请求契约**：`POST /api/run`、`Content-Type: application/json`、`{ exerciseId, code, learnerId }` 与 `docs/spec.md:186-201` 一致；`learnerId` 由前端生成并持久化在 `localStorage['learnerId']`，服务端不建用户表（只透传给执行器），活体与 `App.test.tsx` 均核过（审查者以真实 `tsx src/index.ts` + `FAKE_RUN_STATUS=timeout` 做过 `POST /api/run` 探测）。
- **响应形状与状态**：`contract.ts` 覆盖 `docs/spec.md:205-227` 的九个字段 + 六种 status（`RUN_STATUSES`）；`route.test.ts` 断言九键齐全、六状态逐条原样返回；`test_error` 与 `test_failed` 严格分开；逐条测试带 Test Label、失败带 panic；Diagnostic `rendered` 原样呈现（行号点击跳转属 07，未做不算缺失）。
- **前端三件套与假执行器**：诊断原文 / stdout / 逐条测试结果在 `App.test.tsx` 与 `FeedbackPanel.test.tsx` 实跑通过；六状态面板都能渲染；`createFakeExecutor(status)`、`fakeStatusFromValue`（默认 `passed`、未知值启动即抛）、`index.ts` 的 `FAKE_RUN_STATUS` 与 README 用法一致；活体验证 `FAKE_RUN_STATUS=timeout` 返回 `status: timeout`。
- **测试缝与自证**：`app.inject()` + 注入 `runExecutor`，全程不起容器、不调 `rustc`；审查者亲自复跑 `pnpm test`（server 29 / web 17 / executor 100）、`pnpm lint`、`pnpm typecheck` 均 exit 0；`app.ts` 仍只有 `/api/health` 与 `/api/run`，符合「只有一个会执行代码的端点」。

## 复核清单（给下一轮）

- [ ] R-01：确认 08（或 04/05）验收清单里有「`passed` 响应带 `sampleSolution`、其它状态不带」这一条，报告里记 `转 08`
- [ ] R-02：核 `route.ts` / `app.ts` 是否设了 `bodyLimit` 并把框架级 `FST_ERR_CTP_BODY_TOO_LARGE` 映射为 `{ error: 'code_too_large' }`；复核方式＝新增的 ~1 MiB 超限用例变绿 + 现有 64 KiB 边界三条仍绿
- [ ] 回归：`wsl -d Ubuntu -e sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh` 后 `wsl -d Ubuntu -e sh -lc 'cd /home/panda/code-learn && pnpm test'`（exit 0，server 29→31 左右、web 17）；再跑 `pnpm lint`、`pnpm typecheck`
- [ ] 引用方：`route.ts` / `app.ts` / `contract.ts` 的直接引用方是 `apps/server/src/index.ts`、`apps/server/src/run/{fakeExecutor,executor}.ts`、`apps/server/src/run/route.test.ts`；改契约字段时同步 `apps/web/src/feedback/types.ts` 与 `apps/web/src/components/FeedbackPanel.tsx`
- [ ] J-01…J-04（标准）与 J-01…J-03（规格）：只确认处置已回填，不重新裁决

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | reviewer-standards / reviewer-spec | 2（规格轴 R-01、R-02） | 7（标准 4 + 规格 3） | 不通过 |
| 2 | 2026-12-15 | reviewer-standards-r2 / reviewer-spec-r2 | 0（新增） | 0（新增） | 通过 |

## 第 2 轮复审（reviewer-standards-r2 / reviewer-spec-r2，2026-12-15）

两个轴都只做阶段 4（逐条闭环 + 回归面），不重做全量审查；固定点同为 `75832eafd6ee614ed83c317df8854ffa27491e0e`（交付为工作树）。两轴均由各自审查者亲自在 WSL 原生盘复跑。

**逐条闭环（两轴一致）**

| ID | 第 1 轮处置 | 复核结果 | 证据 |
|---|---|---|---|
| R-01（规格） | 转 08 | 成立 | `08-drafts-progress-and-sample-solution.md:16` 存在验收行「全部通过的响应附带 **Sample Solution**（`sampleSolution` 字段），其它五种状态永不附带 —— 由工单 03 审查转出（R-01）」；03 本张不造数据，契约保留可选字段，工单偏离第 1 条点名 |
| R-02（规格） | 已修 | 成立 | `route.ts:18` `RUN_BODY_LIMIT = 512 KiB`，路由级 `errorHandler` 把 `FST_ERR_CTP_BODY_TOO_LARGE` 映射为 `413 { error: 'code_too_large' }`；`route.test.ts`「64 KiB 控制字符经转义仍合法」「约 1 MiB 超限 → 413 code_too_large」与原有 64 KiB 边界三条全绿 |
| 标准 J-01 … J-04 | 接受 / 接受并补注释 | 处置已回填；J-02 的注释核对成立（`api/run.ts:31`） | 两轴复核 |
| 规格 J-01、J-03 | 接受 / 接受并补偏离清单 | 处置已回填；03 工单 `## Comments` 偏离第 8 条已写明「转 07」 | 两轴复核 |
| 规格 J-02 | 已修 | 成立 | `route.ts:47-48` 非法 JSON → `400 { error: 'invalid_request' }`；`route.test.ts` 对应用例实跑绿 |

**回归面**

- `pnpm test` → exit=0：server 2 files / 32 tests、web 3 files / 17 tests、executor 10 files / 100 tests，共 149 条全绿。
- `pnpm lint` → exit=0；`pnpm typecheck` → exit=0。
- 直接引用方：`route.ts` ← `app.ts` / `index.ts` / `route.test.ts`（server 测试 + typecheck 覆盖）；`contract.ts` 本轮未改字段，`feedback/types.ts` 与 `FeedbackPanel.tsx` 无需同步；`api/run.ts` 只加注释，web 17 条全绿。`app.ts` 仍只注册 `/api/health` 与 `/api/run`。

**新发现**：两轴均为必修 0 项、判据 0 项。

**结论**：通过。必修项清零，判据全部有处置；`Status` 代填为 `ready-for-human`。
