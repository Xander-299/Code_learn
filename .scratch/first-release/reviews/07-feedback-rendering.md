# 07-feedback-rendering 审查报告（第 1 轮）

Status: ready-for-human
固定点: a06815de4d3f81e53975b39a46561656874f067f（交付未提交，是工作树；第 1 轮修订后仍为同一工作树）
审查日期: 2026-12-16
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards-r1（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r1（workbuddy-own/minimax-m4）
审查范围: 07 工单 Comments 点名的交付及其直接引用方：`apps/server/src/run/learnerDiagnostics.ts`（新增）、`apps/server/src/run/{realExecutor.ts,realExecutor.test.ts,realExecutor.integration.test.ts}`、`apps/server/src/app.ts`、`apps/web/src/components/{FeedbackPanel.tsx,FeedbackPanel.test.tsx,CodeEditor.tsx}`、`apps/web/src/{App.tsx,app.css,feedback/types.ts}`、`apps/web/src/__tests__/App.test.tsx`、`apps/web/package.json`、`pnpm-lock.yaml`、`packages/executor/src/{worker.ts,parseLibtest.ts,parseLibtest.test.ts,parseCompile.ts,buildFeedback.test.ts,hiddenTests.test.ts}`、`packages/executor/README.md`、`fixtures/executor/README.md`、`docs/spec.md`、根 `README.md`、工单自身
未纳入: 工单 06 的未提交既有交付（`apps/server/src/curriculum/{loader.ts,loader.test.ts,types.ts,routes.test.ts}`、`app.ts` 的题库接线、`realExecutor.ts` 的判定模式部分、06 工单与 `reviews/06-*.md`）；02a–05 既有交付；08–12 与题库内容；WSL 副本未跟踪旧残留 `.scratch/first-release/issues/02-sandbox-execution-contract.md`

结论: 第 1 轮**不通过** —— 必修 2 项（均为规格轴：R-01、R-02；R-02 为静态推断，需实跑确认），判据 12 项（标准轴 J-01…J-06；规格轴 J-01…J-06）

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是看起来不对但需要判断，不阻塞交付，但每一条都要有处置。流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

## 必修项

| ID | 轴 | 位置 | 问题（引用规格/规范原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| — | 标准 | — | 标准轴未发现违反仓库写明规范的必修项。 | — | — | — | — |
| R-01 | 规格 | `apps/web/src/components/FeedbackPanel.tsx:138-160`（截断 note 文案）；`docs/spec.md:347`（§7 本张新写的一句）；工单验收第 6 条 | **截断提示把「cargo/libtest 那条流被截断」说成「学员的标准输出/标准错误被截断」，在生产可达的路径上对学员说了假话。** 02e 偏离第 2 条与 `packages/executor/README.md` 都写明：`truncated` 是「worker 收下的每条 `cargo` 流」的截断标记，不是 **Feedback**.stdout 的；本张 `README` 也照抄了这句。可达路径至少两条：① 运行阶段被灌满（集成用例「生产路径下 fork 炸弹与巨量输出…」实测 `timeout` + `truncated.stdout: true`，此时 `Feedback.stdout` 是空串）→ 面板渲染出「标准输出」区块，里面只有一句「标准输出超过 256 KiB 上限，已被截断；下面不是全部内容。」，下面什么都没有；② 编译阶段输出超限而 `build-finished` 落在前缀里（02e 偏离第 9 条）→ `truncated.stdout: true`、`stdout` 空串，同样出现「下面不是全部内容」的空区块；`stderr` 一侧同理（运行阶段 stderr 是 cargo 进度行，学员 stderr 恒空）。工单验收第 6 条要求的是「输出被截断时明确告知被截断过，**而不是让学员以为程序只输出了这么多**」——现在的措辞恰好会让学员以为自己的程序打印了超过 256 KiB。`docs/spec.md` §7 本张新写的「学员的 `stdout` 可见，截断时明确提示内容不完整」把同一个错误语义写进了技术参考，与 §6.2 / 执行器 README 互相矛盾（`docs/file-layout.md`「一个事实只在一处写全」）。 | 二选一并留痕：(a) 面板只在 `stdout`/`stderr` **非空**时给出「内容不完整」提示，且文案改成描述这次 Run 的反馈（例如「这次 Run 的输出超过 256 KiB 上限，反馈内容可能不完整」），不声称是学员程序打印的；(b) 让 `truncated` 真正描述学员输出（与 R-02 一并处理），再保留现文案。无论哪种，`docs/spec.md` §7 那句要改成与实际语义一致。 | `pnpm --filter @code-learn/web test` 新增用例：「截断标志为真但对应输出为空时，不渲染空的输出区块也不谎称学员打印超限」通过（`FeedbackPanel.test.tsx (14 tests)`，`Tests 26 passed`）；`truncated.*` 任一为真时只在顶部显示一条通用提示「这次 Run 的输出超过上限，已被截断；反馈内容可能不完整。」，`stdout`/`stderr` 为空时不再渲染对应区块，也不含「标准输出超过…」；`docs/spec.md` §7 已改成与实际语义一致并注明 `eprintln!` 合并进 `stdout`、`stderr` 为空。 | 已修 | `pnpm --filter @code-learn/web test`：`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`，`Tests 26 passed`；`docs/spec.md` §7 已同步；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0。 |
| R-02 | 规格 | `packages/executor/src/worker.ts:191-209`（`stdout: run.outcome.capturedOutput`）、`packages/executor/src/parseLibtest.ts`（`failed()` 一律 `capturedOutput: ''`）；工单验收第 3、6 条 | **本张新开的路径上，学员输出超过 256 KiB 会落 `test_error`（「这是平台的问题，不是你的代码错误」），而不是「截断 + 标记」。** 依据：`docs/specs/0001-first-release.md:92`「单流输出截断 256 KiB」与 `docs/spec.md` §6.3 同一条；§5.2「`test_error` 必须与 `test_failed` 严格分开：**前者是我们的 bug**，后者是学员的问题」。本张给运行阶段加了 `--show-output`，**通过测试**捕获的学员打印也会被印进 `cargo` 的 stdout；这条流按 02e 在 256 KiB 处按字节截断，而 `parseRunOutput` 要求汇总行在最后（被截断的输出没有汇总行）→ `failed()` → `test_error`，`capturedOutput` 为空串。改动前这类打印被 libtest 吞掉、不会进流，所以这是本张引入的行为：学员在被 Hidden Test 调用的函数里打印过多（例如循环里打调试行），一次本该 `passed`/`test_failed` 的 Run 变成平台背锅的 `test_error`。工单「发现但没动的」第 3 条只点名了「绕过 libtest 捕获直接写 fd」的情形，没有点名这一条。**证据等级：静态推断（未实跑）**——推断链是 `phaseRunner` 截断 → `parseRunOutput` 找不到汇总行 → `failed()`。 | 在运行阶段把「学员输出」与「harness 骨架」分开计量：对剥离出的 `capturedOutput` 单独按 256 KiB 截断并置位，判定不因 harness 流被截断而落 `test_error`；或至少把「学员输出过大导致流被截断」与平台错误分开落状态。无论哪种都要在工单 Comments 的偏离清单里点名。 | `pnpm --filter @code-learn/executor test` 或 server 集成新增真容器用例：被 Hidden Test 调用的函数打印约 300 KiB → 断言状态仍是按判定得出的 `passed`/`test_failed`（不是 `test_error`），`Feedback.stdout` 长度 ≤ 256 KiB 且 `truncated.stdout` 为 `true`；把 `capturedOutput` 置空/把解析改回「缺汇总行即 `test_error`」时该用例必须变红。 | 已修 | `phaseRunner.ts` 的 `HeadTailText` 为运行阶段 stdout 额外保留有界 256 KiB 尾部窗口（`stdoutTailBytes`），`worker.ts` 解析后把 `capturedOutput` 按 UTF-8 字节裁到 256 KiB 并置 `truncated.stdout`；`phaseRunner.test.ts` 新增「stdout 可单独保留有界尾部：头 + 尾仍受各自的字节上限约束」通过（9 tests）。`pnpm --filter @code-learn/server test` 的真实容器用例「judge: tests：学员打印超过 256 KiB 仍按测试判定，stdout 截断并置位 truncated.stdout」通过：`status: passed`、2 条测试全过、`stdout` ≤ 256 KiB、`truncated.stdout: true`（`realExecutor.integration.test.ts (11 tests)`，`Tests 87 passed`）；`pnpm test` 全仓 exit=0（104 + 87 + 26 = 217）。 |

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `apps/web/src/components/FeedbackPanel.tsx:138-147`（同型 :150-160） | 截断文案把「编译阶段 cargo JSON 流被截断」也标成「标准输出超过 256 KiB 上限，已被截断」：`buildFeedback.ts:49` 把编译段与运行段的 `truncated.stdout` 合并成同一个标志，编译阶段被截断时 `Feedback.stdout` 为空但标志为真，面板会显示一个空的「标准输出」区块加截断说明——而学员程序此时并没有标准输出。同时「256 KiB」是硬编码魔数（`docs/spec.md` §6.3 / `packages/executor/src/budgets.ts` 的 `OUTPUT_LIMIT_BYTES`），上限一改文案就撒谎。 | 文案去掉具体数字（「部分输出被截断；下面不是全部内容」），或从共享常量导出；若要把 stdout 截断标志改为仅运行阶段置位，属执行器契约语义（02b/02e 交付），超出本张则明确转出。 | 已修 | 随 R-01 修复：截断提示改为描述这次 Run 的通用文案（去掉 256 KiB 魔数），且仅当任一截断标志为真时显示一条，不再把编译流截断说成学员标准输出；`FeedbackPanel.test.tsx` 新增空输出回归用例。人 2026-12-16 批「已修」。 |
| J-02 | 标准 | `apps/web/src/components/FeedbackPanel.tsx:53-59` | `timeout` 的标题是「运行超时」、描述只说「超过了时间上限」，但 `docs/spec.md` §5.2 表写明 `timeout` 是「撞上**编译或运行**上限」、学员看到「超过 30 秒上限」；编译阶段超时（与死循环无关）也会看到「可能是死循环或死锁」。工单验收第 5 条只要求死循环/死锁指向，故不构成必修，但与 §5.2 的呈现列存在未被点名的措辞偏差（工单 Comments 偏离清单未列）。 | 措辞补「编译或运行超过时间上限」并区分两种来源（Feedback 契约目前不含「哪一段超时」的信息，若要区分需转执行器/契约工单）；或按 0001-first-release 的文档关系先同步 `docs/spec.md` §7，并在工单偏离清单补一条。 | 已修 | `FeedbackPanel.tsx` 的 timeout 标题改为「超时」，说明改为「这次 Run 的编译或运行超过了时间上限。可能是代码里有死循环或死锁；请检查循环条件和锁的等待。」；`FeedbackPanel.test.tsx` 与 `docs/spec.md` §7 同步。人 2026-12-16 批「已修」。 |
| J-03 | 标准 | `packages/executor/src/worker.ts:214` | `runHiddenTests` 的函数注释仍写 `cargo test --offline -- --test-threads=1 <模块>`，漏了本张新增的 `--show-output`（`RUN_PHASE_COMMAND` 常量与文件头注释、README 均已更新）。纯注释漂移。 | 注释补上 `--show-output`。 | 已修 | `packages/executor/src/worker.ts` 的 `runHiddenTests` 注释已写 `cargo test --offline -- --test-threads=1 --show-output <模块>`。人 2026-12-16 批「已修」。 |
| J-04 | 标准 | `apps/server/src/run/learnerDiagnostics.ts` | 新增的纯过滤模块没有旁置的 `learnerDiagnostics.test.ts`（`docs/file-layout.md`「单元测试……被测代码旁边」）；其行为只经 `realExecutor.test.ts` 间接覆盖，ANSI 剥离正则、`rendered` 行号扫描、`learnerLineCount` 的尾换行处理等边界没有直接用例，覆盖间接依赖上游夹具恰好构造出这些形状。 | 补旁置单测，钉住 ANSI 剥离与行号扫描边界（不阻塞）。 | 接受 | 人 2026-12-16 批「接受」：`learnerDiagnostics` 经 `realExecutor.execute` 的外部契约用例已覆盖 span 范围、`rendered` 越界、状态归属与 `passed` 路径；纯函数本身不是对外契约，不在同层重复加测。 |
| J-05 | 标准 | `apps/web/src/components/FeedbackPanel.tsx:315` | `panicBody` 用 `replaceAll('__hidden_tests::', '')` 对 panic 正文全文擦除模块名；若期望值/实际值本身含该子串（学员代码比较与隐藏模块同名的字符串），值会被静默改写、学员看到失真的实际值。 | 只对已识别的 harness 外壳行做擦除（现在首行已剥、此行兜底只护中间行）；或接受并在工单 Comments 记为已知取舍。 | 已修 | `FeedbackPanel.tsx` 的 `panicBody` 删除对正文的全局 `__hidden_tests::` 擦除，只剥已识别的首行 thread 头与末尾 `RUST_BACKTRACE` 提示，避免改写期望值/实际值中的字面量。人 2026-12-16 批「已修」。 |
| J-06 | 标准 | `apps/web/src/components/FeedbackPanel.test.tsx:44` | `expect(panel.textContent).not.toContain('undefined')` 是脆弱的字符串级断言（任何状态文案含 "undefined" 都会误报），与仓库「断言外部契约」的测试取向不符。 | 删除该断言或改为键级断言（`data-tone` / `data-status` 已有，可直接删）。 | 已修 | `FeedbackPanel.test.tsx` 删除 `expect(panel.textContent).not.toContain('undefined')`，保留 `data-tone`/状态标题断言。人 2026-12-16 批「已修」。 |
| J-01 | 规格 | `apps/web/src/components/FeedbackPanel.tsx:292-316`（`panicBody`） | 06 的规格 J-02 把「panic 呈现规范化」交给本张，本张只剥了**第一行** thread 头与**末尾**的 `RUST_BACKTRACE` 提示，并对 `__hidden_tests::` 做了全局替换。正文里若出现第二处 `panicked at src/main.rs:<注入模块行号>`（例如嵌套 panic、线程内 panic），注入行号仍会显示；反过来，当 panic 位置其实在**学员自己的行**上时，整行 thread 头被无条件剥掉，学员丢掉了自己代码的 panic 位置。 | 登记为已知边界并转 09/后续；或把「学员源码行数」随 Feedback 传下来，只剥指向注入模块的位置。 | 接受 | 人 2026-12-16 批「接受」：单层 panic 的 harness 首行已剥；嵌套 panic/正文第二条 panic 定位属极窄边界，精准区分需要把学员源码行数随 Feedback 传下来（改契约，超出本张），后续若出现再单独立项。 |
| J-02 | 规格 | `FeedbackPanel.tsx:277-286`（`assertionValues`） | 期望值取 `right:`、实际值取 `left:`，依赖 Hidden Test 一律写 `assert_eq!(actual, expected)`。现有三道题（basics-01/02、ownership-01）都符合，但规格与门禁都没有钉住这条约定；内容作者写反时，面板会把期望与实际对调——正是工单要消灭的那种错位。 | 接受（现有题库符合），并建议 09 的 G2/G4 顺带钉住写法约定；或在 `docs/spec.md` §3.4 写一句。 | 接受 | 人 2026-12-16 批「接受」：现有三道题与验收夹具都采用 `assert_eq!(实际, 期望)` 写法；该约定归内容门禁，留 09 的 G2/G4 约束，不在本张扩改题库规则。 |
| J-03 | 规格 | `FeedbackPanel.tsx:279-280` | 正则只取 `left:` / `right:` 所在的那一行；多行 Debug 值（结构体、Vec 换行）只显示第一行，学员看到的是不完整的值。 | 接受（panic 正文仍完整保留在下方），或改为取到下一个 `left:`/`right:`/note 行为止。 | 接受 | 人 2026-12-16 批「接受」：结构化期望值/实际值只是摘要，多行 Debug 值的完整正文仍原样显示在 panic 文本里，不丢信息。 |
| J-04 | 规格 | `FeedbackPanel.tsx:150-160`；`worker.ts:205`（`stderr: ''`） | libtest 把 `println!` 与 `eprintln!` 合并成一路，`Feedback.stderr` 恒为空串（工单偏离第 2 条已点名）。面板却仍保留「标准错误」区块与截断提示，学员的 `eprintln!` 内容会出现在「标准输出」标题下。 | 在 `docs/spec.md` §7 写明「标准错误区块只在编译/平台路径有内容」，或把合并后的流标题改成「程序输出」；与 R-01 一并处置。 | 已修 | `docs/spec.md` §6.2、§7 与 `packages/executor/README.md` 明确 libtest 把 `println!`/`eprintln!` 合并进 `Feedback.stdout`、`Feedback.stderr` 为空串；面板仅在 `stderr` 非空时显示「标准错误」区块，并在工单偏离第 2 条点名。人 2026-12-16 批「已修」。 |
| J-05 | 规格 | 工单「发现但没动的」第 1 条；`docs/specs/0001-first-release.md:34,44`（故事 11、21） | 故事 21（`compile` 型题想看到程序的实际输出）与故事 11 只被部分满足：`judge: compile` 不进运行阶段、`fn main()` 不被 `cargo test` 执行，这两类输出仍无路径。工单点名了，但闭环要求「必须修，**或明确转出到另一张工单**」——目前没有写转出目标。 | 请主代理核对 08–12 是否有归属；没有则登记为新发现并由人决定归属。 | 接受 | 人 2026-12-16 批「接受」：核对 08–12 工单均无「运行 `fn main()`」或「compile 型运行期输出」的归属；按 §6.2 与 ADR 0008，compile 型不进入运行阶段、`cargo test` 不执行 `main`，这是首版已知边界，已写进工单「发现但没动的」与 `docs/spec.md` §6.2，将来若需要另开新票。 |
| J-06 | 规格 | `FeedbackPanel.tsx:130-136` | 空诊断提示写「如果这是一道 Hidden Test 题…」，但触发条件只看 `status === 'compile_error'` 且无 error 级诊断，`judge: compile` 的题也会看到这句带假设的文案（前端契约里没有 `judge` 字段）。 | 接受（文案无害），或去掉假设句改为通用措辞。 | 已修 | `FeedbackPanel.tsx` 的空诊断提示改为「请对照 Goal 检查函数名、参数和返回类型；若题目使用 Hidden Test，也可能是 Hidden Test 无法与当前代码一起编译」，不再假设一定是 Hidden Test 题；`FeedbackPanel.test.tsx` 仍然断言包含 Goal、Hidden Test 与函数名提示。人 2026-12-16 批「已修」。 |

