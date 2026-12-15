# 05-curriculum-index-and-chapter-nav 审查报告（第 1 轮）

Status: ready-for-human
固定点: 75832eafd6ee614ed83c317df8854ffa27491e0e（交付未提交，是工作树）
审查日期: 2026-12-15
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards-r1（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r1（workbuddy-own/minimax-m4）
审查范围: 本张 05 的交付：`curriculum/zh/{index.yaml, chapters/**/*.md}`；`apps/server/src/curriculum/{loader,types,routes,loader.test,routes.test}.ts`；`apps/server/src/app.ts`（题库注入与只读端点）；`apps/server/src/run/route.ts` 与 `route.test.ts`（仅 `exerciseId` 存在性校验这一处 hunk）；`apps/server/package.json`（`yaml`）；`apps/web/src/api/curriculum.ts`、`apps/web/src/components/{ChapterNav,GoalPanel}.tsx`、`apps/web/src/curriculum/types.ts`、`apps/web/src/exercise/types.ts`、`apps/web/src/App.tsx`、`apps/web/src/app.css`、`apps/web/src/__tests__/App.test.tsx`、`apps/web/package.json`（`react-markdown`）；删除 `apps/web/src/exercise/firstExercise.ts` 与 `apps/web/src/__tests__/firstExercise.test.ts`；`pnpm-lock.yaml`、`README.md`、工单 05 自身
未纳入: 上一张 02a–02f / 03 / 04 的未提交改动（`packages/executor/**`、`apps/server/src/run/{realExecutor*,fakeExecutor,contract,executor}.ts`、`apps/server/{tsconfig*.json,vitest.config.ts}`、根 `package.json`、`pnpm-workspace.yaml`、`eslint.config.js`、`fixtures/executor/**`、`infra/executor-image/**`、`docs/measurements/**`、`docs/setup/**`、`AGENTS.md`、`docs/agents/*`、`docs/file-layout.md`、`apps/web/src/{api/run.ts,feedback/*,components/FeedbackPanel*,components/CodeEditor.tsx,main.tsx,tokens.css}`、`.scratch/first-release/issues/{02*,03,04,06,08,10}.md`、`.scratch/first-release/reviews/*`、`.scratch/executor-contract/spec.md`），以及 `README.md` / `app.css` / `App.tsx` / `apps/server/package.json` / `pnpm-lock.yaml` 里属于 03/04 的 hunk
第 1 轮修复后，`docs/spec.md` 的 §3.1 / §5.1 / §5.3 纳入本张范围（其余 hunk 仍属 02f/04）。

