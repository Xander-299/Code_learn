# 03: Run 契约与假执行器

**What to build:** 在页面里点「运行」，后端返回一份**假**的 **Feedback**，右栏把它渲染出来。整个往返链路先立起来，但执行是确定性替身——这样契约、状态分类与反馈面板可以在沙箱还没接好时先成型，测试也快而稳定。

**Blocked by:** 01

**Status:** ready-for-human

- [x] 一个同步端点接受「题目 + 代码 + 匿名标识」，返回完整 **Feedback** —— `POST /api/run`（`apps/server/src/run/route.ts`）；`pnpm --filter @code-learn/server test` 中「驱一次真实请求，返回完整的 Feedback 形状」「把请求里的题目、代码与匿名标识原样交给执行器，并让响应沿用同一个 runId」通过
- [x] 代码长度上限 64 KiB，超限被拒绝 —— `route.test.ts`「代码恰好 64 KiB 被接受，超过 1 字节被拒绝且不调用执行器」「64 KiB 按字节算：32769 个双字节字符超限，32768 个恰好通过」；超限返回 HTTP 413 与 `{ "error": "code_too_large" }`
- [x] 六种状态（通过、编译失败、测试失败、平台出错、超时、配额）在响应契约里都有位置 —— `apps/server/src/run/contract.ts` 的 `RUN_STATUSES` 六个值；`route.test.ts` 逐状态断言「假执行器指定 X 时，响应的 status 原样返回」；`FeedbackPanel.test.tsx` 六状态都能渲染
- [x] 点「运行」后右栏渲染：诊断原文、stdout、逐条测试结果 —— `apps/web/src/__tests__/App.test.tsx`「点「运行」把代码 POST 到 /api/run，并把 Feedback 渲染到右栏」与 `FeedbackPanel.test.tsx`「渲染 Diagnostic 原文、stdout 与逐条测试结果（含 Test Label 与 panic）」通过
- [x] 假执行器可被指定返回任意一种状态，用于驱动前端各种场景 —— `createFakeExecutor(status)`；服务端用 `FAKE_RUN_STATUS` 选择（默认 `passed`，未知值报错），`fakeStatusFromValue` 对六种状态逐条断言通过；README 记了用法
- [x] 后端测试通过：驱一次真实请求、断言响应形状与状态映射，不依赖真实编译器 —— `pnpm --filter @code-learn/server test` → 2 files / 32 tests passed（`route.test.ts` 30 条）；全程 `app.inject()` + 假执行器，不起容器、不调 `rustc`

## Comments

### 2026-12-15 交付（实现者记录）

**做了什么**

- 后端 `apps/server/src/run/`：
  - `contract.ts`：学员最终看到的 **Feedback** 契约（`docs/spec.md` §5.2）：六种 `status`（含 `quota`）、`Diagnostic`、逐条测试结果（带 **Test Label**）、`stdout`/`stderr`、截断标记、`durationMs`、`toolchain`，以及可选的 `sampleSolution`。
  - `executor.ts`：API 与执行之间的 `RunExecutor` 缝（返回学员可见的 **Feedback**）；03 的假实现与 04 的真实现都走它。
  - `fakeExecutor.ts`：确定性假执行器，可指定六种状态；`fakeStatusFromValue` 读 `FAKE_RUN_STATUS`（默认 `passed`，未知值启动即报错）。测试名与 **Test Label** 借用 `docs/spec.md` §3.3 示例题的数据。
  - `route.ts`：`POST /api/run`。校验 `exerciseId` / `code` / `learnerId`；代码按 UTF-8 字节计 64 KiB（超限 HTTP 413 + `{ "error": "code_too_large" }`）；每次生成新 `runId`；执行器抛错时返回 `test_error` 的完整 **Feedback**，不是 500，也不冒充 `test_failed`。
- 前端：
  - `apps/web/src/feedback/types.ts`：同一条 HTTP 契约的前端类型（两应用不共享包，形状各声明一次）。
  - `apps/web/src/api/run.ts`：`runExercise()` POST `/api/run`；`getLearnerId()` 首次用 `crypto.randomUUID()` 生成并存 `localStorage` 的 `learnerId` 键，之后复用。服务端不建用户记录。
  - `apps/web/src/App.tsx` 顶部加「运行」按钮（运行中禁用）；`FeedbackPanel.tsx` 渲染状态、Diagnostic 的 `rendered` 原文、标准输出、按 **Test Label** 逐条列出的测试结果与失败项的 panic 文本。
- `README.md`：「当前状态」与本地开发说明补上 Run 端点、假执行器与 `FAKE_RUN_STATUS`。

**偏离规格/字面的地方（点名）**