## 已核对成立（下一轮不要重做）

### 标准轴（reviewer-standards-r1，亲跑 + 静态核对）

- **全量自证（审查者亲跑，WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**：`pnpm install --frozen-lockfile` / `pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 全部 exit=0；`pnpm test` 为 executor **103** + server **86** + web **25** = **214** 条，与工单 Comments 一致。
- **真容器用例全部执行未跳过**：`realExecutor.integration.test.ts (10 tests) 21141ms`；`realExecutor.test.ts (21 tests)`、`FeedbackPanel.test.tsx (13 tests)`、`App.test.tsx (12 tests)`、`parseLibtest.test.ts (18 tests)` 全绿；`docker info --format '{{.DefaultRuntime}}'` → `runc`。
- **诊断过滤语义静态核对成立**：`learnerDiagnostics.ts` 的保留条件（全部 span 落在 `learnerLineCount(input.code)` 内 + `message`/`rendered` 剥 ANSI 后每个 `src/main.rs:<line>` 都在范围内；无位置引用的构建级诊断保留）与 `docs/spec.md` §5.2 新增段逐句对得上；`realExecutor.ts:197-200` 只对 `judge: tests` 过滤；`toFeedback` 用学员原始 `input.code` 行数；注入只追加到末尾。
- **状态归属**：过滤后诊断为空时状态仍来自执行器的 `compile_error`，未改写为 `test_error`；面板空诊断提示只在没有 error 级 Diagnostic 时出现，文案不展示隐藏测试内容。
- **`--show-output` 解析链**：worker 命令常量、`parseLibtest.ts` 骨架解析、失败段从真 panic 头拆分、`capturedOutput` 按测试行顺序拼接、timeout 路径不交学员输出均有对应单测；fixture README 说明了新旧两种形状兼容。
- **前端契约两端类型一致**：`apps/web/src/feedback/types.ts` 与 `apps/server/src/run/contract.ts` 字段逐一相同（`DiagnosticLocation` 新增仅前端使用）；`STATUS_PRESENTATION` 覆盖 `RunStatus` 全集；`panicBody` 与工单偏离第 3 条一致。
- **诊断跳转链静态核对成立**：`rendered` 源码位置按钮 → `App` 存 `diagnosticTarget` → `CodeEditor` 夹取行列、dispatch 光标 + 行装饰 + scrollIntoView；切题/运行/新 Run 时清目标；`@codemirror/view` 只加这一处直接依赖，lockfile importer 条目匹配。
- **术语与文件落点**：无 GLOSSARY Avoid 词；新文件 `learnerDiagnostics.ts` 落在消费方旁边、camelCase、测试后缀规范；无新目录。
- **工单验收 8 条声称数字与实测一致**：`Tests 25 passed`、`Tests 86 passed`、`Test Files 10 passed` 等逐条核对。
- **坏味道基线**：无未使用导出/死代码/嵌套回调；`String.fromCharCode(27)` 规避控制字符字面量是有意为之。

### 规格轴（reviewer-spec-r1，亲跑 + 真容器探针 + 静态核对）

- **全量自证（审查者亲跑）**：`pnpm test` exit=0 —— executor 103、server 86（10 条真容器集成全执行）、web 25，合计 214；`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit=0。
- **验收第 1 条亲跑成立**：`FeedbackPanel.test.tsx (13 tests)` 与集成用例「judge: tests：只要有一条 Hidden Test 断言失败 → test_failed（不是 passed），带 Test Label 与 panic」均绿。
- **验收第 2 条亲跑成立**：`App.test.tsx`「点 Diagnostic 的源码位置会跳到编辑器对应行并高亮」绿；`CodeEditor` 独立 `StateField` 行装饰、App 三处清目标静态核对成立。
- **验收第 3 条亲跑 + 亲探针成立**：集成用例绿；审查者用真容器临时探针（`/tmp/probe07*.mjs`，未动仓库）实测：① 一个打印、一个不打印的两个通过测试 → `status: passed`、`stdout: "noisy: abc\n"`；② 一个失败 + 一个通过且都打印 → `status: test_failed`，`stdout` 按测试行顺序汇合两边的打印，失败那条的 `panic` 从真 panic 头起、不含学员打印。`parseLibtest.test.ts` 新形状用例全绿，02a 四份旧录制仍可解析。
- **验收第 4、5、7 条亲跑成立**：六种状态标题/`data-tone`、平台失败 vs 学员失败区分、超时死循环/死锁说明、通过态两处测试全绿；`app.css` 五种 tone 配色静态核对。
- **验收第 8 条亲跑成立**：`realExecutor.test.ts (21 tests)` 与两条真容器集成用例全绿；`learnerDiagnostics.ts` 既查 span 行范围也扫 `message` + `rendered`（去 ANSI）里的每个 `src/main.rs:<line>`；过滤对 `passed` / `compile_error` / `timeout` / `test_error` 一律生效，`judge: compile` 不过滤。
- **§6.2 运行命令与来源边界**：`worker.ts` 运行命令为 `cargo test --offline -- --test-threads=1 --show-output "$1"`，与 `docs/spec.md` §6.2 一致；`judge: compile` 仍只跑 `cargo build`；两段预算未改。
- **规格同步与落点**：`docs/spec.md` §5.2/§6.2/§6.3/§7 与实现一致（除 R-01 指出的截断句）；README 状态一致；新增依赖仅 `@codemirror/view`（6.44.3）；工单 `Status: in-review`、`## Comments` 有自证与偏离清单。