结论: 第 1 轮**不通过**（必修 3 项、判据 12 项 + 实现者新增 1 项）→ 第 2 轮**通过**（必修清零）→ 第 4 轮规格轴新必修 R-03 按人裁决修在本张 → 第 5 轮**通过**（必修清零；J-11 人批示接受）。最终：**通过，交付判据满足**。

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是看起来不对但需要判断，不阻塞交付，但每一条都要有处置。流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/agents/` 下的规则、`docs/file-layout.md`、`docs/adr/`，以及本批交付文件的直接引用方。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、工单 05（含 `## Comments` 里对两个规格洞的人答复）、`.scratch/first-release/spec.md`、`docs/spec.md` 的「3. 题库格式」「5.3 其余端点」「7. 前端」、`docs/specs/0001-first-release.md` 的「题库」「接口」「前端」「Testing Decisions」，以及引到的 ADR（0001 / 0004 / 0006 / 0008）。
3. 两个轴都是只读：只把发现作为最终回答交回，不修改仓库里的任何文件。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准/规格原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 标准 | `docs/spec.md:156` 与 `apps/server/src/curriculum/loader.ts:185-194` | 违反规格写明的字段规则。`docs/spec.md` §3.4：「`judge` \| `tests` 或 `compile`。前者需要 `--tests--` 与 `--labels--`；后者两者都不许出现」。`loader.ts` 只校验 `judge` 取值 ∈ {tests, compile}，**不校验判定方式声明与文件内容双向匹配**（G3，`docs/spec.md:174`、ADR 0008 Consequences「必须与文件内容双向匹配」）。现状：`judge: tests` 但没有 `--tests--`/`--labels--` 的文件、`judge: compile` 却带这两节的文件都会静默通过。工单 Comments 偏离 4 说「这些是 §3 的格式约束，不是 09 的 G1–G7」，但 G3 的『双向匹配』在 §3.4 字段表里就写着（§3.4 不是门禁小节），且 ADR 0008 把它列为 Consequences 的硬约束——本张 loader 既然已经解析了 tests/labels 两节是否存在，顺手校验零成本。工单交付没有可复现此缺口的测试（`loader.test.ts` 无「judge 与小节不匹配」用例）。 | 在 `parseExerciseFile` 里加双向校验：`judge === 'tests'` ⇔ `sections.has('tests') && sections.has('labels')`；`judge === 'compile'` ⇔ 两者皆无；报错消息沿用 `CurriculumLoadError` 风格并带 `filePath`。 | `loader.test.ts` 新增两条用例（tests 缺小节、compile 带小节）能红；`pnpm --filter @code-learn/server test` 全绿。 | 已修 | `loader.ts` 加 `judge` ⇔ tests/labels 双向校验；`loader.test.ts` 用例「judge: tests 缺少 --labels-- 时明确报错」「judge: compile 却带着 --tests-- 时明确报错」「judge: compile 且没有 --tests--/--labels-- 时通过」；`pnpm --filter @code-learn/server test` → 6 files / 66 tests passed。 |
| R-01 | 规格 | `apps/web/src/App.tsx:66-78`（`handleRun` 在 `await` 之后没有判定「当前选中题是否还是发起 Run 的那道」）；`apps/web/src/api/run.ts:16-28`（无取消/标识）；工单 `05-curriculum-index-and-chapter-nav.md:41` | 在 A 题点「运行」、响应回来之前切到 B 题，A 的 **Feedback** 会写进右栏并显示在 B 题下面。规格原文：`GLOSSARY.md:27-29`「**Feedback**: 一次 **Run** 产生的结构化结果」；`docs/specs/0001-first-release.md:74`「一次 **Run** 返回：…」；工单 05:14「切换题目后，**Goal**、**Starting Code**、**Hint** 都换成该题的内容」。Comments:41 声称「切题后…并清空旧 **Feedback**」，但那只在「响应先到、后切题」时成立 | `handleRun` 里先 `const exerciseId = exercise.id`；`await runExercise(...)` 之后用 ref（或与 `selectedExerciseId` 比较）判断当前选中题是否仍是它，不是就丢弃这次结果（不 `setFeedback`、不 `setError`）；`finally` 的 `setRunning(false)` 保留 | `App.test.tsx` 加一条能变红的用例：桩 `/api/run` 用 deferred promise → 点「运行」→ 切到「温度转换」→ resolve → 断言右栏没有旧题的 Diagnostic/状态（显示占位）；再对新题点运行能显示新题反馈。`pnpm --filter @code-learn/web test` | 已修 | `App.tsx` 用 `selectionTokenRef` 给每次切题加令牌，`handleRun` 在 `await` 之后核对令牌；`App.test.tsx` 用例「切题后，旧题在途的 Run 结果不会落到新题下面」；`pnpm --filter @code-learn/web test` → 2 files / 16 tests passed。 |
| R-02 | 规格 | `apps/server/src/curriculum/loader.ts:254-272`（`splitSections`：第一个小节标记之前的行因 `if (current !== null)` 被静默丢弃）；`loader.ts:314-341`（`parseHints`：非列表段落静默丢弃；空列表项原样保留为 `''`）；`loader.ts:196-229`（只校验 goal / starting-code 存在且非空）；本张删除的 `apps/web/src/__tests__/firstExercise.test.ts`（HEAD 上是唯一断言「Goal ≤200 字」「Starting Code 含 `fn main()` 且有 `// TODO`」的用例） | 规格原文：`docs/spec.md:161`「`--hints--` \| Markdown 列表，0–3 条。**每条非空**」、`:157`「`--goal--` \| Markdown，**不超过 200 字**」、`:158`「`--starting-code--` \| 单个 Rust 文件，必须含 `fn main()`，必须以 `// TODO` 标注待改处」；工单 05:16「加载器明确报错而不是静默跳过」。loader 校验了 id/文件名、`language`、`judge`、未知/重复小节，却对上面几条既不校验也不报错，并在两处**静默丢掉作者内容**。09 的七条门禁里只有「**Hint** 非空」沾边（`09-gates-and-violating-fixtures.md:11`），「必须是列表 / 0–3 条」「Goal ≤200 字」「Starting Code 的两个标记」没有任何工单认领 | ① 在 loader 补 `CurriculumLoadError`：第一个小节标记之前有非空白正文；`--hints--` 在第一个列表项之前有非空白正文；存在空列表项或超过 3 条；Goal 超 200 字；Starting Code 缺 `fn main()` 或 `// TODO`。② 若不愿让 loader 承担全部：①②（静默丢内容）必须在 loader 修掉，其余明确转 09——在 09 验收清单加一行「hints 必须是 Markdown 列表、0–3 条、每条非空；Goal ≤200 字；Starting Code 含 `fn main()` 与 `// TODO`」，本轮报告记 `转 09` | `loader.test.ts` 为每条加一条能变红的用例（当前这些输入全部「通过」）；`pnpm --filter @code-learn/server test` 全绿，且去掉校验时这些用例必须变红 | 已修 | `splitSections` 拒绝首节前正文；`parseHints` 只接受 Markdown 列表、拒绝空项与 >3 条；`parseExerciseFile` 校验 Goal ≤200、Starting Code 含 `fn main()` 与 `// TODO`；`loader.test.ts` 19 tests 含对应能红用例；`pnpm --filter @code-learn/server test` → 6 files / 66 tests passed。 |

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `apps/web/src/App.tsx:25-42, 44-64` | 首次挂载的 `fetchCurriculum` 失败后 `setLoadError`，但第二个 effect 只在 `fetchExercise` 成功时清 `loadError`；curriculum 加载失败后界面永远停在错误态没有重试路径。可接受（无重试属于后续工单），但错误态不可恢复这点值得记录。 | 接受（理由：草稿/进度/重试属 08/后续；首版一次性加载足够）或转后续工单。 | 接受 | 人 2026-12-15 批示：首版一次性加载，重试留给后续工单。 |
| J-02 | 标准 | `apps/server/src/curriculum/loader.ts:326-337` | `parseHints` 的列表项正则允许 `-` 后为空（`item[1]` 可为空串），且空 hint 会被 push 成 `''`——§3.4「每条非空」与 G5 只会在 09 门禁才发现。loader 已在此处 trim，加一行空校验成本极低。 | 可随 R-01 一起加「hint 非空」校验；或留 09 门禁。 | 已修 | 人 2026-12-15 批示已修：随规格 R-02 在 `parseHints` 拒绝空 Hint（`loader.test.ts`「--hints-- 有空项时明确报错」）。 |
| J-03 | 标准 | `apps/server/src/curriculum/loader.ts:380` 与 `apps/server/src/run/route.ts:116` | `isRecord` 在两个目录各写了一份，逐字重复。两处都是模块内私有 helper，抽公共包当前不划算；记录为已知重复，等第三处出现再抽。 | 接受（理由：仅两处、且分属 server 内两个子系统；抽包收益不抵复杂度）。 | 接受 | 人 2026-12-15 批示接受：仅两处、分属 server 内两个子系统，暂不抽公共 helper。 |
| J-04 | 标准 | `apps/web/src/api/curriculum.ts:8,17` | fetch 失败时把 `HTTP ${status}` 放进给用户看的中文错误消息（「题库加载失败（HTTP 500）」），而服务端 404/500 的 body 里有 `error` 码（如 `exercise_not_found`）未利用。同类口径在 App.tsx 的 `runExercise` 里如何处理可对照。 | 看后续工单对错误呈现的要求再定；建议保持现状并在 06+ 统一错误映射。 | 接受 | 人 2026-12-15 批示接受：保持现状，错误呈现后续统一。 |
| J-05 | 标准 | `apps/web/src/App.tsx:31-33` | `flatMap(...)[0]?.id` 依赖 Curriculum 非空章节才选到第一题；空题库时 `selectedExerciseId` 为 null、页面只显示「正在加载 Exercise…」占位但没有「题库为空」提示。测试没有覆盖空题库形态（loader 会拒绝孤儿/缺文件，但合法空 chapters 数组是可构造的）。 | 补一条「index.yaml chapters 为空」的 loader 行为决策（报错或放行）并落测试；或接受首版题库非空。 | 已修 | 人 2026-12-15 批示已修：`readChapterDefinitions` 拒绝空 chapters；`loader.test.ts`「索引的 chapters 为空时明确报错」。 |
| J-01 | 规格 | `apps/web/src/components/GoalPanel.tsx:26-37`（`<details>` 没有随题 key）；`apps/web/src/App.tsx:44-64` | 展开 A 题的 **Hint** 后切到 B 题，B 题的 Hint 已是展开的。`GLOSSARY.md:47-49`：「**Hint**: 附属于 **Exercise** 的、由 **Learner** 主动展开的说明」——新题的 Hint 未经学员展开就露出。工单/规格只要求「可折叠」，没写切题后必须收起，所以是判据 | `<details key={exercise.id}>`（或切题时收起）；或接受并写明「展开态跨题保留是有意的」 | 已修 | 人 2026-12-15 批示已修：`GoalPanel` 的 `<details>` 加 `key={exercise.id}`；`App.test.tsx`「切题后，新题的 Hint 默认收起」。 |
| J-02 | 规格 | `apps/server/src/curriculum/loader.ts:343-363`（`listMarkdownFiles` 从 `chapters/` 起，只收 `entry.isFile() && name.endsWith('.md')`）；工单 05:16 | 「磁盘上有索引未列的文件时明确报错」只覆盖 `chapters/**/*.md` 普通文件。`curriculum/zh/` 根下的 `.md`（如 `curriculum/zh/basics-01.md`）、非 `.md` 文件、符号链接都被静默忽略。规格 §3.1 的目录示例本身只有 `index.yaml` 与 `chapters/`，边界合理，但没写明 | 在 loader 注释或 `docs/spec.md` §3.1 写明「题库文件 = `chapters/**/*.md`」；或把根目录 `.md` 也纳入孤儿检查 | 已修 | 人 2026-12-15 批示已修：loader 注释与 `docs/spec.md` §3.1 写明题库文件只认 `chapters/` 下的 `.md`（递归）。 |
| J-03 | 规格 | `apps/server/src/curriculum/routes.test.ts:27-50,62-68`；`apps/server/src/app.test.ts:5-28` | 两个只读端点的「不泄露」断言跑在**内存注入**的题库上；走真实 `curriculum/zh` 的只有 `app.test.ts` 的 `/api/health` 与 404。真实题库经端点不泄露在仓库里没有可复跑用例（我的一次性探测三道真题 `leaks = []`，但按 `docs/agents/code-review-loop.md:136` 一次性命令不算证据） | 加一条 `buildApp()` 默认题库的端点用例，断言三道真题的响应键与不含 tests/labels/solution；或接受 | 已修 | 人 2026-12-15 批示已修：`routes.test.ts` 新增「默认题库 curriculum/zh 经只读端点也不泄露 tests、labels 或 solution」。 |
| J-04 | 规格 | `apps/server/src/curriculum/routes.ts:30-38`；`docs/spec.md:250` | `GET /api/exercises/:id` 除 `goal`/`startingCode`/`hints` 外还返回 `id`、`title`、`language`、`judge`。规格只写「不含 `tests`、`labels`、`solution`」，不构成违规；Comments 第 1 条已点名 | 接受（理由：规格未写「只返回」；`language`/`judge` 是 §3.4 字段、06 要用）；或收窄到规格列的三项 | 接受 | 人 2026-12-15 批示接受：规格未写「只返回」，`language`/`judge` 是 §3.4 字段、06 要用；Comments 已点名。 |
| J-05 | 规格 | 工单 05:29（人的答复 2A）与 05:11-16（验收清单）；实现 `apps/server/src/run/route.ts:64-66`、`route.test.ts:279-298` | 人答复「本张给 `/api/run` 加 `exerciseId` 存在性校验」已实现且有测试，但验收清单六条里没有对应行，下一轮只能靠 Comments 复核 | 在验收清单补一条「`/api/run` 对不存在的 `exerciseId` 返回 404 `{ "error": "exercise_not_found" }` 且不调用执行器」；或在 Comments 标明「非验收项」 | 已修 | 人 2026-12-15 批示已修：验收清单新增 `/api/run` 404 一行（`route.test.ts` 用例「exerciseId 不在题库时返回 404，且不调用执行器」）。 |
| J-06 | 规格 | 工单 05:71-79；`docs/agents/code-review-loop.md:136` | Comments 的「构建产物冒烟」是内联 `node --input-type=module -e "…"` 的一次性粘贴，不是仓库里存在的命令。我复跑结果与 Comments 一致 | 落成脚本/用例（如 `apps/server` 下一条 dist 冒烟测试），或从 Comments 删掉这一段 | 已修 | 人 2026-12-15 批示已修：删掉 Comments 里的一次性冒烟段，改由 `loader.test.ts`/`routes.test.ts` 可复跑测试作证据。 |
| J-07 | 规格 | `docs/spec.md:56-57`；工单 05:53 | 规格 §3.1 的示例文件名 `basics-01-words.md` / `basics-02-types.md` 与人的答复 A（文件名 = `<exercise-id>.md`）冲突仍未修；Comments 第 7 条已点名「留给规格维护者」 | 接受并转规格维护；或本张顺手把 §3.1 示例改成 `basics-01.md` / `basics-02.md` | 已修 | 人 2026-12-15 批示已修：`docs/spec.md` §3.1 示例文件名改成 `basics-01.md` / `basics-02.md`。 |
| J-08 | 实现者新增发现 | `docs/spec.md:250`；`docs/file-layout.md:41` | 本张确定了 `GET /api/curriculum` 与 `GET /api/exercises/:id` 的 JSON 形状、`/api/run` 对不存在的 `exerciseId` 返回 404 的行为，但 `docs/spec.md` §5.3 / §5.1 没有写。`docs/file-layout.md`：「技术参考（是什么、协议、字段、上限） \| `docs/spec.md` \| 只有这一份；改协议和数据结构先改它」 | 本张补进 `docs/spec.md` §5.3 / §5.1；或接受并转规格维护 | 已修 | 人 2026-12-15 批示已修：`docs/spec.md` §5.1 补 `/api/run` 404，§5.3 补两个只读端点的 JSON 形状。 |

