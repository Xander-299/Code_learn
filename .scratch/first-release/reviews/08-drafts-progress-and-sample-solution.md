# 08-drafts-progress-and-sample-solution 审查报告（第 1–2 轮）

Status: ready-for-human
固定点: `f2d43661917c3449a3b8e4a8c7a3eefc946a91de`（开工时 HEAD；交付未提交，是工作树）
审查日期: 2026-12-16
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards-r1g（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r1h（workbuddy-own/hy4flash）
审查范围: 工单 08 的交付：`apps/server/src/curriculum/{loader.ts,loader.test.ts,types.ts}`、`apps/server/src/run/{route.ts,route.test.ts,contract.ts,realExecutor.integration.test.ts}`、`apps/web/src/{App.tsx,drafts.ts,drafts.test.ts,progress.ts,progress.test.ts,app.css,feedback/types.ts}`、`apps/web/src/components/{ChapterNav.tsx,FeedbackPanel.tsx,FeedbackPanel.test.tsx}`、`apps/web/src/__tests__/App.test.tsx`、`docs/spec.md` §7、`README.md`、工单自身
未纳入: 工单 01–07、09–12 的既有交付与并行残留；`apps/web/src/api/run.ts`（03 交付，本张未改）；WSL 副本里的未跟踪残留 `.scratch/first-release/issues/02-sandbox-execution-contract.md`

结论: 第 2 轮通过 —— 必修清零（第 1 轮唯一必修规格 R-01 已复核关闭）；第 2 轮新增必修 0、新增判据 0；原判据 8 项全部有处置

> 两个轴分开审、结论不合并。**必修**是违反写明规范或规格要求缺失/做错；**判据**不阻塞但每条都要有处置。

## 必修项