## 复核清单（给下一轮）

- [ ] R-01（规格）：确认面板在 `truncated.*` 为真而对应输出为空时不再声称「学员的标准输出/标准错误超过 256 KiB」；新增用例在旧实现下能红；`docs/spec.md` §7 那句改成与实际语义一致。
- [ ] R-02（规格）：真容器复跑「被 Hidden Test 调用的函数打印约 300 KiB」用例，确认状态不是 `test_error`、学员输出按 256 KiB 截断且 `truncated.stdout` 置位。
- [ ] 标准 J-01…J-06、规格 J-01…J-06：逐条确认处置已回填；人批「已修」的复核证据，其余只确认处置已回填。
- [ ] 回归面：`pnpm test`、`pnpm --filter @code-learn/server test`、`pnpm --filter @code-learn/executor test`、`pnpm --filter @code-learn/web test`、`pnpm lint` / `pnpm typecheck` / `pnpm build`；`docs/spec.md` 引用方（根 README、执行器 README）、`feedback/types.ts` 两端契约、`buildFeedback.ts`、`fixtures/executor/README.md`。
- [ ] 环境：复跑先 `scripts/sync-to-wsl.sh`，在 `/home/panda/code-learn` 跑，容器 runtime 只用 `runc`。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | reviewer-standards-r1（workbuddy-own/glm-5.3-flash） / reviewer-spec-r1（workbuddy-own/minimax-m4） | 2（规格 R-01、R-02） | 12（标准 J-01…J-06；规格 J-01…J-06） | 不通过 |
| 2 | 2026-12-16 | reviewer-standards-r2（workbuddy-own/glm-5.3-flash） / reviewer-spec-r2（workbuddy-own/minimax-m4） | 1（规格 R2-01，新发现） | 0 新增；12 条旧判据均已处置 | 不通过 |
| 3 | 2026-12-16 | reviewer-standards-r3（workbuddy-own/glm-5.3-flash） / reviewer-spec-r3（workbuddy-own/minimax-m4） | 5（R2-01 退回 + 新 R3-01…R3-04） | 0 新增 | 不通过；按规则升级给人 |
| 4 | 2026-12-16 | reviewer-standards-r4（workbuddy-own/glm-5.3-flash） / reviewer-spec-r4（workbuddy-own/minimax-m4） | 2（R3-01 退回 + 新 R4-01） | 0 新增 | 不通过；已修待第 5 轮复审 |
| 5 | 2026-12-16 | reviewer-standards-r5（workbuddy-own/glm-5.3-flash） / reviewer-spec-r5（workbuddy-own/minimax-m4） | 2（R3-01 退回 + 新 R5-01） | 0 新增 | 不通过；已修待第 6 轮复审 |
| 6 | 2026-12-16 | reviewer-standards-r6（workbuddy-own/glm-5.3-flash） / reviewer-spec-r6（workbuddy-own/minimax-m4） | 2（R5-01 退回 + 新 R6-01） | 1 新增（标准轴 tail 残流观察，待处置） | 不通过；已修待第 7 轮复审 |
| 7 | 2026-12-16 | reviewer-standards-r7（workbuddy-own/glm-5.3-flash） / reviewer-spec-r7（workbuddy-own/minimax-m4） | 1（新 R7-01） | 3 新增（标准 J-R7-01/J-R7-02；规格 J-R7-01） | 不通过；待处置 |
| 8 | 2026-12-16 | reviewer-standards-r8（workbuddy-own/glm-5.3-flash） / reviewer-spec-r8（workbuddy-own/minimax-m4） | 2（新 R8-01、R8-02） | 0 新增；第 7 轮三条已关闭 | 不通过；已修待第 9 轮复审 |
| 9 | 2026-12-16 | reviewer-standards-r9（workbuddy-own/glm-5.3-flash） / reviewer-spec-r9（workbuddy-own/minimax-m4） | 0 | 1 新增（规格 J-R9-01，已按人批接受并留痕） | **通过（必修清零）** |

## 第 1 轮处置与回归（实现者，2026-12-16）

人 2026-12-16 选择「按建议处置」：已修标准 J-01/J-02/J-03/J-05/J-06 与规格 J-04/J-06；接受标准 J-04 与规格 J-01/J-02/J-03/J-05。只修了必修 R-01/R-02 与上述人批「已修」的判据项，其余判据项只回填处置；没有顺手改别的范围。

**必修**

- **R-01（已修）**：`FeedbackPanel.tsx` 不再在 `stdout`/`stderr` 为空时渲染对应输出区块；任一 `truncated` 标志为真时在顶部显示一条通用提示「这次 Run 的输出超过上限，已被截断；反馈内容可能不完整。」，不再把编译/运行流截断谎称为学员打印超限，也不硬编码 256 KiB。新增 `FeedbackPanel.test.tsx`「截断标志为真但对应输出为空时，不渲染空的输出区块也不谎称学员打印超限」；`docs/spec.md` §7 同步为实际语义。证据见上表。
- **R-02（已修）**：`phaseRunner.ts` 新增 `stdoutTailBytes` 与 `HeadTailText`：运行阶段 stdout 在 256 KiB 头部之外保留有界 256 KiB 尾部窗口，只供解析（总内存上界 512 KiB）；`worker.ts` 给运行阶段传 `stdoutTailBytes: OUTPUT_LIMIT_BYTES`，解析后把 `capturedOutput` 按 UTF-8 字节裁到 256 KiB 并置 `truncated.stdout`。判定来自流尾的汇总行与失败名单，不因学员大段打印落 `test_error`。`phaseRunner.test.ts` 新增头部+尾部边界用例；`realExecutor.integration.test.ts` 新增真容器用例「judge: tests：学员打印超过 256 KiB 仍按测试判定，stdout 截断并置位 truncated.stdout」通过（`status: passed`、两条测试通过、`stdout` UTF-8 字节 ≤ 262144、`truncated.stdout: true`）。`docs/spec.md` §6.2 与执行器 README 已点名这一有界尾部窗口的机制。