## 已核对成立（下一轮不要重做）

### 标准轴

- 题库落点与格式符合 `docs/file-layout.md`「题库 → `curriculum/<language>/`，`index.yaml` 加 `chapters/`」与 `docs/spec.md` §3.3 的小节格式——逐文件核对 `curriculum/zh` 下 4 个文件。
- 顺序只认 `index.yaml` 有专测且真能红：`loader.test.ts:88-108` 把 `basics-01` 放在 `chapters/other/` 仍按索引归组（分支覆盖 loader 的索引驱动路径，不依赖目录）。
- 泄露红线成立：`routes.test.ts:91-93/109-111` 对两个 GET 端点断言响应体不含 `HIDDEN_TEST_MARKER`/`SECRET_LABEL_MARKER`/`SECRET_SOLUTION_MARKER`；`routes.ts` 的 `PublicExercise` 类型不含 tests/labels/solution 字段（`types.ts:42-46`）。断言能红——删掉 marker 过滤会把 `makeExercise` 的内部字段带进 body。
- `/api/run` 的 `exerciseId` 存在性校验（工单 Comments 人的答复选 A）成立：`route.ts:64-65` 在调用执行器前 404，`route.test.ts:279-298` 断言 404 形状且 executor 未被调用（spy 断言能红）。
- `ChapterNav` 无解锁规则、全部可点：`ChapterNav.tsx` 全部 button 无 disabled，`aria-current` 只标记选中；与 `docs/spec.md` §3.2「Chapter 没有解锁规则」一致。
- 测试只断言外部契约：`App.test.tsx` 全部经 role/aria 查询（navigation/region/alert），未断言实现细节；Loader 测试走临时目录真实磁盘 I/O。
- 删除干净：`firstExercise.ts` 与其测试已删，全仓 grep 无残留引用（只剩 `App.tsx` 本地变量名 `firstExerciseId`，语义不同，不算残留）。
- 命令（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`）：`pnpm test` exit=0（executor 100 + server 54 + web 14 = 168 通过，loader.test.ts 8 条、routes.test.ts 3 条、App.test.tsx 6 条）；`pnpm lint` exit=0；`pnpm typecheck` exit=0；`pnpm build` exit=0。均为审查者亲跑核对。

### 规格轴

**验收清单六条逐条核对（每条都能由仓库里存在的命令复跑）**

| 验收行 | 指向的用例 | 结果 |
|---|---|---|
| 1 题库 = Markdown + frontmatter + 固定小节 | `loader.test.ts:110`「正文按固定小节切开：Goal、Starting Code、Hint 解析出来，测试/标签/解答留在内部」 | 通过；三个题库文件逐个读过，frontmatter 含 `id`/`title`/`language`/`judge`，小节为 `# --goal--`/`--starting-code--`/`--tests--`/`--labels--`/`--hints--`/`--solution--` |
| 2 顺序与分组只由显式索引定义 | `loader.test.ts:88`「章节与题目顺序来自 index.yaml，不依赖目录结构」（`basics-01.md` 放 `chapters/other/` 仍按索引归到 `basics`） | 通过；真实加载输出 `basics 变量与类型 basics-01:数单词 \| basics-02:温度转换` / `ownership 所有权与借用 ownership-01:最长单词` |
| 3 左栏按 Chapter 分组列出 Exercise、能切换 | `App.test.tsx:147`「左栏按 Chapter 分组列出 Exercise」 | 通过；探测：导航按钮顺序 `["数单词","温度转换","最长单词"]`，`disabled = 0`，`aria-current = ["数单词"]`，`<nav aria-label="Chapter">` |
| 4 切题后 Goal / Starting Code / Hint 换成该题内容 | `App.test.tsx:178` | 通过；探测：点第二个 Chapter 的「最长单词」→ 标题/Goal/编辑器均为 `ownership-01`，编辑器不含 `basics-01` |
| 5 只读端点不包含 tests/labels/solution | `routes.test.ts:70`、`:96`（`HIDDEN_TEST_MARKER`/`SECRET_LABEL_MARKER`/`SECRET_SOLUTION_MARKER`） | 通过；真实题库三道题探测 `leaks = []`、keys = `id,title,language,judge,goal,startingCode,hints`；`routes.ts:30-38` 是逐字段白名单而不是展开内部文档 |
| 6 索引与磁盘双向一致、明确报错 | `loader.test.ts:129`、`:142`（另有重复引用、id 与文件名不一致、缺 Goal、未知小节） | 通过；`loader.ts:66-90` 缺文件/孤儿/重复引用、`:53-58` 重复 id 均抛 `CurriculumLoadError` |