| ID | 轴 | 位置 | 问题（引用规范/规格原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 规格 | `apps/web/src/App.tsx:44-50,85-91`；`apps/web/src/progress.ts:48-60` | 切题触发的 fetch 完成后，`setExercise(next)` 与 `setCode(loadDraft(...) ?? next.startingCode)` 都不经过 `handleCodeChange`，因此不调用 `saveDraft`。首次打开某题且还没有 `draft:<id>` 时，编辑器显示 **Starting Code**，但 localStorage 里没有该草稿；随后切到另一题再回来，`loadDraft` 仍为空，又回到 **Starting Code**。工单验收第 1、7 条要求「每个 **Exercise** 一份**草稿**……刷新页面后草稿与进度都还在」。现有 `App.test.tsx` 的草稿用例不是首次访问场景：它先 `replaceEditorDoc` 才切题，每次都先写入草稿，漏掉了这个回归。 | 首次加载题目后把初始代码保存为 `draft:<exerciseId>`（在 fetch 的 then 里对 `next.id` 调 `saveDraft`，或引入不依赖旧 `exercise` 的显式初始写入），确保空字符串草稿与 **Starting Code** 都按同一路径持久化；保持切题令牌/取消语义不变。 | 在 `App.test.tsx` 或 `drafts.test.ts` 加回归：初始无 localStorage → 打开 basics-01 → 不编辑直接切到 basics-02 → 切回 basics-01 → 断言 `localStorage.getItem('draft:basics-01') === exercises['basics-01'].startingCode` 且编辑器显示同一代码；再重新 mount（不清 localStorage）后仍在；并加空字符串草稿的同类用例。`pnpm --filter @code-learn/web test` 原 40 条 + 新用例全绿。 | 已修 | `App.tsx` 的 fetch 完成分支在 `savedDraft === null` 时先 `saveDraft(next.id, next.startingCode)`；新增 `App.test.tsx`「首次打开没有草稿的 Exercise 也会把 Starting Code 存为草稿，不编辑切走再回来与刷新后仍在」「空字符串草稿不被 Starting Code 覆盖，切走再回来仍是空」；`pnpm --filter @code-learn/web test` → `Test Files 4 passed`、`Tests 42 passed`（App.test.tsx 18 条）；`pnpm test` → exit 0（executor 116 + server 102 + web 42）。 |

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `apps/server/src/run/contract.ts:6` | 头注释写「全部通过时必带 `sampleSolution`」，但同一个 `Feedback` 类型也是 `RunExecutor.execute` 的返回类型，执行器层按设计永不附带（由 `route.ts:89` 的 `completeFeedback` 在 HTTP 边界补上）。共享类型上的承诺只对 HTTP 层成立，属误导性注释（Fowler：Mysterious Name 一族）；字段自身的 docstring 已写清分层，仅头行过强。 | 把头行改成「HTTP 响应在 `passed` 时必带；执行器层可不带，由 HTTP 边界附上」，或删掉头行这半句。 | 已修 | 人 2026-12-16 批「已修」。`contract.ts` 头注释改为「`passed` 的 HTTP 响应必带 `sampleSolution`，执行器层不附带，由 HTTP 边界从题库补上」；`pnpm typecheck` exit 0、`pnpm test` exit 0。 |
| J-02 | 标准 | `apps/web/src/components/ChapterNav.tsx:35` | `data-progress={status}` 没有任何消费者：`app.css` 只用 `.chapter-nav__exercise-row`，测试都用文本断言，属 Speculative Generality。 | 删掉该属性；或保留并注明是给后续 E2E 的选择器。 | 已修 | 人 2026-12-16 批「已修」。删除 `ChapterNav.tsx` `<li>` 的 `data-progress`；进度仍由可见的「已完成」/「已尝试」文字呈现；`pnpm --filter @code-learn/web test` → `Tests 42 passed`。 |
| J-03 | 标准 | `apps/web/src/App.tsx:26-27` | `useState(() => getLearnerId())` 在渲染期初始化器里做 localStorage 写入（首次调用产生副作用）；StrictMode 双调渲染时会写两次（幂等但违反渲染纯性约定）。 | 初始化器只读（无值则在 effect 写入），或接受并加注释说明幂等。 | 接受 | 人 2026-12-16 批「接受」：`getLearnerId()` 幂等且读取/写入同一 `learnerId` 键，保留现状。 |
| J-04 | 标准 | `apps/web/src/progress.ts:3-9` | 进度转换规则全文复述于注释，而权威文本刚写进 `docs/spec.md:347`；`docs/file-layout.md`「一个事实只在一处写全，其它地方链接过去，不复制一份」。属轻度重复，风险是两条文本漂移。 | 注释精简为「转换口径见 `docs/spec.md` §7」并保留各分支的一句理由；或接受现状。 | 接受 | 人 2026-12-16 批「接受」：注释保留分支理由，接受与 §7 的轻度重复，后续改口径时两边同步。 |
| J-01 | 规格 | `apps/web/src/api/run.ts:16-22`、`App.tsx:85` | `runExercise` 内部自己再调一次 `getLearnerId()`，而状态/进度用 `App` 初始化的 `learnerId`；两者当前映射到同一个 localStorage `learnerId`，功能正常，但同一次 **Run** 的缓存归属走了两个读取点，未来若允许会话中变更 `learnerId` 会分叉。规格只要求前端生成并持久化一个匿名标识（`docs/spec.md` §5.1）。 | 可把已取得的 `learnerId` 显式传给 `runExercise` 保持单一来源；或接受现状并记录。 | 接受 | 人 2026-12-16 批「接受」：两处读同一个 localStorage 键且本张不新增改 `learnerId` 的路径，保留现状。 |
| J-02 | 规格 | `apps/server/src/run/route.ts:85-111`；工单 Comments 偏离说明 4 | `passed` 但题库缺解答时把整个响应替换成 `test_error` / `platformFailure`。规格只规定 `passed` 响应带 `sampleSolution`、平台错误与学员失败分开；工单没有要求「缺解答降级」。它符合「这是我们的 bug」的 `test_error` 语义，但会抹掉本次真实 **Run** 的诊断/输出/耗时，也让本该 `passed` 的判定变成 `test_error`。 | 由产品/审查决定保留（作为题库错误）或改为明确的平台错误形状；若保留，把理由写进报告/工单偏离项。 | 已修 | 人 2026-12-16 批「已修」。`loader.ts` 改为要求每个 **Exercise** 有非空 fenced `--solution--`（缺失/空在加载时报错，并新增 `loader.test.ts` 用例），`ExerciseDocument.solution` 改为 `string`；删除 `route.ts` 的缺解答降级分支及旧 route 用例，`completeFeedback` 只做 passed 附加/其它状态剥离；`pnpm --filter @code-learn/server test src/curriculum/loader.test.ts src/run/route.test.ts` → `Test Files 2 passed`、`Tests 55 passed`；`pnpm test` → exit 0（server 102）。 |
| J-03 | 规格 | `apps/web/src/components/FeedbackPanel.tsx:83-99` | `compile_error` 且无可见 **Diagnostic** 时提示「若题目使用 Hidden Test，也可能是 Hidden Test 无法与当前代码一起编译」。`docs/spec.md` §5.2 只要求通用提示「请学员对照 Goal 检查函数名、参数与返回类型，不展示隐藏测试内容」。当前措辞不展示测试源码/函数名，但提及 **Hidden Test** 并暴露「可能是注入模块编译失败」的实现机制。 | 若严格按规格字面，可去掉最后一句 Hidden Test 相关文案，只留对照 Goal 的通用提示；或经人判断接受（不泄露具体测试内容）。 | 接受 | 人 2026-12-16 批「接受」：这是 07 的既有文案，本张未改，且不泄露具体 Hidden Test 内容，保留现状。 |
| J-04 | 规格 | 工单 Comments、`docs/spec.md` §7；WSL 残留 `02-sandbox-execution-contract.md` | 交付在 §7 新增了 `attempted` 写值口径；工单偏离说明 2 自称「`docs/spec.md` §7 只规定了键与值形状，没有规定何时写 attempted」，但现有规格文件是本次改动的一部分。新增内容合理，但改动技术参考的同时又在工单里声明原规格未规定，交接叙述不自洽。另有 WSL-only 未跟踪 02 工单残留（不在本张范围）。 | 由 lead 在报告中明确 §7 这次补写的转换口径是否视为规格变更；02 残留是并行残留，转交清理。 | 已修 | 人 2026-12-16 批「已修」。工单 Comments 已改成「本张开始前 §7 只规定键与值形状，本张补充转换口径并同步写入」，并删除初稿里「缺解答落 test_error」的旧说法；本报告流程说明记录 WSL 的 02 残留是并行残留、未触碰。 |