1. **`passed` 响应暂不带 `sampleSolution`**：`docs/spec.md` §5.2 与 `docs/specs/0001-first-release.md`「Feedback 契约」要求全部通过时随响应附带 **Sample Solution**。工单 03 没有题库与 **Reference Solution**（05 才有题，08 才展示）；契约类型里已留可选字段，值等 08 补，前端也不渲染。
2. **Test Label 来自假执行器的固定数据，不是题库**：真实标签要等 05/06 从 **Exercise** 的 `--labels--` 读取；03 借用 `docs/spec.md` §3.3 的示例题测试名与标签，仅用于契约与前端渲染。
3. **不校验 `exerciseId` 是否存在**：题库加载是 05；03 只校验它是非空字符串。
4. **`quota` 由假执行器直接产出**：真实限流属于 10；执行器契约（02）只有五种状态、没有 `quota`。04 接真执行器时需要把执行器状态映射进本契约，`quota` 由 10 在 API 层产生。
5. **`apps/server` 新增的依赖是 API 层执行缝 `RunExecutor`**，不是直接调用 `packages/executor`；04 用它替换假实现。
6. **`durationMs` 现在由假执行器给固定值**：真实实现由 04 用执行器的 `compileMs` + `runMs` 合成。
7. **运行按钮放在三栏上方的工具条里**（`App.tsx` 的 `run-bar`）：规格只说「点运行」，没规定控件位置；不新增区域，保持三栏是三个可命名 `region`。
8. **状态文案比 `docs/spec.md` §5.2 的学员措辞短**（`FeedbackPanel.tsx` 的 `STATUS_TEXT`：只有「运行环境出错」「超时」「稍后再试」等短词，没有 `test_error` 的完整措辞、超时的死循环/死锁建议等）：这些文案与视觉区分是工单 07 的验收项，本张只保证六种状态都能渲染；转 07（2026-12-15 审查规格轴 J-03 确认）。

**怎么验证的（在 WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`）**

```sh
pnpm --filter @code-learn/server test
# exit=0；Test Files 2 passed，Tests 32 passed（route.test.ts 30 条）
pnpm --filter @code-learn/web test
# exit=0；Test Files 3 passed，Tests 17 passed
pnpm lint; echo "exit=$?"        # exit=0
pnpm typecheck; echo "exit=$?"   # exit=0
pnpm build; echo "exit=$?"       # exit=0
pnpm test; echo "exit=$?"        # exit=0；server 32 + web 17 + executor 100 = 149 条通过
```

- 后端契约（主缝）：`apps/server/src/run/route.test.ts` 用 `buildApp()` + `app.inject()` 驱真实请求、假执行器替身：响应九个字段的形状、六种状态逐条、每次 `runId` 不同、请求字段原样交给执行器、Diagnostic 原文、Test Label 与 panic、stdout、64 KiB 边界（含按字节算的双字节字符）、400 校验、413 超限不调用执行器、执行器抛错落 `test_error`。
- 前端：`apps/web/src/__tests__/App.test.tsx` 点「运行」断言 POST `/api/run` 的 body（`exerciseId` / `code` / `learnerId`）与 `learnerId` 已存 `localStorage`，并渲染诊断原文、stdout、Test Label、panic；`apps/web/src/components/FeedbackPanel.test.tsx` 覆盖六种状态与三类内容。

**仍然存在的**

- `App.test.tsx` 点击后 CodeMirror 在 jsdom 打印 `TypeError: textRange(...).getClientRects is not a function` 的 stderr 噪声（jsdom 没有 Range 布局 API）；测试仍通过。此前不点击、不等待的用例没触发它。
- 浏览器里对真实 dev server 的观感（按钮位置、面板排版）仍只有 jsdom 渲染断言，没有视觉验收。

### 2026-12-15 第 1 轮审查后修复

审查报告：`.scratch/first-release/reviews/03-run-contract-with-fake-executor.md`（第 1 轮：必修 2 / 判据 7）。

- **R-01（转 08）**：`sampleSolution` 响应契约的验收转出到 `.scratch/first-release/issues/08-drafts-progress-and-sample-solution.md:16`（「全部通过的响应附带 **Sample Solution**（`sampleSolution` 字段），其它五种状态永不附带 —— 由工单 03 审查转出（R-01）」）；03 本张不造数据、不改响应。
- **R-02（已修）**：`apps/server/src/run/route.ts` 给 `/api/run` 设 `bodyLimit: 512 KiB`（容得下 64 KiB 代码经 JSON 最坏 6 倍转义），并在路由 `errorHandler` 把 `FST_ERR_CTP_BODY_TOO_LARGE` 映射成 `413 { error: 'code_too_large' }`。`route.test.ts` 新增两条：64 KiB 控制字符经转义后仍 200；约 1 MiB 请求体 → 413 `{ "error": "code_too_large" }`。
- **J 项处置**（人 2026-12-15 批示）：标准 J-01 接受、J-02 接受并补注释（`api/run.ts` 说明非安全上下文的降级分支）、J-03 接受、J-04 接受；规格 J-01 接受、J-02 已修（非法 JSON 也映射成 400 `{ "error": "invalid_request" }` 并补测试）、J-03 接受并补进本工单偏离第 8 条（转 07）。
- 回归（WSL 原生盘）：`pnpm --filter @code-learn/server test` → 2 files / 32 tests passed，exit=0；`pnpm --filter @code-learn/web test` → 3 files / 17 tests passed，exit=0；`pnpm typecheck` / `pnpm lint` exit=0。

### 2026-12-15 第 2 轮复审（reviewer-standards-r2 / reviewer-spec-r2）

两轴均按阶段 4 只做逐条闭环与回归面。第 1 轮必修 R-01（转 08）与 R-02（已修）复核成立；7 条判据处置均已回填，其中人批「已修」的规格 J-02 复核成立；两轴新增必修 0 项、判据 0 项。回归：`pnpm test` exit=0（server 32 / web 17 / executor 100，共 149 条）、`pnpm lint` exit=0、`pnpm typecheck` exit=0。结论：通过，必修清零，`Status` 改为 `ready-for-human`。