**其它已核对**

- **Chapter 没有解锁规则** —— 导航里 0 个 disabled 按钮，第二个 Chapter 的题可直接点开并载入（探测 C2/C3）；API 响应没有 locked 之类字段；loader 也没有门禁逻辑。
- **§7 前端** —— 左栏 = `ChapterNav` + `GoalPanel`；`GoalPanel` 用 `react-markdown` 渲染 **Goal**，`<details>` 渲染 **Hint** 且默认收起（`App.test.tsx:159` 断言 `open` 为 `false`、点击后为 `true`）；三栏仍是三个可命名 region（`App.test.tsx:135`）。
- **人的答复 1A** —— 文件名是 `basics-01.md` / `basics-02.md` / `ownership-01.md`（`<exercise-id>.md`），frontmatter `id` 与文件名一致。
- **人的答复 2A** —— `route.ts:64-66` 在调用执行器前校验，404 `{ "error": "exercise_not_found" }`；`route.test.ts:279-298` 断言执行器未被调用；真实 `POST /api/run`（`exerciseId: missing-01`）探测返回 `404 {"error":"exercise_not_found"}`。
- **默认题库路径在源码与构建产物两种形态下都对** —— `loader.ts:18-20` 的 `../../../../curriculum/zh`；dist 冒烟 200 且返回 2 章 3 题。
- **题库坏了会在启动时炸，而不是带病上线** —— `buildApp({ curriculumRoot: '/tmp/definitely-no-curriculum' })` 抛 `CurriculumLoadError | 题库索引无法读取：…（ENOENT…）`。
- **题库内容与规格示例一致** —— `basics-01.md` 的 Goal / tests / labels / hints / solution 与 `docs/spec.md` §3.3 逐句一致；三道题 Goal 长度 71 / 109 / 69 字（≤200），Starting Code 都含 `fn main()` 与 `// TODO`，hints 各 2 条且非空。
- **依赖与锁文件** —— `apps/server/package.json` 加 `yaml ^2.9.1`、`apps/web/package.json` 加 `react-markdown ^10.1.0`，`pnpm-lock.yaml:199-201,233-235` 对应条目已更新。
- **Comments 里的数字与实测一致** —— server 54（loader 8、routes 3）、web 14、executor 100、合计 168；lint/typecheck/build 均 exit 0。
- **验收清单没有回填实现数字**（`code-review-loop.md:138`）—— 六条只写判据与用例名。