## 已核对成立（下一轮不要重做）

### 标准轴（reviewer-standards-r1g，workbuddy-own/glm-5.3-flash；亲跑）

- 规范与落点：`AGENTS.md` 的 Windows 编辑 / WSL 运行与 runc 约定遵守；`docs/file-layout.md` 测试文件在被测代码旁边、`drafts.ts`/`progress.ts` camelCase、组件 PascalCase、无新顶层目录；`docs/spec.md` 是唯一技术参考且 §7 已同步；`GLOSSARY.md` 术语（Exercise / Chapter / Run / Feedback / Diagnostic / Hidden Test / Test Label / Starting Code / Reference Solution / Sample Solution）无违规；只读端点仍不返回 `tests`/`labels`/`solution`。
- 规范核对：`docs/spec.md:247`「Sample Solution 只通过响应附带，不设单独端点」——无新端点，`route.ts` 在边界附上并剥离其它状态；ADR 0004 门禁归属 09 未提前实现；证据规则要求的验证命令可复跑，4 条能红记录在位（审查者复核了守卫位置与失败计数）。
- 复跑（WSL 原生盘，runc）：`pnpm lint` exit 0；`pnpm typecheck` exit 0（三个包）；`pnpm --filter @code-learn/server test` → 6 files / **102 passed**；`pnpm --filter @code-learn/web test` → 4 files / **40 passed**；`pnpm --filter @code-learn/server build` exit 0；`git diff --check` exit 0。executor 116 条与 19 条真容器集成由实现者记录、审查者未亲跑（executor 包本张零 diff，集成改动仅加断言，静态核对无风险）。
- 静态核对：`completeFeedback` 剥离/附加逻辑与 `docs/spec.md:236,247` 对应；`drafts.ts` 用 `??` 正确处理空字符串草稿；`progress.ts` 对损坏 JSON 与非法值做了防御且有测试；切题加载窗口的草稿防串题守卫与注释一致。