**判据项**：按人批示逐条回填在上表「状态 / 处置理由」列（已修项带修改位置与证据；接受项带理由）。规格 J-05 已核对 08–12 工单无运行 `fn main()` / `compile` 型运行期输出的归属，作为首版已知边界登记。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 104 + server 87 + web 26 = 217 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (9 tests)`、`driver.test.ts (24 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (11 tests，全部真容器执行未跳过)`；`packages/executor: Tests 104 passed`、`apps/server: Tests 87 passed`、`apps/web: Tests 26 passed`。

## 第 2 轮复审（2026-12-16）

固定点: `a06815de4d3f81e53975b39a46561656874f067f`（交付未提交，工作树）
审查者: 标准轴 reviewer-standards-r2（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r2（workbuddy-own/minimax-m4）
审查范围: 第 1 轮报告全部发现项（R-01/R-02 与两轴 J 项）的逐条闭环 + 回归面（改过文件的直接引用方）；未纳入项同第 1 轮。

### 标准轴（reviewer-standards-r2）

- **结论：通过，必修新增 0、判据新增 0。**
- R-01 已修成立：面板仅在非空时渲染输出区块，任一截断标志只显示一条通用提示；新增空输出用例通过，旧实现会红。
- R-02 已修成立（本轮亲跑真容器）：学员打印超过 256 KiB 仍按测试判定，`stdout` ≤ 256 KiB、`truncated.stdout: true`。
- 标准 J-01…J-06 与规格 J-01…J-06 全部有处置且回填：已修 8 项证据复核成立，4 项接受只确认处置。标准 J-04 无 `learnerDiagnostics.test.ts` 与接受处置一致；标准 J-06 已无 `not.toContain('undefined')` 断言；规格 J-04/J-06 证据成立。
- 回归（亲跑）：`pnpm test` exit=0（executor 104 + server 87 + web 26 = 217）；`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit=0；`realExecutor.integration.test.ts (11 tests) 24122ms` 真容器全执行；直接引用方（`App.tsx`、`CodeEditor.tsx`、`worker.ts`、`phaseRunner.ts`、`parseLibtest.ts`、`realExecutor.ts`、`learnerDiagnostics.ts`、文档与 lockfile）核对无脱节。

### 规格轴（reviewer-spec-r2）

- **结论：不通过 —— 新必修 1 项（R2-01，R-02 修复未覆盖的同源缺口）。**
- R-01 已修且证据成立：亲跑 `pnpm --filter @code-learn/web test` → `FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`，`Tests 26 passed`；并在 `/tmp` 副本做突变（改回旧截断区块+旧文案）套件变红（2 failed | 24 passed）。
- R-02 验收用例成立：真容器用例「学员打印超过 256 KiB 仍按测试判定…」绿（`realExecutor.integration.test.ts (11 tests)`，全真容器）；在 `/tmp` 副本删掉 `stdoutTailBytes` 该用例红（`expected 'test_error' to be 'passed'`）；单条失败打印 300 KiB 的真容器独立探针 → `status: test_failed`、`stdoutBytes: 262144`、`truncated.stdout: true`、panic 完整。
- **R2-01（新必修，规格）**：见下表。
- 两轴 12 条旧判据处置回填核对：全部有状态（已修 8、接受 4），已修项证据成立；接受项只确认处置未重审。
- 回归（亲跑）：`pnpm test` exit=0（217 条：104/87/26）；`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit=0；真容器集成 11 条与 driver 24 条全绿未跳过；引用方与契约核对无变化。

| ID | 轴 | 位置 | 问题（引用规格/规范原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R2-01 | 规格 | `packages/executor/src/phaseRunner.ts:266-316`（`HeadTailText` 只保留头 256 KiB + 尾 256 KiB，中间丢弃）；`packages/executor/src/parseLibtest.ts:81-113`（`failures:` 要求每条失败测试 panic 段完整落在保留区内）；`docs/spec.md:315` | **失败段的 panic 正文落在被丢弃的中间区 → `test_error`。** 当学员输出把 `failures:` 区里靠前那条失败测试的 `---- <名> stdout ----` 段挤出头窗口、且尾窗口又装不下它时，`readPanicSections` 找不到 panic 头 → `failed('有失败名单，却没有可解析的 failures: 段')` → `test_error`。按 `docs/spec.md` §5.2「`test_error` 必须与 `test_failed` 严格分开：前者是我们的 bug」，这是把学员的大段打印再次判成平台背锅，正是 R-02 要消灭的行为；`docs/spec.md:315` 写「判定仍来自完整测试行，不因学员打印超过可见上限落 `test_error`」与实现不符。 | 把「学员输出」与「libtest 骨架」分开计量：解析不依赖被截断的学员段体；对运行阶段把骨架行（测试行、`successes:`/`failures:` 标题与名单、panic 头、汇总行）单独保真，学员段体按上限截断；或至少在「失败名单与逐条测试行一致但某条 panic 段缺失且 `truncated.stdout` 为真」时落 `test_failed` 而非 `test_error`，并去掉 `docs/spec.md:315` 的绝对表述。无论哪种都要在工单 Comments 的偏离清单点名。 | 真容器用例「2 条失败 Hidden Test 各打印约 300 KiB → `test_failed`（不是 `test_error`），两条都带 panic，`stdout` ≤ 256 KiB 且 `truncated.stdout: true`」，并要求把 `stdoutTailBytes` 去掉时变红。 | 已修 | `pnpm --filter @code-learn/server test src/run/realExecutor.integration.test.ts`：「judge: tests：两条失败 Hidden Test 各打印 300 KiB 仍是 test_failed，两条 panic 都在」通过（真容器 `status: test_failed`、两条 panic 与 Test Label、`stdout` ≤ 256 KiB、`truncated.stdout: true`；`Tests 90 passed`，14 条真容器全执行）；`pnpm --filter @code-learn/executor test src/libtestOutput.test.ts` 的 5 条收集器边界用例通过（`Tests 108 passed`）。能红：在 WSL 原生盘临时副本去掉 `worker.ts` 的 `libtestOutputLimitBytes` 后该真容器用例变红 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`；已还原并重建，重跑全绿）。 |

**规格轴 R2-01 取证（审查者原文）**：

```
真容器、runc、真实 cargo test --show-output，走 packages/executor/dist 的 runProcess + parseRunOutput：
2 条通过，各打印 300 KiB → passed
3 条通过，各打印 300 KiB → passed
1 条失败，打印 600 KiB → test_failed
2 条失败，第 2 条静默、第 1 条打印 600 KiB → test_failed
2 条失败，各打印 150 KiB（未溢出）→ test_failed
2 条失败，各打印 300 KiB → test_error（有失败名单，却没有可解析的 failures: 段）
1 条通过 + 1 条失败，各打印 300 KiB → test_error（同上）
同一组用例把 stdoutTailBytes 置 0（修复前）→ 全部 test_error（最后一行不是 "test result:" 汇总行）
```

### 第 2 轮处置与 R2-01 修复（实现者，2026-12-16）

- **R2-01（已修）**：不再用头尾窗口猜中间内容。新增 `packages/executor/src/libtestOutput.ts` 的 `LibtestOutputText`，在 `phaseRunner` 的运行阶段 stdout 上逐行收集：测试行、`---- <名字> stdout ----` 标题、`successes:` / `failures:` 关闭行与名单、`test result:` 汇总行等 libtest 骨架始终保留；学员段体（段标题后、真 panic 头前）跨条测试共享 `limitBytes` 预算，失败测试的 panic 正文另有 `limitBytes` 预算；超出只丢学员段体并置 `truncated.stdout`，继续读流，后续测试的 panic 与汇总行不再丢失。`phaseRunner` 的选项改为 `libtestOutputLimitBytes`，`worker.ts` 运行阶段传 `OUTPUT_LIMIT_BYTES`；解析后仍按 UTF-8 字节把 `Feedback.stdout` 裁到 256 KiB。
- **测试**：新增 `packages/executor/src/libtestOutput.test.ts` 两条单测（两条失败各 300 KiB → `test_failed`、两条 panic 都在、capturedOutput ≤ 预算；通过测试大段输出后排失败测试 → `test_failed` 且 panic 保留）；`realExecutor.integration.test.ts` 新增真容器用例「judge: tests：两条失败 Hidden Test 各打印 300 KiB 仍是 test_failed，两条 panic 都在」通过（`status: test_failed`、2 条失败均带 `panic` 与题库 Test Label、`stdout` ≤ 256 KiB、`truncated.stdout: true`）。`docs/spec.md` §6.2 与执行器 README 改成骨架保真的实际语义。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 105 + server 88 + web 26 = 219 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (2 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (12 tests，全部真容器执行未跳过)`；`packages/executor: Tests 105 passed`、`apps/server: Tests 88 passed`、`apps/web: Tests 26 passed`。

## 第 3 轮复审（2026-12-16）

固定点: `a06815de4d3f81e53975b39a46561656874f067f`（交付未提交，工作树）
审查者: 标准轴 reviewer-standards-r3（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r3（workbuddy-own/minimax-m4）
审查范围: 第 2 轮新必修 R2-01 与骨架保真方案的回归面，抽查此前关闭项不回退。未纳入项同前。

### 标准轴（reviewer-standards-r3）

- **结论：通过，必修新增 0、判据新增 0。**
- R2-01 证据复核：`LibtestOutputText` 按行保留骨架、段体与 panic 各独立预算；`phaseRunner` 的 `libtestOutputLimitBytes` 与 `worker` 的接入成立；旧 `stdoutTailBytes`/`HeadTailText` 已撤销无残留；新增两条单测与真容器用例「两条失败 Hidden Test 各打印 300 KiB 仍是 test_failed，两条 panic 都在」亲跑通过；`docs/spec.md` 与执行器 README 已同步新方案。
- 回归（亲跑）：`pnpm install --frozen-lockfile` / `pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 全部 exit=0；executor 105 + server 88 + web 26 = 219 条；`realExecutor.integration.test.ts (12 tests) 25075ms` 真容器全执行未跳过。第 1/2 轮已修项抽查在位，无判据回退。

### 规格轴（reviewer-spec-r3）

**结论：不通过 —— 打开的必修 5 项（R2-01 退回 + 新 R3-01/R3-02/R3-03/R3-04），新增判据 0。按 `docs/agents/code-review-loop.md`「终止与升级」：第 3 轮之后仍有必修项，须由人裁决（拆单 / 降级为判据 / 换实现者）。**

**R2-01（规格）：未关闭，退回「未修」。** 验收用例「两条失败各打印 300 KiB 普通文本」亲跑通过（`status: test_failed`、两条 panic、`stdout` 262144 字节、`truncated.stdout: true`）；3 条通过各 300 KiB → passed；通过+失败各 300 KiB → test_failed；600 KiB 打印后失败 → test_failed。但同源缺口仍在：段体内形似骨架的行、panic 正文溢出、无换行输出仍会击穿收集器（见 R3-01…R3-04）。`docs/spec.md` §6.2 与 README 的「骨架全保留」表述在修复前与实现不符。

| ID | 轴 | 位置 | 问题（规格/规范原文与亲跑证据） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R2-01 | 规格 | `packages/executor/src/libtestOutput.ts`；`docs/spec.md:315`；`packages/executor/README.md:69` | 同源缺口仍在（R3-01/R3-02/R3-03），R2-01 未真正关闭；文档「骨架全保留……无论多少条测试打印大段内容，都不会截掉后方测试的 panic 或汇总行」与实现不符。 | 修 R3-01…R3-03 并同步文档；提供可复跑能红证据（R3-04）。 | 见 R3-01…R3-04。 | 未修（退回） | 见下。 |
| R3-01 | 规格 | `packages/executor/src/libtestOutput.ts:105-113`、`:140-163` | **学员段体里形似骨架的行被当成骨架，耗尽骨架预算 → `test_error`。** 位置：`successes:` / `failures:` 与「四格缩进 + 已知测试名」在段体内也被 `appendStructural`；预算耗尽后骨架行被直接丢。亲跑（真容器、runc、`packages/executor/dist` 的 `runInSandbox`）：1 条失败测试打印 300 KiB 的 `failures:` 行 → `status: test_error`、`tests: []`、`stdout` 0 字节、`truncated.stdout: true`；同一形状断言通过（打印 300 KiB `failures:`）→ 同样 `test_error`；对照组 300 KiB `x` 行 → `test_failed`、panic 完整；阈值探针：20000 行（200 KB）仍 `test_failed`，30000 行（300 KB）变 `test_error`，与骨架预算 256 KiB 被学员文本吃光吻合；同一原始流直接喂 `parseRunOutput` → `test_failed`，经 `LibtestOutputText` → `test_error`。违反 `docs/spec.md` §5.2「`test_error` 必须与 `test_failed` 严格分开：前者是我们的 bug」与 `docs/specs/0001-first-release.md:92`「单流输出截断 256 KiB」。 | 骨架识别必须与「当前在段体里」的状态无关且锚定尾部结构（汇总行 + 紧贴其上的名单 + 名单外的段标题），学员段体内的同形行一律按段体计量；骨架预算不得被学员文本消耗。 | 真容器/单测：段体打印 300 KiB `failures:`/`successes:` 行或形似段标题，仍是 `passed`/`test_failed`（不是 `test_error`）；骨架保持完整。 | 未修 | |
| R3-02 | 规格 | `packages/executor/src/libtestOutput.ts:88-91`、`:115-123` | **panic 预算溢出后关闭用的 `failures:` 名单被丢 → `test_error`，且 panic 正文被静默截断。** `inPanic` 置真后直到段标题或汇总行才复位；panic 预算耗尽后收尾的 `failures:` 标题与失败名单仍走 `appendPanic`，被整体丢弃；解析器找不到名单即 `test_error`。亲跑：2 条失败测试、panic 正文各约 672 KB（`assert_eq!` 比较大 `Vec<String>`）→ 真容器 `status: test_error`、`tests: []`；等价合成流经收集器 → `test_error`（`errorReason`「有失败的测试，却没有 failures: 段标题与失败名单」，`truncated: true`，保留 262432 字节）；同一原始流直接解析 → `test_failed`、两条 panic 各 672138 字节。违反 `docs/specs/0001-first-release.md:78`「失败时附带 panic 文本（含期望值与实际值）」。 | `failures:` / `successes:` 关闭行、名单、汇总行的骨架判定必须优先于 `inPanic`；panic 正文超限时保留 panic 头与断言行并明确标记截断，不能丢后续骨架。 | 真容器：2 条失败的大 panic 仍 `test_failed`、名单完整；panic 超限时可截断但必须有标记且不丢判定。 | 未修 | |
| R3-03 | 规格 | `packages/executor/src/libtestOutput.ts:43-53` | **无换行输出绕过 256 KiB 上限，`pending` 无界增长。** `pending += decoder.write(chunk)` 只在遇到 `\n` 时逐行处理；`appendBounded` 只约束 `chunks`，不约束 `pending`。亲跑：`runProcess` 带 `libtestOutputLimitBytes: 262144` 跑 `yes x | tr -d "\n"` 2 秒 → 保留 262144 字节、`truncated.stdout: true`，但进程 RSS 从 51.5 MiB 涨到 280.4 MiB（+229 MiB）；真容器里 8 MiB 无换行打印能正常 `passed`（`stdout` 262144、`truncated` 置位），20 MiB / 64 MiB 撞运行预算 `timeout`。违反 `docs/specs/0001-first-release.md:92` 与 `docs/spec.md` §6.3「单流输出截断 256 KiB」；上一版 `BoundedText` 有界，这是本轮引入的回归。 | 对未结束的行也施加字节上限（超限即置截断并丢弃/仅保留有界尾部），保证收集器总内存有界。 | 单测/真容器：无换行长输出在 256 KiB 上限处截断，进程内存有界，不超时。 | 未修 | |
| R3-04 | 流程 | 报告 R2-01 行与第 2 轮处置节；工单 Comments 第 2 轮修订 | **R2-01 的证据未按「一条一证据 / 可复跑」回填，且缺「能红」的记录。** R2-01 行状态写「已修」，证据列只写「见下节」；第 2 轮处置节与工单 Comments 只有绿灯输出，没有验收要求的「去掉 `stdoutTailBytes` 时变红」；`stdoutTailBytes`/`HeadTailText` 已撤销（grep 只在报告/工单历史文本命中），验收方式需改成等价突变。审查者亲自核过可红性（一次性 `/tmp` 探针，非仓库命令）：两条失败各 300 KiB 原始流按 256 KiB 头部截断再解析 → `test_error`（最后一行不是 `test result:` 汇总行）；结论是能红，但报告与工单缺可复跑的红灯记录。另注 `libtestOutput.test.ts` 只用了 `x`/`y`，覆盖不到 R3-01/R3-02；`phaseRunner.test.ts` 由 9 降为 8。 | 修复后按一条一证据填 R2-01/R3-01…R3-03 状态与可复跑命令+关键输出，并补能红记录（仓库命令或明确突变结果）。 | 下一轮逐条核证据与红灯记录。 | 未修 | |

**规格轴此前关闭项检查**：R-01 无回退（web 26 passed）；R-02 单条普通大段仍成立；12 条旧判据处置仍在。回归命令（亲跑，WSL 原生盘，runc）：`pnpm test` exit=0（executor 105、server 88、web 26，合计 219；真容器 12 条全执行未跳过）、`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit=0。

**按规则升级**：第 3 轮之后仍有必修 5 项，`Status: changes-requested`；等待人裁决（拆单 / 降级为判据 / 换实现者 / 继续在本张修复）。

### 第 3 轮升级裁决与处置（实现者，2026-12-16）

人 2026-12-16 在「第 3 轮升级裁决」中选择 **继续在本张修完再复审**。本轮逐项修复并回填一条一证据：

| ID | 状态 | 修复位置与证据 |
|---|---|---|
| R2-01 | 已修 | R2-01 的同源根因由下三项修复一并关闭；`realExecutor.integration.test.ts` 的「两条失败 Hidden Test 各打印 300 KiB 仍是 test_failed，两条 panic 都在」「学员打印超过 256 KiB 仍按测试判定…」均通过（`14 tests` 真容器全执行）。能红：临时去掉 `libtestOutputLimitBytes` 后「两条失败各 300 KiB」变红 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`；还原重建后全绿）。 |
| R3-01 | 已修 | `LibtestOutputText` 现在只在已确认进入段体时按 `region` 识别关闭候选：候选必须「关闭标题 + 空行 + 与测试行完全对应的名单 + 终止行（成功区 `failures:` 或汇总行；失败区汇总行）」全部成立才转骨架；不成立便把候选行全退回段体预算，只有真边界才写骨架。段体里的 `failures:` / `successes:` / 名单样行/未知段标题不再消耗骨架预算。新增 `libtestOutput.test.ts`「段体里打印形似骨架的 failures:/successes: 行仍按段体计量，不消耗骨架也不误判」通过；真容器用例「段体打印 300 KiB 形似骨架的 failures: 行仍按判定，不落 test_error」通过（`test_failed`、一过一败、`stdout` ≤ 256 KiB、`truncated.stdout: true`）。能红：临时把段体内 `successes:`/`failures:` 直接走 `appendStructural` 后该真容器用例变红 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`；已还原重建）。 |
| R3-02 | 已修 | 关闭候选检查放在 `inPanic` 之前，panic 预算耗尽后 `failures:` 标题、名单与汇总仍可作为骨架；panic 预算改为按失败测试条数分摊 256 KiB（每条至少 256 字节），超限时保留已到部分并追加 `[panic 文本超过上限，已截断]`。新增 `libtestOutput.test.ts`「两条失败测试的大 panic 各自保留头、断言行与截断标记，关闭名单与判定仍在」通过；真容器用例「两条失败测试的大 panic 仍 test_failed，panic 截断有标记且名单完整」通过（`test_failed`、两条 `panic` 含 `assertion failed` 与 `已截断`）。能红：临时把关闭候选判断改成 `&& !this.inPanic` 后该真容器用例变红 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`；已还原重建）。 |
| R3-03 | 已修 | `LibtestOutputText.push` 在没有换行且 `pending` 超过 `limitBytes` 时按 UTF-8 字节切块并逐块处理，缓冲与保留内容均受 256 KiB 约束；`libtestOutput.test.ts`「没有换行的超长流也按字节切块，缓冲与保留内容有界」通过。另用 WSL 原生盘构建产物跑 256 MiB 无换行输入探针：`{"inputMiB":256,"rssDeltaMiB":33,"keptBytes":262144,"truncated":true}`（不随输入线性增长）。 |
| R3-04 | 已修 | R2-01 行与本表已改成「命令 + 关键输出」直接证据，不再只写见下节；三条等价突变均在 WSL 副本实际跑红并恢复（记录见上表与三条 `mutant_exit=1`）。旧 `stdoutTailBytes`/`HeadTailText` 已无代码引用（仅在历史文本/工单 Comments 快照中）；`libtestOutput.test.ts` 现 5 条覆盖普通大段、通过/失败后排、形似骨架、大 panic、无换行边界。 |

`docs/spec.md` §6.2 与 `packages/executor/README.md` 已改成最终骨架保真语义：段体形似骨架行按段体计量、panic 超限有截断标记、未结束行按字节切块、学员 stdout 最终裁到 256 KiB。

**第 3 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 108 + server 90 + web 26 = 224 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (5 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (14 tests，全部真容器执行未跳过)`；`packages/executor: Tests 108 passed`、`apps/server: Tests 90 passed`、`apps/web: Tests 26 passed`。

## 第 4 轮复审（2026-12-16）

固定点: `a06815de4d3f81e53975b39a46561656874f067f`（交付未提交，工作树）
审查者: 标准轴 reviewer-standards-r4（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r4（workbuddy-own/minimax-m4）
审查范围: 第 3 轮打开项 R2-01、R3-01…R3-04 的逐条闭环与本轮改动回归面。未纳入项同前。

### 标准轴（reviewer-standards-r4）

- **结论：通过，必修新增 0、判据新增 0。**
- R2-01/R3-01/R3-02/R3-03/R3-04 逐条闭环成立；`LibtestOutputText` 状态机、7 条（当时的 5 条）边界单测、14 条真容器集成、文档同步与三条能红记录复核成立；旧已关闭项抽查无回退。
- 回归（亲跑）：`pnpm install --frozen-lockfile` / `pnpm test` / `pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 全部 exit=0；executor 108 + server 90 + web 26 = 224；`realExecutor.integration.test.ts (14 tests) 23783ms` 真容器全执行未跳过。

### 规格轴（reviewer-spec-r4）

**结论：不通过 —— 打开的必修 2 项（R3-01 退回 + 新 R4-01），新增判据 0。**

- **R2-01** 验收用例仍成立（真容器两条失败各 300 KiB → test_failed、两条 panic 都在、stdout ≤256 KiB、truncated）；去掉 `libtestOutputLimitBytes` 能红。**R3-02 已修成立**（大 panic 真容器 + 单测 + 突变 `&& !this.inPanic` 能红）。**R3-03 已修成立**（单元 + 256MiB/1GiB 无换行 RSS 不线性增长、保留恒 262144B）。**R3-04 已修成立**（报告/工单一条一证据、三条能红记录可复现、libtestOutput.test.ts 5 条）。
- **R3-01（未关闭，退回）**：普通形似行已按段体计量，但段体里打印「已知测试名的段标题」或「完整合法的假关闭块」仍会击穿状态机。亲跑真容器：学员函数打印 `---- __hidden_tests::fail_small stdout ----` + 300 KiB → `test_error`、`tests: []`、`stdout` 0；打印 `successes:` + 空行 + 全部通过名单 + 空行 + `failures:` + 300 KiB → `test_error`。合成流对照：原始流直接解析 test_failed，经收集器 test_error（最后一行不是 test result 汇总行）。Hidden Test 名随 `Feedback.tests[].name` 回给学员，第二次 Run 可构造。违反 §5.2 与 0001:92。
- **R4-01（新必修）**：`LibtestOutputText` 段体里循环打印「已知测试名段标题 + 同名 panic 头 + 正文」时，每次重新进入段体并重置 `panicBudget = limit / 失败条数`，正文全部保留。亲跑 `/tmp/probe07r4/mem5.mjs`（256 KiB 上限）：输入 63/125/313 MiB → 保留 63/125/313 MiB、`truncated: false`、RSS +237/+393/+750 MiB；真容器 313 MiB → `test_error`。违反 0001:92 与 `docs/spec.md:315`「收集器缓冲有界」。修法：单测 + 真容器验证重复伪造标题/panic 头时保留量与内存有界、`truncated` 置位、判定仍按测试行；去掉重置后该用例能红。

**规格轴第 1/2 轮关闭项抽查无回退**；回归（亲跑）：`pnpm test` 108/90/26 = 224，`pnpm lint` / `typecheck` / `build` / `git diff --check` 均 exit=0，14 条真容器全执行未跳过。

### 第 4 轮处置与 R3-01/R4-01 修复（实现者，2026-12-16）

人 2026-12-16 继续授权在本张修完后复审。本轮只修 R3-01 退回与 R4-01：

| ID | 状态 | 修复与证据 |
|---|---|---|
| R3-01 | 已修 | `LibtestOutputText` 新增 `seenSections`：段体里再次出现已见测试名的段标题直接丢弃并置截断，不输出给解析器、不重置预算；失败区在尚未进入 panic 时出现任何段标题也按伪造丢弃；成功区出现失败名/失败区出现成功名同样丢弃。段体外的未知行不再走 `appendStructural`，而是丢弃并置截断；段体外 `successes:`/`failures:`/名单只允许合法位置各一次，防止伪造关闭块后的 300 KiB 文本吃光骨架预算。新增单测「段体里伪造当前测试名的段标题与重复 panic 头不会重置预算…」「段体里伪造完整 successes 关闭块后的 300 KiB 文本不会吃掉骨架预算」；真容器用例「段体重复伪造已知测试名段标题与同名 panic 头时预算不重置、输出有界且仍 test_failed」「段体伪造完整 successes 关闭块后的 300 KiB 文本不消耗骨架预算」通过（`test_failed`、测试/panic 在、`stdout ≤ 256 KiB`、`truncated.stdout: true`）。能红：把已见标题守卫改回 `false ||` → 重复伪造用例 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`）；把段体外未知行改回 `appendStructural` → 伪造关闭块用例 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`）；均还原重建。 |
| R4-01 | 已修 | 段体内 `seenSections` 守卫阻止同测试名伪造标题重入 `enterBody`，`inPanic` 后重复同名 panic 头只按 panic 正文计量，不再重置 `panicBudget`；panic 预算按失败条数分摊仍在，进程内只允许每个失败测试进入一次。新增单测「段体里伪造当前测试名的段标题与重复 panic 头不会重置预算，仍按判定且有界」（100 轮 ×4 KiB，保留 <96 KiB、`test_failed`、panic 含「已截断」）；真容器用例「段体重复伪造已知测试名段标题与同名 panic 头时预算不重置、输出有界且仍 test_failed」通过（`test_failed`、`stdout ≤ 256 KiB`、`truncated.stdout: true`）。能红见上条 `mutant_exit=1`。 |

**第 4 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 110 + server 92 + web 26 = 228 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (7 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (16 tests，全部真容器执行未跳过)`；`packages/executor: Tests 110 passed`、`apps/server: Tests 92 passed`、`apps/web: Tests 26 passed`。

## 第 5 轮复审（2026-12-16）

固定点: `a06815de4d3f81e53975b39a46561656874f067f`（交付未提交，工作树）
审查者: 标准轴 reviewer-standards-r5（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r5（workbuddy-own/minimax-m4）
审查范围: 第 4 轮打开项 R3-01、R4-01 的逐条闭环与本轮改动回归面。未纳入项同前。

### 标准轴（reviewer-standards-r5）

- **结论：通过，必修新增 0、判据新增 0。**
- R3-01 与 R4-01 闭环成立：`seenSections`/状态守卫、段体外未知行丢弃、panic 预算不重置均已落在实现；4000 轮伪造循环亲测保留 65,831 字节、RSS +10.4 MiB、`truncated: true`、`test_failed`、panic 含截断标记；两条突变（去掉 seen 守卫、段体外未知行改回 appendStructural）均能红。新增单测与 16 条真容器集成亲跑全绿；旧关闭项无回退。
- 回归（亲跑）：executor 110、server 92、web 26 = 228 条；`pnpm lint` / `typecheck` / `build` / `git diff --check` 均 exit=0；`realExecutor.integration.test.ts (16 tests) 28655ms` 真容器全执行未跳过。

### 规格轴（reviewer-spec-r5）

**结论：不通过 —— 打开的必修 2 项（R3-01 退回 + 新 R5-01），新增判据 0。**

- **R4-01 已修成立，关闭**：同测试名标题重入被 `seenSections` 阻止；100000 轮同名标题+同名 panic 头+4 KiB 探针（399.6 MiB 输入）→ `keptBytes: 262439`、`truncated: true`、`rssDeltaMiB: 11.4`、`test_failed`、panic 含标记；突变回 `false ||` 则 `keptBytes: 415662145`、`test_error`、`mutant_exit=1`。
- **R3-01（未关闭，退回）**：伪造完整 `successes:` 关闭块已验证；但**伪造完整 `failures:` 关闭块（`failures:` + 空行 + 全部失败名单 + `test result:` 汇总）仍被确认成真边界**，随后真实汇总造成双汇总，`parseRunOutput` 报「一次运行不该有两份结果」→ `test_error`。合成流：`keptBytes 616, truncated false, status test_error, tests 0`。真容器（runc、真实 `cargo test --show-output`，学员函数 `emit()` 打印伪造失败关闭块 + 300 KiB）：`status: test_error`、`tests: []`、`truncated.stdout: true`、`stdoutBytes: 0`。全部通过场景同样：打印完整 `successes:` 名单 + `test result: ok...` → 真容器 `test_error`。违反 §5.2 与 0001:76（`test_error`/`test_failed` 严格分开）。
- **R5-01（新必修，规格）**：失败测试很多时收集器保留量超过 256 KiB，并可把平台/题库规模问题落成 `test_error`。`appendPanic` 不消耗 structuralBudget 且每条失败至少 256 字节，结构骨架另有独立 256 KiB，保留总量不是单流 256 KiB 上界。合成流亲跑：1025 条失败 `keptBytes: 218152`；1500 条 `keptBytes: 321227`（超 262144）；20000 条 `keptBytes: 2551034`、`truncated: true`、`status: test_error`、原因「最后一行不是 test result 汇总行」。违反 0001:92 与 §6.3 单流截断 256 KiB；需明确总保留上界/失败条数上界并保证超限时判定仍按测试行。
- 第 1/2 轮关闭项无回退；回归亲跑：executor 110、server 92、web 26 = 228；lint/typecheck/build/diff check exit=0；真容器 16 条全执行。

### 第 5 轮处置与 R3-01/R5-01 修复（实现者，2026-12-16）

按人 2026-12-16「继续在本张修完再复审」授权继续修复：

- **R3-01（已修）**：`LibtestOutputText` 增加 `pendingClose`：当关闭候选的终止行是 `test result:` 汇总行时，不立即写入骨架，而是悬置候选关闭块与汇总行；若之后又出现任何非空内容，则证明该关闭块和汇总行是伪造在段体里的——关闭块行退回段体预算、伪造汇总行丢弃并置截断，继续按原段体状态解析；只有直到 EOF 仍无更多非空内容时，才把候选关闭块与汇总行写成真骨架。`processLine` 处理 pendingClose 的失效逻辑；`text()` 在 EOF 确认。这样失败区与成功区的完整假关闭块+假汇总都不能制造双汇总。
- **R5-01（已修）**：单次 stdout 总保留量严格受 `limitBytes` 约束：骨架 3/4、panic 合计 1/8、学员段体 1/8（默认 256 KiB → 192/32/32 KiB，三份相加等于上限）；panic 头行走骨架预算，panic 正文按失败条数分摊 panic 总预算，截断标记计入 panic 预算，超出不会突破总上限。新增显式 `MAX_HIDDEN_TESTS = 512` 条 Hidden Test 上限（超出按平台/题库规模错误处理，文档已写明），并保证上限内 512 条失败测试仍按测试行判 `test_failed`。
- **测试**：`libtestOutput.test.ts` 增至 10 条：新增伪造 failures 关闭块+summary 后仍 test_failed、伪造 successes 关闭块+summary 后仍 passed、512 条失败测试总保留量 ≤256 KiB 且 test_failed；`realExecutor.integration.test.ts` 增至 18 条：新增真容器「段体伪造完整 failures 关闭块与 summary 后仍按真实测试判定并保留 panic」「全通过时段体伪造完整 successes 关闭块与 summary 后仍 passed」。`docs/spec.md` §6.2 与执行器 README 同步总预算和 512 条上限。能红：把 `pendingClose` 的汇总终止判断临时改成不可能成立的条件后，真容器用例「伪造完整 failures 关闭块与 summary」红 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`；还原重建后复绿）。

**第 5 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 113 + server 94 + web 26 = 233 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (10 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (18 tests，全部真容器执行未跳过)`；`packages/executor: Tests 113 passed`、`apps/server: Tests 94 passed`、`apps/web: Tests 26 passed`。

## 第 6 轮复审（2026-12-16）

固定点: `a06815de4d3f81e53975b39a46561656874f067f`（交付未提交，工作树）
审查者: 标准轴 reviewer-standards-r6（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r6（workbuddy-own/minimax-m4）
审查范围: 第 5 轮打开项 R3-01、R5-01 的逐条闭环与本轮改动回归面。未纳入项同前。

### 标准轴（reviewer-standards-r6）

- **结论：通过，新增必修 0、新增判据 1。**
- R3-01（pendingClose）与 R5-01（总预算 3/4+1/8+1/8、512 上限）复核成立并关闭；亲跑真容器 18 条、`libtestOutput.test.ts` 10 条、旧关闭项无回退；`pnpm test` 113 + 94 + 26 = 233，lint/typecheck/build/diff check 全 exit=0。
- 新判据（标准轴，待处置）：`pendingClose` 的「伪造汇总行丢弃」对真实尾部残流有同样副作用——若真实汇总行之后还有任何非空残余（当前 libtest 不会产生），该 Run 会因缺汇总落 `test_error`；建议留痕或在 `docs/spec.md` §6.2 加一句。可记 `J-R6-01`（已处置：人 2026-12-16 批「接受」：libtest 的 `test result:` 汇总行就是最后一行；若未来工具链改变输出形状，需同步修改收集器与 `docs/spec.md` §6.2）。

### 规格轴（reviewer-spec-r6）

**结论：不通过 —— 打开的必修 2 项（R5-01 退回 + 新 R6-01），新增判据 0。**

- R3-01 已修成立（pendingClose；独立突变 `false && ...` 后同形状流变 test_error，原因「一次运行不该有两份结果」能红）；R4-01 保持关闭（512 条探针 test_failed、tests512、panic 均含已截断）。R-01/R-02/R2-01/R3-02/R3-04 无回退。
- **R5-01（退回未关闭）**：512 条失败使用合法较长测试名（宽度 100）时骨架本身超过 192 KiB，真实生产解析链 `keptBytes=205824`（≤262144）但 `status=test_error, tests=0`，原因「最后一行不是 test result 汇总行：assertion failed」；宽度 40 时 512 条才 test_failed。违反本轮验收「512 条上限内仍 test_failed」与文档「判定来自完整骨架」。
- **R6-01（新必修）**：关闭候选 `candidate.lines` 只按条数（expected.size+64）限制、不按字节；合法 512 测试流中段体伪造 `failures:` 后跟 576 个各 256 KiB 纯空白行，最终输出虽仅 51692 B，但流式输入 144 MiB 时 RSS 涨 187.1 MiB，`candidate.lines` 暂存约 144 MiB；违反总保留量/收集器缓冲有界。需给候选增加字节预算（超限立即按段体有界处理），不能只靠行数。
- 回归（亲跑）：executor 113 / server 94（18 条真容器全执行）/ web 26；lint/typecheck/build/diff check 均 exit=0；运行时 `runc`。

### 第 6 轮处置与 R5-01/R6-01 修复（实现者，2026-12-16）

- **R5-01（已修）**：调整单次 stdout 预算分配为 **骨架 7/8（默认 224 KiB）、panic 合计 1/16（16 KiB）、学员段体 1/16（16 KiB）**，三项相加严格等于 256 KiB；同时把显式条数上限调整为 **`MAX_HIDDEN_TESTS = 256`**。新增单测改为 256 条失败且每条测试名宽度 100（`libtestOutput.test.ts`「大量失败测试的总保留量不超过上限，显式条数上限内的长测试名仍按测试行判定」）：结果 `test_failed`、256 条结果、输出总字节 ≤256 KiB。`docs/spec.md` §6.2 与执行器 README 同步预算比例和 256 条上限。
- **R6-01（已修）**：`CloseCandidate` 新增 `bytes`/`maxBytes`（`maxBytes = max(4096, floor(limitBytes/2))`），空行与名单项进入候选前先按字节记账；超出行数或字节上限立即 `flushCandidateAsBody()` 把候选按段体/panic 预算处理并重新处理当前行，候选暂存不再按行无限累计。新增单测「关闭候选遇到超长空白行时按字节上限退回段体，不把候选数组撑大」（64×64 KiB 空白行，输出 ≤64 KiB、仍 `test_failed`）。`docs/spec.md` §6.2 与 README 补充「候选关闭块本身也受字节预算约束」。

**第 6 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 114 + server 94 + web 26 = 234 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (11 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (18 tests，全部真容器执行未跳过)`；`packages/executor: Tests 114 passed`、`apps/server: Tests 94 passed`、`apps/web: Tests 26 passed`。第 6 轮标准轴新判据 `J-R6-01` 待主代理问人处置。

## 第 7 轮复审（2026-12-16）

固定点: `a06815de4d3f81e53975b39a46561656874f067f`（交付未提交，工作树）
审查者: 标准轴 reviewer-standards-r7（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r7（workbuddy-own/minimax-m4）
审查范围: 第 6 轮打开项 R5-01/R6-01 的逐条闭环、J-R6-01 处置与本轮改动回归面。未纳入项同前。

### 标准轴（reviewer-standards-r7）

- **结论：通过，新增必修 0、新增判据 2。**
- R5-01 关闭（256→实际改为256 条上限；256 条失败 × 长名 100 亲跑 test_failed、256 条结果、保留 ≤256 KiB；标准轴记录为 256 KiB 总预算 224/16/16）；R6-01 关闭（`CloseCandidate` bytes/maxBytes 在实现中；576×256 KiB 空白行探针 51.7 KiB、256 MiB 无换行探针 kept262144/rssDelta33 MiB）；J-R6-01 已按人批接受回填。
- 回归亲跑：`pnpm test` exit=0，executor 114 + server 94 + web 26 = 234；lint/typecheck/build/diff check exit=0；18 条真容器全执行。
- 新判据：
  - **标准 J-R7-01**：`processOutsideBody` 用 `trimmed === ''` 判断空行，纯空白行（任意长度）会按骨架保留（200 KiB 空白行单独喂 → kept204801B、truncated:false）；有界但和「候选超长空白行退回段体」语义不一致。
  - **标准 J-R7-02**：候选 `bytes` 记账与实际入账偏差约 8 倍（多行 256 KiB 空白行 3 条即 flush，768 KiB 暂存，名义 maxBytes128 KiB），实际起作用的是 maxLines 与块化 pending；建议修正记账或注明实际机制。
- 另注：能红记录中两条突变未严格复现「test_error→test_failed」字样；不阻塞，建议澄清。

### 规格轴（reviewer-spec-r7）

**结论：不通过 —— 必修 1 项（新 R7-01）；判据 1 项（新规格 J-R7-01）。**

- R5-01/R6-01 均已修关闭；J-R6-01 已回填接受；旧关闭项无回退；回归亲跑 114/94/26=234，lint/typecheck/build/diff check exit=0。
- **R7-01（新必修，规格）**：`libtestOutput.ts:318-335` 成功区候选以 `failures:` 终止时立即确认关闭并置 `body=null`；`:213-227` 段体外 `test <名字> ... ok|FAILED` 一律当真测试行写入 `knownNames` 与骨架。学员段体在伪造完整 successes 关闭块（末尾 `failures:`，且有失败测试使 `isTerminator` 认可）后继续打印一行 `test __hidden_tests::fake ... ok`，外层把它当真测试行，`parseRunOutput` 的 `scanTestLines` 与名单对不上 → `test_error`。合成流亲跑：`{"truncated":false,"status":"test_error","tests":[],"reason":"第 13 行既不是 panic 段标题，也不在段体里：test __hidden_tests::fake ... ok"}`；学员从 `Feedback.tests[].name` 可得真实名，第二次 Run 可构造。修法：成功区候选以 `failures:` 终止也走 pendingClose/EOF 或段体外不再新增 `knownNames`；补单测 + 真容器（伪造 successes 关闭块后打印形似测试行，仍 test_failed/passed、测试条数不变），去掉守卫能红。
- **规格 J-R7-01（判据）**：文档只钉 256 条规模上限，未钉测试名长度。亲跑 256 条失败：宽度 200 → `kept233984, truncated:true, status:test_error, tests:0`（宽度 150 仍 test_failed）；建议文档补测试名长度/骨架预算不足的显式边界，或让收集器明确标记而非静默丢尾行。

### 第 7 轮处置与 R7-01/J 项修复（实现者，2026-12-16）

人 2026-12-16 批「按建议全部已修」：

- **R7-01（已修）**：`LibtestOutputText` 增加 `testRegionClosed`：一旦进入结果区（段标题/`successes:`/`failures:` 等），段体外再出现的 `test <名字> ... ok|FAILED` 行不再写入 `knownNames` 与骨架，直接丢弃并置截断；只有结果区开始前的真实测试行才会被学习。单测与真容器的「伪造完整 successes 关闭块」用例都追加了形似测试行 `test __hidden_tests::fake ... ok`，仍分别 `test_failed` / `passed`、测试条数不变。新增单测数至 12 条。
- **标准 J-R7-01（已修）**：`processOutsideBody` 的骨架空行改为仅 `line === ''`（不再用 `trimmed === ''`），任意长度纯空白行按未知行丢弃并置截断；新增单测「段体外纯空白行不当作骨架空行保留，按未知行丢弃并置截断」（64 KiB 空白行，输出 <64 KiB、`passed`）。
- **标准 J-R7-02（已修）**：`advanceCandidate` 遇到 `trimmed === '' && line !== ''` 的非空纯空白行立即 `flushCandidateAsBody()` 退回段体/panic 预算并重处理当前行，不再把它按候选字节暂存；候选字节记账仍按实际入队行字节 + 1 累加。原「关闭候选遇到超长空白行」单测继续通过（64×64 KiB 行，输出 ≤64 KiB、`test_failed`）。
- **规格 J-R7-01（已修）**：新增并导出 `MAX_HIDDEN_TEST_NAME_BYTES = 128`；`processOutsideBody` 遇到全名（含 `__hidden_tests::` 模块前缀）UTF-8 字节超过 128 的测试行时按平台/题库规模错误处理（置截断并清骨架预算），不再静默产生难以解释的尾行缺失。`docs/spec.md` §6.2 与执行器 README 写明 128 字节全名上限与段体外不再接受新测试行；256 条测试名宽度 100（全名 ≤128）的长名用例继续 `test_failed`、256 条结果，单测断言常量。

**第 7 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 115 + server 94 + web 26 = 235 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (12 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (18 tests，全部真容器执行未跳过)`；`packages/executor: Tests 115 passed`、`apps/server: Tests 94 passed`、`apps/web: Tests 26 passed`。

## 第 8 轮复审（2026-12-16）

固定点: `a06815de4d3f81e53975b39a46561656874f067f`（交付未提交，工作树）
审查者: 标准轴 reviewer-standards-r8（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r8（workbuddy-own/minimax-m4）
审查范围: 第 7 轮打开项 R7-01、标准 J-R7-01/J-R7-02、规格 J-R7-01 的逐条闭环与回归面。未纳入项同前。

### 标准轴（reviewer-standards-r8）

- **结论：通过，必修新增 0、判据新增 0。**
- R7-01 已修成立（`testRegionClosed` 守卫；单测与真容器均追加形似测试行，仍 test_failed/passed；撤销守卫时单测红）；标准 J-R7-01/J-R7-02、规格 J-R7-01 均复核成立（128 字节 UTF-8 边界精确，127/128 pass、129/200 error；纯空白段外/候选修复成立；576×256KiB 空白行内存峰值降至 20.4MiB）。
- 回归亲跑：`pnpm test` exit=0，115+94+26=235；lint/typecheck/build/diff check exit=0；18 条真容器全执行；旧关闭项无回退。
- 非阻塞备注：测试名超 128 字节时按平台/题库规模错误处理，文档口径自洽。

### 规格轴（reviewer-spec-r8）

**结论：不通过 —— 必修 2 项（新 R8-01、R8-02），判据 0。** R7-01 与三条判据均已修关闭；回归亲跑 executor 115 / server 94 / web 26 = 235，lint/typecheck/diff check exit=0，18 条真容器全执行；旧关闭项无回退。

| ID | 轴 | 位置 | 问题（规格原文与亲跑证据） | 修法 | 验收方式 | 状态 |
|---|---|---|---|---|---|---|
| R8-01 | 规格 | `libtestOutput.ts:181-199`（段体内非标题/关闭/panic 行走 appendCaptured）；`parseLibtest.ts:69-73`（第二份汇总→test_error） | **段体里单行裸写 `test result:` 汇总被保留进输出，解析器判「一次运行不该有两份结果」→ test_error。** `pendingClose` 只保护「候选以汇总终止」；裸打印汇总走 appendCaptured，段体预算 1/16（16 KiB）未耗尽即保留。真容器亲跑：① 通过段体打印 `test result: ok...` → status test_error, tests0, trunc false；② 失败段体打印 `test result: FAILED...` 后真断言失败 → test_error；③ 通过段体伪造汇总+300KiB → test_error,trunc true；对照段体只打印 hello → passed、stdout6B。违反 §5.2。 | 段体内出现的 `TEST_SUMMARY_PREFIX` 行一律按段体丢弃并置截断（与 seenSections 同理）；或解析器只认 pendingClose/EOF 确认的汇总。 | 单测+真容器：段体打印一行/多行伪造汇总（通过+失败两种）仍 passed/test_failed、条数不变；去掉守卫能红。 | 未修 |
| R8-02 | 规格 | `libtestOutput.ts:275`（RUNNING_TESTS 段外无条件 appendStructural）；`:348-355`（候选以 failures 终止立即关闭 body=null） | **伪造 successes 关闭块（末尾 failures 终止）后，学员打印 `running N tests` 被当骨架保留 → test_error。** 候选立即关闭后段体外 `running 9 tests` 命中白名单写入输出，解析器在失败区遇到它报「第 13 行既不是 panic 段标题…running 9 tests」。真容器亲跑：伪造关闭块+running9 → test_error,tests0,trunc true；伪造关闭块+伪造 summary → test_error；对照普通文本 hello → test_failed、2 结果。同类只漏 `running N tests` 与 `TEST_SUMMARY_PREFIX` 两个白名单。 | `running N tests` 只在首次出现（knownNames 空、结果区未开始）算骨架；结果区开始后出现的按未知行丢弃并置截断。 | 单测+真容器：伪造 successes 关闭块后打印 running9 及伪造 summary，仍 test_failed/passed、条数不变；去掉守卫能红。 | 未修 |

### 第 8 轮处置与 R8-01/R8-02 修复（实现者，2026-12-16）

- **R8-01（已修）**：`processLine` 在 body 非空时对匹配 `TEST_SUMMARY_PREFIX` 的行一律丢弃并置 `overflow`（覆盖段体与 panic 正文及候选无效退回后的裸汇总行）；真正汇总仍只由关闭候选 + EOF/pendingOutsideSummary 确认。新增单测「段体与 panic 正文里裸写 test result 汇总行按伪行丢弃，仍按真实测试判定」（1 过 1 败，两条测试结果在、captured 含 hello 不含 test result、fail panic 含 left:1）；新增真容器用例「judge: tests：通过/失败段体裸写 test result 汇总行仍按真实测试判定」通过（`test_failed`、1 passed/1 failed、fail panic 含 assertion、stdout 含 hello 不含 test result）。
- **R8-02（已修）**：段体外不再无条件保留 `running N tests`，仅当 `!testRegionClosed && knownNames.size===0` 时作为开头骨架；进入结果区后出现的 running 行按未知行丢弃并置截断。段体外 `test result:` 行改为 `pendingOutsideSummary` 悬置，直到 EOF 仍无更多非空行才输出，否则丢弃并置截断；关闭候选仍只由 EOF 确认。单测「段体里伪造完整 successes 关闭块后的 300 KiB 文本不会吃掉骨架预算」补充 `running 9 tests` 与伪造 summary；真容器同名用例也补充两者，仍 `test_failed`、2 条结果在、stdout ≤256KiB、truncated。
- `docs/spec.md` §6.2 与执行器 README 补充「段体/panic 正文里的裸汇总行、段体外伪造 running 行按未知丢弃，不耗骨架、不重置预算」。

**第 8 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 116 + server 95 + web 26 = 237 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (13 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (19 tests，全部真容器执行未跳过)`；`packages/executor: Tests 116 passed`、`apps/server: Tests 95 passed`、`apps/web: Tests 26 passed`。

## 第 9 轮复审（2026-12-16）

固定点: `a06815de4d3f81e53975b39a46561656874f067f`（交付未提交，工作树）
审查者: 标准轴 reviewer-standards-r9（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r9（workbuddy-own/minimax-m4）
审查范围: 第 8 轮打开项 R8-01/R8-02 的逐条闭环与本轮改动回归面；旧关闭项抽查。未纳入项同前。

### 标准轴（reviewer-standards-r9）

- **结论：通过，必修新增 0、判据新增 0。**
- R8-01 已修成立：body 非空时 `TEST_SUMMARY_PREFIX` 行一律丢弃并置 overflow；真汇总只由关闭候选 + EOF/pendingOutsideSummary 确认；单测 + 真容器裸汇总用例通过。标准轴在 `/tmp` 副本把守卫改成 `false &&` 后单测 2 failed（truncated 断言与 test_error≠test_failed），`mutant_exit=1`，守卫承重。
- R8-02 已修成立：`running N tests` 仅 `!testRegionClosed && knownNames.size===0` 时保留；段体外 summary 悬置到 EOF；单测与真容器伪造关闭块用例已补 `running 9 tests` 与伪造 summary，仍 test_failed、条数不变。突变恢复无条件 running 后用例红 `Expected "test_failed", Received "test_error"`。
- 回归亲跑：`pnpm test` exit=0，executor 116（含 `libtestOutput.test.ts (13 tests)`）+ server 95（`realExecutor.integration.test.ts (19 tests)` 真容器全执行未跳过）+ web 26 = 237；`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` exit=0；`runc`；旧关闭项无回退。文档与报告/工单证据一致。唯一非阻塞建议：在报告补充 R8 两条能红记录（已由本轮审查者亲自突变验证）。

### 规格轴（reviewer-spec-r9）

- **结论：通过 —— 必修 0 项；新增判据 1 项（J-R9-01，非阻塞）。**
- R8-01 已修关闭：亲跑探针（通过段体+失败 panic 正文裸汇总）→ `test_failed`、2 条测试结果在、fail 带 panic、captured 含 hello、除末尾真汇总外不含 `test result:`、`truncated: true`；突变 `if (false)` → `test_error`「第 8 行还有一条 test result 汇总行」tests0，能红；单测+真容器证据齐。
- R8-02 已修关闭：亲跑 7 个对抗变体（running9+假 summary、伪造 failures 头/名单/summary、仅伪造 failures 头、伪造测试行+running+summary、关闭块后仅裸 summary、纯空白垃圾、300KiB）全部 `test_failed`、2 条结果在、fail 带 panic、truncated；开头骨架正常保留（running1 passed trunc false），EOF 前仅空行时正常输出；突变 running 守卫还原为无条件 → `test_error`「running 9 tests」，能红。
- 旧关闭项无回退；`pnpm --filter @code-learn/executor test` 116 passed；全量 `pnpm test` 第一次在本机并行负载下 `driver.test.ts` 的「编译阶段超过预算 → timeout，不干等」偶发红（`feedback.diagnostics.length` 0），单跑 executor 与第二次全量均绿；该文件不在本张改动面，见 J-R9-01。`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit=0；`runc`。
- **J-R9-01（判据，已处置）**：既有 `packages/executor/src/driver.test.ts`「编译阶段超过预算 → timeout，不干等」在并行负载下偶发时序红，单跑/重跑绿，文件不在本张改动面。**人 2026-12-16 批「接受并留痕」**：不改别人的文件；本报告与工单 Comments 已记录该已知 flaky 边界，后续如需可单独立项排查时序裕度。

### 最终结论（第 9 轮，Status: ready-for-human）

两轴独立复审均**通过**：必修项清零（R-01、R-02、R2-01、R3-01…R3-04、R4-01、R5-01、R6-01、R7-01、R8-01、R8-02 全部已修并有证据；转出项均明确）；全部判据项（含 J-R6-01、标准 J-R7-01/J-R7-02、规格 J-R7-01、J-R9-01）均已由人批示并回填处置。最终自证：`pnpm test` exit=0（executor 116 + server 95 + web 26 = 237；`realExecutor.integration.test.ts` 19 条与 `driver.test.ts` 24 条真容器用例全部执行未跳过），`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit=0；已知边界见工单 Comments「发现但没动的」与 J-R9-01。