## 复核清单（给下一轮）

### 标准轴

- [ ] R-01：核对 `loader.ts` 的 judge ⇔ tests/labels 双向校验存在；`loader.test.ts` 有两条新用例，人为改坏 curriculum 里一个文件（如 `judge: tests` 去掉 `--labels--`）能让 loader 红——这同时就是「断言能红」的验收。
- [ ] J-02 / J-05：若随 R-01 一并修，核对空 hint 与空 chapters 各有一条测试。
- [ ] 回归：`pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build`（WSL 原生盘）；改过文件的直接引用方：`app.ts`（curriculum 注入）、`run/route.ts`（`curriculum.has`）、web 的 `App`/`GoalPanel`/`ChapterNav`——`routes.test.ts` 与 `App.test.tsx` 覆盖了全部三处。

### 规格轴

- [ ] R-01：`App.test.tsx` 有 deferred `/api/run` 的用例且在去掉判定时变红；复跑 `pnpm --filter @code-learn/web test`
- [ ] R-02：loader 对「首个标记前正文 / 非列表 hints / 空项 / >3 条 / Goal >200 字 / Starting Code 缺 `fn main()` 或 `// TODO`」要么抛错并有能变红的用例，要么在 09 验收清单里有对应行且本轮记 `转 09`；复跑 `pnpm --filter @code-learn/server test`
- [ ] 回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）：`pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build`
- [ ] 改过文件的直接引用方：`apps/server/src/app.ts`（`registerRunRoute` 的新签名只有这一处调用）、`apps/web/src/__tests__/App.test.tsx`、`apps/web/src/components/FeedbackPanel.tsx`（`App` 传参）、`README.md`
- [ ] J-01…J-07 逐条确认处置已回填

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | reviewer-standards-r1 / reviewer-spec-r1 | 3 | 12 | 不通过 |
| 2 | 2026-12-15 | reviewer-standards-r2 / reviewer-spec-r2 | 0 | 新增 2（J-09、J-10，已修） | 通过（必修清零） |
| 3 | 2026-12-15 | reviewer-standards-r3 / reviewer-spec-r3（PI_AI_ERROR，无结论） | 1（标准 R-02，已修） | 0 | 待第 4 轮复审 |
| 4 | 2026-12-15 | reviewer-standards-r4 / reviewer-spec-r4 | 1（规格 R-03，新发现，已修） | 0 | changes-requested（已修复，待第 5 轮） |
| 5 | 2026-12-15 | reviewer-standards-r5 / reviewer-spec-r5 | 0 | 新增 1（J-11，人批示接受） | 通过（必修清零） |

## 第 1 轮修复记录（实现者，2026-12-15）

**必修项**

- 标准 R-01：`apps/server/src/curriculum/loader.ts` 增加 `judge` 与 `--tests--`/`--labels--` 的双向存在性校验；`loader.test.ts` 增加对应三条用例。
- 规格 R-01：`apps/web/src/App.tsx` 用 `selectionTokenRef` 给每次切题加令牌，`handleRun` 在 `await` 之后核对令牌；`App.test.tsx` 增加「切题后，旧题在途的 Run 结果不会落到新题下面」。
- 规格 R-02：`loader.ts` 拒绝第一个小节标记之前的正文、非列表/空/超过 3 条的 `--hints--`、超过 200 字的 Goal、缺 `fn main()` 或缺 `// TODO` 的 Starting Code；`loader.test.ts` 为每条增加能变红的用例。全部在 loader 修掉，未转 09。

**判据项**：12 项 + 实现者新增 J-08 的处置已逐条回填到上面的表；人批「已修」的 9 项已在本轮修掉，其余 4 项按人批示接受。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`）**

```sh
pnpm --filter @code-learn/server test
# exit=0；Test Files 6 passed，Tests 66 passed（loader.test.ts 19 条、routes.test.ts 4 条）
pnpm --filter @code-learn/web test
# exit=0；Test Files 2 passed，Tests 16 passed（App.test.tsx 8 条）
pnpm test
# exit=0；executor 100 + server 66 + web 16 = 182 条通过
pnpm lint; echo "exit=$?"        # exit=0
pnpm typecheck; echo "exit=$?"   # exit=0
pnpm build; echo "exit=$?"       # exit=0
```

改过文件的直接引用方已核对：`app.ts`（`registerRunRoute` 的新签名只有这一处调用）、`run/route.ts`（`curriculum.exercises.has`）、`App.tsx`（`ChapterNav`/`GoalPanel`/`FeedbackPanel`）、`README.md`、`docs/spec.md`（§3.1 / §5.1 / §5.3）。第 2 轮请按上面的复核清单逐条闭环。

## 第 2 轮复审（2026-12-15）

Status: in-review
固定点: 75832eafd6ee614ed83c317df8854ffa27491e0e（交付未提交，是工作树）
审查者: 标准轴 reviewer-standards-r2（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r2（workbuddy-own/minimax-m4）
审查范围: 第 1 轮修复的回归面 + 直接引用方（`loader.ts` / `loader.test.ts` / `routes.test.ts` / `App.tsx` / `GoalPanel.tsx` / `App.test.tsx` / `docs/spec.md` §3.1 / §5.1 / §5.3 / 工单 05）
未纳入: 02a–02f / 03 / 04 / 06 / 08 / 10 的残留改动；`docs/spec.md` 里属于 02f/04 的 hunk（§6.2 第 3 步、§6.4、§3.3 末尾空行）

### 标准轴闭环

- 标准 R-01（已修）**复核成立，关闭**：`loader.ts` 的 `judge` ⇔ `--tests--`/`--labels--` 双向存在性校验在位；`loader.test.ts` 三条新用例（tests 缺 labels、compile 带 tests、compile 合法）均能红。`pnpm test` 中 `loader.test.ts (19 tests)` 全绿。
- 标准 J-01 接受、J-03 接受、J-04 接受：处置已回填，不重新裁决。
- 标准 J-02 已修、J-05 已修：证据成立（空 Hint、空 `chapters` 各有一条测试）。
- 规格 J-01…J-08 的处置已逐条确认回填；人批「已修」的证据成立。
- 回归：`pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；改过文件的直接引用方（`app.ts`、`run/route.ts`、`App`/`GoalPanel`/`ChapterNav`、`README.md`、`docs/spec.md`）均已核对。标准轴新发现 0 项。