### 规格轴（reviewer-spec-r1h，workbuddy-own/hy4flash；亲跑 + 静态核对）

- 工单八条验收静态逐条：2（恢复按钮一次点击同时改编辑器与 `draft:<id>`，**Run** 在途/加载窗口禁用，不动进度与 **Feedback**）、3（`ChapterNav` 在当前题旁显示「已完成」）、4 与 5（`FeedbackPanel` 只在 `status === 'passed'` 且字段非空时展示，五种未通过状态不展示）、6（HTTP 边界 `completeFeedback` 对 `passed` 附加、其它状态剥离）、8（`ChapterNav` 只读 progress，所有按钮没有 `disabled` 分支）在静态与现有测试范围内成立；验收 1 的「切题后回来」与 7 的「刷新后草稿」在**已有草稿**场景成立（首次访问缺口见 R-01）。
- 只读端点不泄露（亲跑 dist 的 HTTP 探针）：`/api/curriculum` 200、`/api/exercises/basics-01` 200、不存在 id 返回 404 `{"error":"exercise_not_found"}`；合并响应 `hasSolution=false, hasTests=false, hasLabels=false`；`PublicExercise` 只返回 id/title/language/judge/goal/startingCode/hints。
- 题库：`loader.ts` 把 `--solution--` fenced block 解析成去 fence 的 Rust 源码，空 fenced block 明确报错；三道现有题目的 `--solution--` 均非空；`grep` 确认 GET 路由源码没有 `sampleSolution`。
- 亲跑命令（WSL 原生盘，Node v26.15.0 / pnpm 12.15.0，Windows 与 WSL 文件 `cmp` 一致）：`git rev-parse` 为固定点、`git log <sha>..HEAD` 为空、`git diff --check` exit 0；`docker info` 的 DefaultRuntime 为 `runc`；`pnpm test` exit 0，executor **116** + server **102**（`route.test.ts` 30、`realExecutor.integration.test.ts` 19、`loader.test.ts` 25）+ web **40**；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit 0。
- 能红复核（`/tmp` 临时副本，不动仓库）：去掉 `FeedbackPanel` 的 `status === 'passed'` 守卫 → `FeedbackPanel.test.tsx` 5 failed + `App.test.tsx` 1 failed，共 `6 failed | 34 passed`，exit 1；去掉 `completeFeedback` 的 passed 附加/非 passed 剥离 → `route.test.ts` + 真容器集成共 `10 failed | 92 passed`，exit 1。

## 复核清单（给下一轮）

- [ ] R-01（规格）：确认首次打开题目（初始无 localStorage）后 `draft:<exerciseId>` 即保存了 **Starting Code**；切走再回来与重新挂载后编辑器仍是同一代码；空字符串草稿的回归也在；`pnpm --filter @code-learn/web test` 原 40 条 + 新用例全绿。
- [ ] 回归：R-01 修复不能破坏 `handleCodeChange` 的旧题防串写、空字符串草稿、恢复按钮不动进度/Feedback、**Run** 在途禁用；`pnpm test`（executor 116 + server 102 + web 40 + 新增）与 `pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check`。
- [ ] 判据项：逐条确认处置已回填；人批「已修」的项复核证据，其余只确认处置（接受/转出）已记录，不重新裁决。
- [ ] 直接引用方：`route.ts` ← `app.ts`/`index.ts`/`route.test.ts`；`loader.ts` ← `loader.test.ts`/`routes.test.ts`/集成；`App.tsx`/`ChapterNav.tsx`/`FeedbackPanel.tsx` ← 各自测试 + `App.test.tsx`。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | reviewer-standards-r1g（glm-5.3-flash） / reviewer-spec-r1h（hy4flash） | 1（规格 R-01） | 8（标准 J-01…J-04、规格 J-01…J-04） | 不通过，Status: changes-requested |
| 2 | 2026-12-16 | reviewer-standards-r2（glm-5.3-flash） / reviewer-spec-r2（hy4flash） | 0 新增（R-01 复核关闭） | 0 新增（原 8 条均有处置） | **通过（必修清零）**，Status: ready-for-human |