### 规格轴闭环

- 规格 R-01（已修）**复核成立**：`App.tsx` 的 `selectionTokenRef` 在 `await` 前后核对令牌，过期结果不写 `feedback` / `error`；`App.test.tsx` 的 deferred `/api/run` 用例能红（变异验证：关掉令牌判断 → `1 failed | 15 passed`，还原后 `2 files / 16 tests`）。
- 规格 R-02（已修）**复核成立**：`splitSections` 拒绝首节前正文；`parseHints` 拒绝非列表、空项、>3 条；`parseExerciseFile` 校验 Goal ≤200（按码点）、Starting Code 含 `fn main()` 与 `// TODO`；对应 7 条用例在案（变异验证：关掉 Goal 上限 → `1 failed | 65 passed`，还原后 `6 files / 66 tests`）。全部在 loader 修掉，未转 09。
- 标准 R-01 的双向校验也已复核；规格 J-01…J-08 的处置与证据逐条成立。
- 回归：`pnpm test` exit=0（executor 10 files / 100 tests；server 6 files / 66 tests；web 2 files / 16 tests）；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；`docs/spec.md` §3.1 / §5.1 / §5.3 与工单验收清单互对一致；`README.md` 与实现一致。

### 第 2 轮新发现（均为判据）

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-09 | 规格 | `apps/web/src/App.tsx:74-91`（`finally { setRunning(false) }` 无条件执行） | R-01 的修复引入的回归面：令牌只挡住了 `feedback` / `error` 的写入，没有挡 `running`。旧题在途 Run 收尾时会把新题在途 Run 的按钮状态提前复位；学员可再点一次「运行」，并发发出第三次 Run（限流归 10，届时会放大）。规格未写运行按钮的状态语义，故列判据；但它是本轮修复直接产生的副作用，属回归面内。 | 把 `setRunning(false)` 也放进令牌判断（过期则不动 `running`），或改用按令牌计数的在途数；并给 `App.test.tsx` 补一条「旧题收尾不影响新题在途的 running」。 | 已修 | 人 2026-12-15 批示已修：`selectExercise` 切题时复位 `running`；`handleRun` 的 `finally` 只在令牌仍是当前时复位 `running`；`App.test.tsx` 新增「旧题在途的 Run 收尾不会复位新题在途 Run 的按钮状态」。 |
| J-10 | 规格 | 审查报告 `.scratch/first-release/reviews/05-curriculum-index-and-chapter-nav.md:9`（「未纳入」含 `docs/spec.md`）；`docs/spec.md:285` | ① 报告范围记录与实际交付不符：本张实际改了 `docs/spec.md` §3.1 / §5.1 / §5.3，第 1 轮却把它整份列进「未纳入」。② §5.3 新增句「**两个端点**遇到不存在的 id 都返回 HTTP 404」对 `GET /api/curriculum` 不成立——该端点没有 id 参数（只有 `GET /api/exercises/:id` 有 404 语义，`routes.test.ts` 只覆盖后者）。 | ① 第 2 轮把 `docs/spec.md` 从「未纳入」移入范围；② 把那句改成「`GET /api/exercises/:id` 遇到不存在的 id 返回 HTTP 404 …」。 | 已修 | 人 2026-12-15 批示已修：报告把 `docs/spec.md` §3.1 / §5.1 / §5.3 移入范围；`docs/spec.md` §5.3 那句改为只指 `GET /api/exercises/:id`。 |

**规格轴结论**：必修 0 项未关闭；人批「已修」的 9 条 J 项证据逐条成立，4 条接受项处置已回填；第 2 轮新增 J-09、J-10 两条判据尚未有处置。按交付判据，判据项每一条都要有处置才算 `ready-for-human`；待主代理问人并回填处置后即可转 `ready-for-human`。

## 第 3 轮复审（2026-12-15）

Status: in-review
固定点: 75832eafd6ee614ed83c317df8854ffa27491e0e（交付未提交，是工作树）
审查者: 标准轴 reviewer-standards-r3（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r3（workbuddy-own/minimax-m4）**以 PI_AI_ERROR 失败，未返回任何发现**；规格轴结论待第 4 轮新子代理补齐
审查范围: 第 2 轮 J-09 / J-10 修复的闭环 + 回归面（`App.tsx` / `App.test.tsx` / `docs/spec.md` §5.3 / 审查报告范围）
未纳入: 02a–02f / 03 / 04 / 06 / 08 / 10 的残留改动；`docs/spec.md` 里属于 02f/04 的 hunk

### 标准轴（reviewer-standards-r3）

- J-09 的代码侧复核成立：`selectExercise` 切题时复位 `running`，`handleRun` 的 `finally` 只在令牌仍是当前时复位 `running`；插桩显示旧 Run 收尾后按钮保持 disabled，去掉 `finally` 令牌判断后按钮立即变可点。
- J-10 复核成立：报告已把 `docs/spec.md` §3.1 / §5.1 / §5.3 纳入范围；`docs/spec.md` §5.3 的 404 句已只指 `GET /api/exercises/:id`。
- **第 3 轮新必修 标准 R-02**：`apps/web/src/__tests__/App.test.tsx` 的 J-09 用例缓存了 `runButton` 旧节点；`waitFor` 断言旧节点上的 `disabled` 永远保持旧值。变异验证（去掉 `finally` 的令牌判断）下该用例 3/3 次仍通过，违反 `docs/agents/code-review-loop.md`「断言必须能红」。
- **修复（实现者）**：J-09 用例改为每次现查 `screen.getByRole('button', { name: '运行' })`；在 `resolveFirst` 后 `await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)))` 再断言按钮仍 disabled；同时验证旧题结果未写入、新题在途 Run 的结果正常显示。
- **R-02 证据**：变异（WSL 副本去掉 `finally` 令牌判断）→ `pnpm --filter @code-learn/web test`：`1 failed | 16 passed`，失败用例「旧题在途的 Run 收尾不会复位新题在途 Run 的按钮状态」；同步还原后 → `2 files / 17 tests passed`。回归：`pnpm test` exit=0（executor 100 / server 66 / web 17）；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0。