## 流程说明（实现者代填）

首次派发两个只读子代理时没有在 `subagent` 调用里指定 `provider`/`model`，子代理继承了与实现者相同的默认模型，不满足「审查者使用与实现者不同的模型」；该次只作预检、不计入本报告结论。发现后用 `list_subagent_models` 查到的授权路由重新派出了独立上下文：标准轴 `reviewer-standards-r1g` 指定 `workbuddy-own/glm-5.3-flash`，规格轴 `reviewer-spec-r1h` 指定 `workbuddy-own/hy4flash`，本报告只并入这两名正式审查者的发现。报告中的第 1 轮结论与判据编号来自这两名正式审查者。

## 第 1 轮处置后的回归（实现者，2026-12-16）

人 2026-12-16 对 8 条判据的处置：标准 J-01 已修、J-02 已修、J-03 接受、J-04 接受；规格 J-01 接受、J-02 已修、J-03 接受、J-04 已修。只改了必修 R-01 与上述人批「已修」的判据项，其余判据只回填处置，没有顺手改别的东西。

```sh
pnpm test ; echo "test_exit=$?"        # test_exit=0；executor 116 + server 102 + web 42 = 260
pnpm lint ; echo "lint_exit=$?"        # lint_exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # typecheck_exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # build_exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # diff_check_exit=0
```

关键输出：`src/__tests__/App.test.tsx (18 tests)`、`src/components/FeedbackPanel.test.tsx (20 tests)`、`src/drafts.test.ts (1 test)`、`src/progress.test.ts (3 tests)`、`src/curriculum/loader.test.ts (26 tests)`、`src/run/route.test.ts (29 tests)`、`src/run/realExecutor.integration.test.ts (19 tests，真容器全部执行未跳过)`；`apps/web: Tests 42 passed`、`apps/server: Tests 102 passed`、`packages/executor: Tests 116 passed`。

## 第 2 轮复审（2026-12-16）

固定点: `f2d43661917c3449a3b8e4a8c7a3eefc946a91de`（开工时 HEAD；交付未提交，是工作树）
审查日期: 2026-12-16
审查者: 标准轴 reviewer-standards-r2（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r2（workbuddy-own/hy4flash）——均为新的独立只读上下文，模型不同于实现者
审查范围: 第 1 轮报告全部发现项（R-01、两轴 J 项）的逐条闭环 + 本轮改动回归面（改过文件的直接引用方）；第 2 轮不重做全量审查
未纳入: 同第 1 轮（01–07、09–12 既有交付、`apps/web/src/api/run.ts`、WSL 的 02 并行残留）

结论: **通过** —— 本轮新增必修 0 项、新增判据 0 项；第 1 轮必修 R-01 复核关闭，原 8 条判据全部有处置。

### 逐条闭环（两轴一致）

| ID | 上轮处置 | 复核结果 | 证据（复审者亲跑/核对） |
|---|---|---|---|
| R-01（规格） | 已修 | **成立，关闭** | `App.tsx` fetch 完成时 `savedDraft === null` 先 `saveDraft(next.id, next.startingCode)` 再 `setCode(savedDraft ?? next.startingCode)`；新增两条「首次打开没有草稿的 Exercise……」「空字符串草稿不被 Starting Code 覆盖……」用例通过（App.test.tsx 18、web 42）；旧题防串写守卫、恢复按钮、Run 在途禁用未受影响。 |
| 标准 J-01 | 已修 | **成立** | `contract.ts` 头注释已改成「`passed` 的 HTTP 响应必带 `sampleSolution`，执行器层不附带，由 HTTP 边界从题库补上」；typecheck/test 全绿。 |
| 标准 J-02 | 已修 | **成立** | `ChapterNav.tsx` 的 `<li>` 只剩 `key`/`className`，全仓 `grep data-progress` 零命中；进度仍由可见「已完成/已尝试」文字呈现。 |
| 标准 J-03 | 接受 | **处置已回填，不重裁** | 报告与工单 Comments 均记人 2026-12-16 批「接受」及理由（`getLearnerId()` 幂等）；代码未改。 |
| 标准 J-04 | 接受 | **处置已回填，不重裁** | 报告与工单 Comments 均记人批「接受」及理由（注释与 §7 轻度重复暂留）；未扩大处理。 |
| 规格 J-01 | 接受 | **处置已回填，不重裁** | 报告与工单 Comments 均记人批「接受」及理由（两处读同一 localStorage 键）；`api/run.ts` 未改。 |
| 规格 J-02 | 已修 | **成立** | `loader.ts` 要求 `--solution--` 存在且 fenced block 非空（新增缺小节/空块用例），`ExerciseDocument.solution` 改为 `string`；`route.ts` 的缺解答降级分支已删，只做 passed 附加/非 passed 剥离；server 102 条全绿（route 29、loader 26、真容器集成 19）。 |
| 规格 J-03 | 接受 | **处置已回填，不重裁** | 报告与工单 Comments 均记人批「接受」及理由（07 既有文案，不泄露具体 Hidden Test 内容）；该句未改。 |
| 规格 J-04 | 已修 | **成立** | 工单 Comments 已改成「本张开始前 §7 只规定键与值形状，本张补充转换口径并同步写入」；修订段明确 §7 新增是技术参考的规格补充，初稿旧说法已标为快照；WSL 02 残留注明并行残留、未触碰。 |

### 标准轴回归（reviewer-standards-r2，亲跑）

- `pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit 0；`docker info` Default Runtime 为 `runc`。
- `pnpm --filter @code-learn/web test` → 4 files / **42 passed**；`pnpm --filter @code-learn/server test` → 6 files / **102 passed**（真容器集成 19 条未跳过）；executor **116 passed**；合计 **260**。
- 直接引用方均绿：`route.ts` ← `app.ts`/`route.test.ts`/集成；`loader.ts`/`types.ts` ← `loader.test.ts`/`routes.test.ts`；`App.tsx`/`ChapterNav.tsx`/`FeedbackPanel.tsx` ← 各自测试 + `App.test.tsx`；`solution: string` 收紧未让只读端点泄露 `sampleSolution`。
- 本轮未发现新必修/新判据，未扩大范围审别的东西。

### 规格轴回归（reviewer-spec-r2，亲跑）

- 固定点为 `f2d4366…`、`git log <sha>..HEAD` 为空、交付为工作树；Windows 与 WSL 的 `App.tsx` / `route.ts` / `loader.ts` / `App.test.tsx` 四份 `sha256sum` 一致。
- 环境：WSL 原生盘 `/home/panda/code-learn`，Node v26.15.0、pnpm 12.15.0，`docker info --format '{{.DefaultRuntime}}'` → `runc`。
- `pnpm test` exit 0（executor 116 + server 102 + web 42 = 260）；`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit 0。
- R-01 修复未破坏旧行为：旧草稿恢复、空字符串草稿、恢复按钮不改进度/Feedback、Run 在途禁用、切题加载窗口防串写均在 web 42 条内通过；服务端路由/题库/执行器集成与前端直接引用方均回归通过。
- 阶段 4 不重跑第 1 轮突变实验，按既有能红记录采信并复核守卫位置与断言存在；本轮未发现新必修/新判据。

### 交付判据核对

- 报告里必修项全部关闭（R-01 已复核成立；无转出必修项）。
- 原 8 条判据（标准 4、规格 4）全部有处置：已修 4（标准 J-01/J-02、规格 J-02/J-04）证据成立，接受 4（标准 J-03/J-04、规格 J-01/J-03）理由已回填。
- 自证命令可复跑且结果已写进工单 Comments；工单 Comments 已点名所有偏离规格/字面处与澄清。
- `Status: ready-for-human`。