### 第 3 轮新发现

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 证据 |
|---|---|---|---|---|---|---|
| R-02 | 标准 | `apps/web/src/__tests__/App.test.tsx` 的 J-09 用例 | 违反 `docs/agents/code-review-loop.md`「断言必须能红」：缓存的 `runButton` 是陈旧节点，`waitFor` 断言不会失败 | 改为现查节点并在 `resolveFirst` 后等待一个 macrotask 再断言；变异复验能红 | 已修 | 变异：`pnpm --filter @code-learn/web test` → `1 failed \| 16 passed`；还原后 → `2 files / 17 tests passed`。完整回归：`pnpm test` exit=0（executor 100 / server 66 / web 17）；lint / typecheck / build exit=0。 |

**第 4 轮复核清单**：

- [ ] R-02：J-09 用例现查节点、等待 macrotask；去掉 `finally` 令牌判断时该用例必须红，还原后全绿。
- [ ] 规格轴：由新的规格轴子代理完成 J-09 / J-10 的闭环与最终回归（第 3 轮规格轴子代理失败，无结论）。
- [ ] 回归：`pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build`；工单验收清单与报告、`docs/spec.md` 一致。

## 第 4 轮复审（2026-12-15）

Status: changes-requested
固定点: 75832eafd6ee614ed83c317df8854ffa27491e0e（交付未提交，是工作树）
审查者: 标准轴 reviewer-standards-r4（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r4（workbuddy-own/minimax-m4）
审查范围: 第 3 轮标准 R-02 与第 2/3 轮 J-09 / J-10 的闭环 + 回归面（`App.tsx` / `App.test.tsx` / `docs/spec.md` §3.1 / §5.1 / §5.3 / 报告范围 / 工单 05 / `README.md`）
未纳入: 02a–02f / 03 / 04 / 06 / 08 / 10 的残留改动；`docs/spec.md` 里属于 02f/04 的 hunk；门禁 G1–G7（09）、草稿/进度（08）、限流（10）

### 标准轴（reviewer-standards-r4）

- 标准 R-02 **已修复核成立，关闭**：`App.test.tsx` 的 J-09 用例三处均现查 `screen.getByRole('button', { name: '运行' })`，`resolveFirst` 后 `await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)))` 再断言仍 disabled。变异（去掉 `finally` 令牌判断，仅 WSL 副本）→ `pnpm --filter @code-learn/web test`：`1 failed | 16 passed`，失败用例正是该条；还原后 `2 files / 17 tests passed`。
- 回归：`pnpm test` exit=0（executor 100 / server 66 / web 17，合计 183）；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0。`docs/spec.md` §5.3 的 404 句只指 `GET /api/exercises/:id`，与 J-10 处置一致。新发现 0 项；标准轴建议 `ready-for-human`。

### 规格轴（reviewer-spec-r4）

- J-09（切题复位 `running`、`finally` 令牌判断）、规格 J-10（报告范围 + `docs/spec.md` §5.3 的 404 句）、标准 R-02（现查节点 + 等 macrotask）**闭环全部成立，关闭**。
- 工单验收清单 7 条全勾选，逐条指向的用例在本轮核对都在且通过；Comments 的第 2/3 轮修复记录与回归数字（web 17；全量 183；lint/typecheck/build exit 0）与亲跑一致；`docs/spec.md` §3.1 / §5.1 / §5.3 与实现一致；`README.md` 与实现一致。
- 回归：`pnpm test` exit=0（executor 100 / server 66 / web 17）；`pnpm --filter @code-learn/web test` → `2 files / 17 tests passed`；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；变异复验同标准轴。
- **新必修 R-03（规格轴）**：切题后的加载窗口内「运行」可点，会把旧题的 Run 打到旧题、结果落到新题下面。`selectExercise` 立刻 `setRunning(false)` 并 bump 令牌，但 `exercise` / `code` 要等 `fetchExercise` 回来才换；这段窗口里按钮 enabled（`running=false`、`exercise` 仍是旧题），`handleRun` 用旧 `exercise.id` + 旧 `code` 发 Run，而 `selectionTokenRef.current` 已等于捕获的 `selectionToken`，于是 `await` 后与 `finally` 的令牌判断都判「仍是当前」——旧题结果照写 `feedback`、显示在新题标题下面。规格依据同第 1 轮规格 R-01：`GLOSSARY.md:27-29`「**Feedback**: 一次 **Run** 产生的结构化结果」；工单 05:14「切换题目后，**Goal**、**Starting Code**、**Hint** 都换成该题的内容」；工单 Comments:42 声称「切题后重取单题…并清空旧 **Feedback**」。这是 R-01 / J-09 的令牌机制未覆盖的路径（不是 J-09 修复引入的回归——J-09 之前无在途 Run 时同样可点），但落在本张已改文件 `App.tsx` 内。
- 规格轴结论：**不通过（changes-requested）**——必修 1 项（规格 R-03，未修），判据 0 项。按 `docs/agents/code-review-loop.md`「第 3 轮之后仍有必修项 → 由人裁决：拆单、降级为判据、或换实现者」，本轮已是第 4 轮且 R-03 是新发现，**升级给人裁决**。

### 第 4 轮新发现

| ID | 轴 | 位置 | 问题（引用规格原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-03 | 规格 | `apps/web/src/App.tsx:69-73`（`selectExercise` 立即复位 `running`）+ `:75-94`（`handleRun` 用 `exercise.id`，令牌在 `await` 前捕获）+ `:103`（按钮 `disabled={running \|\| exercise === null}`） | **切题后的加载窗口内「运行」可点，会对旧题发起 Run、结果落到新题下面。** `selectExercise` 立刻 `setRunning(false)` 并 bump 令牌，但 `exercise` / `code` 要等 `fetchExercise` 回来才换；这段窗口里按钮是 enabled（`running=false`、`exercise` 仍是旧题），`handleRun` 用旧 `exercise.id` + 旧 `code` 发 Run，而此时 `selectionTokenRef.current` 已等于捕获的 `selectionToken`，于是 `finally` 的令牌判断、`await` 后的令牌判断都判「仍是当前」——旧题的结果照写 `feedback`、显示在新题标题下面。规格依据同第 1 轮规格 R-01：`GLOSSARY.md:27-29`「**Feedback**: 一次 **Run** 产生的结构化结果」；工单 05:14「切换题目后，**Goal**、**Starting Code**、**Hint** 都换成该题的内容」；工单 Comments:42 声称「切题后重取单题…并清空旧 **Feedback**」。 | 让「运行」在题未换完时不可用/不可发起：按钮 `disabled={running \|\| exercise === null \|\| exercise.id !== selectedExerciseId}`，且 `handleRun` 开头 `if (exercise === null \|\| exercise.id !== selectedExerciseId) return`（或在 `fetchExercise` 成功后才 bump 令牌，使窗口内发起的 Run 一律过期）。 | `App.test.tsx` 加一条能变红的用例：`/api/exercises/basics-02` 用 deferred；点「温度转换」→ 在加载窗口内点「运行」→ 断言没有发 `/api/run`（或断言按钮 disabled）；resolve 之后再点「运行」，断言 `exerciseId` 是 `basics-02`。去掉修法时该用例必须红。 | 已修 | 人 2026-12-15 裁决「修在本张」。`App.tsx` 按钮 disabled 加 `exercise.id !== selectedExerciseId`，`handleRun` 开头同样短路；`App.test.tsx` 新增「切题后的加载窗口内不能对旧题发起 Run」，用 deferred `/api/exercises/basics-02` 断言加载窗口内按钮 disabled、不调用 `/api/run`，resolve 后运行发送 `basics-02`。变异（WSL 副本去掉两处守卫）→ `pnpm --filter @code-learn/web test`：`1 failed | 17 passed`，失败用例正是该条；还原后 `2 files / 18 tests passed`。完整回归：`pnpm test` exit=0（executor 100 / server 66 / web 18 = 184）；lint / typecheck / build exit=0。 |

**升级给人（2026-12-15）**：第 4 轮规格轴发现新必修 R-03；按流程第 3 轮之后仍有必修项由人裁决：修在本张 / 降级为判据并转后续工单 / 拆单。**人 2026-12-15 裁决：修在本张。** 修复与变异证据见 R-03 行；待第 5 轮复审。

## 第 5 轮复审（2026-12-15）

Status: in-review
固定点: 75832eafd6ee614ed83c317df8854ffa27491e0e（交付未提交，是工作树）
审查者: 标准轴 reviewer-standards-r5（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r5（workbuddy-own/minimax-m4）
审查范围: 第 4 轮规格 R-03 的闭环 + 回归面（`App.tsx` / `App.test.tsx` / 直接引用方 / 工单 05 / 报告 / `docs/spec.md` §3 / §5.3 / §7 / `README.md`）
未纳入: 02a–02f / 03 / 04 / 06 / 08 / 10 的残留改动；`docs/spec.md` 里属于 02f/04 的 hunk；门禁 G1–G7（09）、草稿/进度（08）、限流（10）

### 标准轴（reviewer-standards-r5）

- 规格 R-03 **已修复核成立，关闭**：`App.tsx:76` 的 `handleRun` 开头短路与 `:103` 的按钮 `disabled` 守卫逐字在位；`App.test.tsx:365-396`「切题后的加载窗口内不能对旧题发起 Run」用 deferred `/api/exercises/basics-02` 在窗口内断言按钮 disabled、`/api/run` 零调用，resolve 后按钮恢复且 payload `exerciseId === 'basics-02'`。
- 变异：WSL 副本去掉两处 `exercise.id !== selectedExerciseId` 守卫 → `pnpm --filter @code-learn/web test`：`1 failed | 17 passed`，失败用例正是该条；同步还原后 `2 files / 18 tests passed`。Windows 工作区未改动。
- 回归：`pnpm test` exit=0（executor 100 / server 66 / web 18 = 184）；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；直接引用方 `main.tsx` 与 `App.test.tsx` 行为不变。标准轴新发现 0 项；建议 `ready-for-human`。

### 规格轴（reviewer-spec-r5）

- 规格 R-03 **已修复核成立，关闭**：两处守卫在位，三条断言（窗口内 disabled、零 `/api/run`、resolve 后发送 `basics-02`）都在；变异下去掉两处守卫 → `1 failed | 17 passed`，还原后基线连跑 3 次均 `2 files / 18 tests passed`。
- 补充变异：只去掉 `handleRun` 开头的短路、保留按钮 `disabled` → 18 条仍全绿，说明 `handleRun` 这半条修法没有独立断言（新判据 J-11）。
- 回归：`pnpm test` exit=0（executor 10 files / 100 tests；server 6 files / 66 tests；web 2 files / 18 tests）；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；直接引用方 `main.tsx`、`ChapterNav`、`GoalPanel`、`FeedbackPanel`、`api/curriculum.ts`、`api/run.ts` 均核对；工单验收清单 7 条、Comments 第 4 轮修复记录、报告 R-03 行、`docs/spec.md` §3.1 / §5.3、`README.md` 与实测一致；既有判据项处置均已回填。

### 第 5 轮新发现

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-11 | 规格 | `apps/web/src/App.tsx:76`；`App.test.tsx:365-396` | `handleRun` 开头的短路是 R-03 修法明写的第二处，但现有用例只对按钮 `disabled` 变红：只去掉 `handleRun` 短路时 18 条全绿。守卫本身有效（按钮 disabled 时 `fireEvent` 不触发 handler），属防御性冗余而非缺口，但按「断言必须能红」，这半条修法没有独立证据。 | 接受（理由：窗口内按钮已不可点，handler 短路为纵深防御；两处合起来覆盖 R-03）或补一条直接调用/绕过 disabled 的用例。 | 接受 | 人 2026-12-15 批示接受：窗口内按钮已不可点，handler 短路为纵深防御；两处合起来覆盖 R-03。 |

**规格轴结论**：**通过**——必修 0 项未关闭（R-03 复核成立并关闭），新增判据 1 项（J-11），人 2026-12-15 批示接受（窗口内按钮已不可点，handler 短路为纵深防御；两处合起来覆盖 R-03）。交付判据满足，建议 `ready-for-human`。
