# 06-two-judging-modes-and-test-injection 审查报告（第 1 轮）

Status: ready-for-human
固定点: a06815de4d3f81e53975b39a46561656874f067f（交付未提交，是工作树）
审查日期: 2026-12-15
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards-r1（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r1（workbuddy-own/minimax-m4）
审查范围: 本张 06 交付的 14 个文件：`apps/server/src/curriculum/{loader.ts,loader.test.ts,types.ts,routes.test.ts}`、`apps/server/src/run/{realExecutor.ts,realExecutor.test.ts,realExecutor.integration.test.ts}`、`apps/server/src/app.ts`、`packages/executor/src/{worker.ts,parseCompile.ts}`、`packages/executor/README.md`、`docs/spec.md`（§6.2 两句）、根 `README.md`、工单 `.scratch/first-release/issues/06-two-judging-modes-and-test-injection.md` 自身
未纳入: 02–05 的既有交付（`packages/executor/src/{hiddenTests.ts,parseLibtest.ts,buildFeedback.ts,driver.ts,protocol.ts}`、02d/02e/02f 的一切）；07–12 的工单与内容；题库 `curriculum/zh/**`（本张未改）；`docs/adr/**`（本张未改）；`.scratch/executor-contract/spec.md`（本张未改）；WSL 副本里的未跟踪旧残留 `.scratch/first-release/issues/02-sandbox-execution-contract.md`（Windows 工作树不存在，不属本张）

结论: 第 1 轮**不通过** —— 必修 4 项（标准轴 R-01、R-02、R-03；规格轴 R-01），判据 6 项（标准轴 J-01…J-04；规格轴 J-01、J-02）

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是看起来不对但需要判断，不阻塞交付，但每一条都要有处置。流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/agents/` 下的规则、`docs/file-layout.md`、`docs/adr/`，以及本批交付文件的直接引用方。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、工单 06、`.scratch/first-release/spec.md`、`docs/spec.md` 的「5. Run 协议」「7. 前端」（实现涉及执行器时读「6. 执行器」）、`docs/specs/0001-first-release.md` 的「Feedback 契约」，以及引到的 ADR（0002 / 0003 / 0006 / 0008 / 0009 等）。
3. 两个轴都是只读：只把发现作为最终回答交回，不修改仓库里的任何文件。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准/规格原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 标准 | `docs/spec.md:305` ↔ `apps/server/src/curriculum/loader.ts:225-238` | `docs/spec.md` §3.4 写明「`--tests--` … 会被注入到学员代码**末尾之后**，学员**看不到**」；§5.3 加粗强调「`--tests--`、`--labels--`、`--solution--` **永不出现在任何 GET 响应里**」；工单 05 的审查 R-01 也是按同一句话裁定「双向匹配校验放 loader 是规格写明的字段规则」。本张把 `--tests--` 与 `--labels--` 的**解析结果**（fence 已剥、YAML 已转 Map）写进 `ExerciseDocument`，类型注释（`types.ts:27-33`）也自认「只供服务端内部使用」——但只读端点是否仍排除这两节的**新形态**，本张的测试里没有任何用例在**类型改变之后**重新钉住：`routes.test.ts` 只把夹具字段从字符串改成 Record（`labels: { secret_test: … }`），"不泄露" 断言夹具的字段名 `SECRET_LABEL_MARKER` 仍然只覆盖旧形态的 `solution`/`tests` 字符串，没有一条断言「解析后的 tests（剥掉 fence 的 Rust 源码）与 labels（Map 值）不出现在 `/api/exercises/:id` 响应里」。规格「一个事实只在一处写全」的要求没有对应测试可红——类型变宽、解析提前之后，泄露路径（routes.ts 直接 `return exercise` 而非白名单字段）一旦回归，现有测试抓不住。这不是「做法不对」，而是「规格里写明的约束，交付时少了能红的检查」，`docs/agents/code-review-loop.md` 证据规则「断言必须能红」直接违反。 | 在 `routes.test.ts` 加一条用例：构造 `judge: tests` 的题（fence 已剥的 tests + Map labels），调 `GET /api/exercises/:id`，断言响应不含 `tests`、`labels`、`solution` 三个键（不是只查 marker 子串）。如果 routes.ts 目前是白名单字段就顺手钉住；如果是全量对象就当场暴露为真泄露，升级必修。 | `pnpm --filter @code-learn/server test` 新增用例能红（把 routes.ts 改回全量返回 `exercise` 后必须变红）；工单 Comments 回填命令与输出。 | 已修 | `routes.test.ts` 新增「GET /api/exercises/:id 的响应键只有白名单：解析后的 tests、labels、solution 都不出现」（`not.toHaveProperty` 三个键 + `Object.keys` 白名单）；`pnpm --filter @code-learn/server test` → 6 files / 80 tests passed。 |
| R-02 | 标准 | `docs/agents/ticket-kickoff.md:69` ↔ 工单 `Status:` 与审查报告路径 | `docs/agents/code-review-loop.md` 状态词表（五值）与 `ticket-kickoff.md` 第 6/7 步、`.scratch/first-release/spec.md:23` 三处都写明：闭环走完（必修清零 + 复审确认）才 `ready-for-human`；`in-review` 状态下应由实现者**自动**派审查子代理并把两轴发现并入 `.scratch/first-release/reviews/06-two-judging-modes-and-test-injection.md`。本张工单 `Status: in-review`，但 `reviews/` 目录里 **没有任何 06 的报告文件**（我 glob 过 `.scratch/first-release/reviews/*.md`，只有 02a/02b/02c/02d/04/05），且实现者的 `## Comments` 里没有写「已派审查子代理/报告已建」的记录。AGENTS.md「Agent skills → Code review loop」加粗写的是「实现完成后主代理**自动**派出……；再审同样派新子代理，主代理不得自己下审查结论」——「主代理不得自己下审查结论」就是本报告由我（只读子代理）交回、由主代理写入文件的原因，但**报告文件必须先存在且记录固定点/范围/两轴发现**，否则下一轮没有唯一交接物可读（`code-review-loop.md`「报告文件：按轮次往下追加，不新建第二份」）。 | 主代理拿到本轴与规格轴两份发现后，立刻按模板建 `.scratch/first-release/reviews/06-two-judging-modes-and-test-injection.md` 第 1 轮，写明固定点 sha、两轴子代理名与模型、必修/判据全表。 | `ls .scratch/first-release/reviews/06-*.md` 存在且含「固定点: a06815de4d3f81e53975b39a46561656874f067f（交付为工作树）」；下一轮复审直接读它。 | 已修 | 本文件已按模板建立（固定点 `a06815de4d3f81e53975b39a46561656874f067f`、两轴子代理名与模型、必修/判据全表）；工单 Comments 已记录第 1 轮派出的两个审查子代理与报告路径。 |
| R-03 | 标准 | `.scratch/first-release/issues/06-two-judging-modes-and-test-injection.md:9-16` ↔ 工单约定（`.scratch/first-release/spec.md` 与 05/02d 同类先例） | `.scratch/first-release/issues/05-curriculum-index-and-chapter-nav.md` 的验收清单里，每条都显式写了「怎么验证：`pnpm --filter @code-learn/server test` 的 **完整用例名**」或「见 `## Comments`」，从未用「工单文件路径 + 文件名」代替命令。02d 的验收也把完整测试名（「测试模块追加在末尾，学员的每一行原位不动」）写全。本张工单的验证语句（第 9 行）写的是 `realExecutor.integration.test.ts` 用例「judge: tests：…」，**没写是哪个包**——`apps/server` 与 `packages/executor` 都有 `*.test.ts`，两个包的文件名在 `pnpm test` 输出里都会出现，不写包名时「这条验证跑的是哪条命令」要靠读者猜，与 AGENTS.md/`docs/agents/code-review-loop.md`「可复跑的才算证据」（命令要能在仓库里唯一指认）的精神冲突。这不是措辞吹毛求疵：`driver.test.ts`（executor 包）与 `realExecutor.integration.test.ts`（server 包）本张都改了，第 10/13 行混引两个包，没有包名时复核者不知道该跑哪条 filter 命令。 | 工单验证语句统一补包名，例如「`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts` 用例『…』」与「`pnpm --filter @code-learn/executor test` 的 `driver.test.ts` 用例『…』」。已在 Comments 里写全的，把验收行补齐即可。 | 工单每条 `- [x]` 的验证命令能被独立复制执行（含 `--filter <包名>`），不需要读 Comments 才知道跑哪个包。 | 已修 | 工单第 9–16 行 8 条验收每条都带 `pnpm --filter @code-learn/server test` 或 `pnpm --filter @code-learn/executor test`（同命令引用也写明「同命令」）；`Select-String -Path .scratch/first-release/issues/06-two-judging-modes-and-test-injection.md -Pattern '怎么验证：`pnpm --filter'` 命中 8 行。 |
| R-01 | 规格 | `apps/server/src/run/realExecutor.ts:89-95,141,191`；`packages/executor/src/worker.ts:118-127,164-165` | **Hidden Test 的源码与 harness 行号经 `diagnostics` 泄露给 Learner。** GLOSSARY：「**Hidden Test**：附属于 **Exercise** 的、**Learner 看不到源码**的判定条件」；`docs/spec.md` §3.4：「`--tests--` … 会被注入到学员代码末尾之后，**学员看不到**」。06 首次把题库测试接上生产路径后，`judge: tests` 的编译阶段对「学员源码 + 注入模块」整体跑 `cargo test --no-run`，诊断**原样**透传（`toFeedback` 第 191 行 `diagnostics: feedback.diagnostics`），于是注入模块里的诊断连同其 `rendered` 原文进了学员响应。实测两种形态：① 学员把函数改名 → `compile_error`，`rendered` 里直接印出隐藏测试源码行 `14 \| assert_eq!(count_words("hello rust world"), 3);` 与 `19 \| …`（我构造的探针，输出见下）；② 隐藏测试没用到 `super::*` → 一次 **`passed`** 的 Run 带着 `warning: unused import: super::*  --> src/main.rs:4:9`。这同时踩到 §5.2「`compile_error` → `diagnostics` 的 `rendered` 原文，**可点行号跳编辑器**」与 §7「行号可点击跳编辑器并高亮」——指向学员编辑器里不存在的行。02d 的「发现但没动的」第 1 条已登记同一现象并写明「也没在规格里找到该由谁定」；06 之前生产路径恒 `tests: null`，该现象不可达，**是本张交付让它在生产路径上可达**。 | 二选一，且必须在报告里留痕：**(a) 修**——`judge: tests` 的响应只保留「主 span 落在学员源码行数之内」的诊断（学员源码行数由 `input.code` 已知），落在注入模块的诊断不进学员可见 `diagnostics`；并决定此时的状态语义（建议：注入模块自身编译失败 = 平台/题库问题 → `test_error`，不冒充学员的 `compile_error`，与「`test_error` 必须与 `test_failed` 严格分开」同一原则）。**(b) 明确转出**到一张工单（07 反馈呈现 / 09 门禁），转出时把下面两条探针输出作为证据带上。 | 新增 `realExecutor.integration.test.ts` 用例（生产路径、真题库）：① 学员把 `count_words` 改名 → 响应 `diagnostics` 中**不存在** `lineStart` 大于学员源码行数的 span，且任何 `rendered` 不含 `assert_eq!(count_words`；② 用注入的最小 `Curriculum` 放一条不引用 `super::*` 的隐藏测试 → `passed` 且 `diagnostics` 为空。两条都必须能红：把过滤/判定摘掉即失败。 | 转 07 | 人 2026-12-15 选 C：本张只登记。`07-feedback-rendering.md` 验收清单新增「`judge: tests` 的编译诊断不得把注入的 **Hidden Test** 源码或注入模块行号泄露给学员…由工单 06 审查转出（R-01）」并指向本报告；探针证据见下。 |

### 规格轴 R-01 取证（审查者原文，WSL 原生盘，临时探针，已删除）

```
# 探针 1：basics-01，学员把 count_words 改名成 count_word（生产路径 buildApp()）
STATUS compile_error
RENDERED[0] "warning: unused import: `super::*`\n  --> src/main.rs:10:9\n …"
RENDERED[1] "error[E0425]: cannot find function `count_words` in this scope\n  --> src/main.rs:14:16\n …\n14 |     assert_eq!(count_words(\"hello rust world\"), 3);"
RENDERED[2] "… --> src/main.rs:19:16 … 19 |     assert_eq!(count_words(\"  a   b \"), 2);"
SPANS 含 {lineStart:14,columnStart:16}、{lineStart:19,columnStart:16}（学员源码只有 7 行）

# 探针 2：注入的隐藏测试不引用 super::*，一次通过的 Run
STATUS passed
DIAG ["warning: unused import: `super::*`\n  --> src/main.rs:4:9\n …"]

# 对照：真题库 basics-01 的正确解（隐藏测试用到了 super::*）
BASICS STATUS passed  DIAG COUNT 0
```

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `apps/server/src/run/realExecutor.ts:150-161` | `platformFailure` 用 `process.stderr.write` 直接打日志，而 `route.ts` 在执行器抛异常时走 `app.log.error`。同一个进程两种日志出口，Fastify 的请求日志与这条 stderr 会交错且无法按 requestId 关联。建议统一走 Fastify 的 logger 或至少加注释说明为什么选 stderr（避免测试里 Fastify log 噪声）。 | 接受（一次性诊断，测试确定性优先，可记入工单「已知取舍」）或改为 Fastify logger 由下一轮判断。 | 接受 | 人 2026-12-15 批示接受：一次性平台错误诊断走 stderr，保证测试确定性，记入已知取舍。 |
| J-02 | 标准 | `packages/executor/src/worker.ts:137-142` | `judge: compile` 的编译命令换成 `cargo build`，注释里引了 ADR 0008；但 `docs/spec.md` §6.3 的资源预算表头只写「编译阶段」，没说 `compile` 模式是否沿用同一组预算（`cargo build` 不编译 test harness，CPU/内存占用差异未知）。规格一处写全的要求（`docs/file-layout.md:60`）可能被这张的隐式复用绕开。建议在 §6.2 或 §6.3 补一句「`compile` 模式沿用同一编译预算」。 | 接受（首版不实测，先写明沿用）或补规格文字。 | 已修 | 人 2026-12-15 批示已修：`docs/spec.md` §6.3 表格后新增「`judge: compile` 的 `cargo build` 沿用同一组编译阶段预算（30 s 墙钟 / 20 s CPU / 2 GiB），没有运行阶段。」；`pnpm lint` / `pnpm typecheck` / `pnpm build` exit=0。 |
| J-03 | 标准 | `apps/server/src/curriculum/loader.ts:218-222` | `parseLabels` 校验「Test Label 必须是非空字符串」但只查 `label.trim() === ''`，没有和 §3.4 `--goal--` 的「不超过 200 字」一样给出长度上限；GLOSSARY 里 **Test Label** 定义为「人读的一句话」。这条规范本身没写上限（不像 Goal 有 200 字门禁），所以**不是必修**——只是与「人读的一句话」的意图有张力，09 的 G4 门禁可能会补。 | 接受（规范没写上限，等 09 G4 一起做）；或转工单 09 一并补上限。 | 接受 | 人 2026-12-15 批示接受：规范没写 Test Label 长度上限，留到 09 的 G4 门禁一起做。 |
| J-04 | 标准 | `apps/server/src/run/realExecutor.ts:133-141` | `hiddenTestsFor` 返回 `HiddenTests \| null \| string`，用返回字符串表达「校验失败原因」。仓库里 executor 包同类场景（`injectHiddenTests`、`readHiddenTestResults`、`parseLibtest`）也是这个模式，所以**风格一致**、不算坏味道；但三态返回类型在调用侧的 `typeof hidden === 'string'` 判据可读性一般，若后面工单还要加更多校验维度，建议引入 `type HiddenDecision = { ok: true; tests: … } \| { ok: false; reason: string }`。 | 接受（与既有先例一致）；或在本张之后由 07/08 引入统一 Result 风格。 | 接受 | 人 2026-12-15 批示接受：与 executor 包既有先例一致，不本张重构。 |
| J-01 | 规格 | `apps/server/src/run/realExecutor.ts:176`（`labels?.[test.name]`）；`apps/server/src/curriculum/loader.ts:426-437`（`labels[testName] = label` 写在 `{}` 上） | **Test Label 查表用普通对象按原型链取值，题库缺标签时不会落到 `test_error`，会漏出没有 `label` 的测试结果。** 实现自己的意图（工单 Comments 偏离第 2 条：「题库标签在运行时找不到对应测试结果时落 `test_error`」）在原型键上不成立：实测 `toString` / `constructor` / `valueOf` / `hasOwnProperty` 命中 `Object.prototype`，响应里该条测试**没有 `label` 字段**（JSON 丢弃函数值），状态仍是 `passed`；`__proto__` 更糟——loader 侧 `labels['__proto__'] = '原型标签'` 把键**整个吞掉**（`Object.keys` 只剩 `constructor`），运行时取值得到对象 `{}`。这违反 `docs/specs/0001-first-release.md`「每条测试结果带 **Test Label**」与 `contract.ts:41-47` 的 `label: string`。可达性低（测试函数名由内容作者写，学员无法注入——学员自建同名模块会撞 E0428，嵌套模块路径会被 `readHiddenTestResults` 判 `test_error`），且 G4 双向门禁归 09。同一处还有一个次序问题：运行阶段 `timeout` 且已有完成测试时，若某条缺标签，`toFeedback` 会把 `timeout` 改写成 `test_error`（§5.2「`timeout` = 撞上编译或运行上限」）。 | 一行级修法：loader 用 `Object.create(null)`（或 `Map`）存标签，运行时用 `Object.hasOwn(labels, test.name)` 判存在；缺标签时是否覆盖 `timeout` 由人定。 | 已修 | 人 2026-12-15 批示「已修（最小）」：`loader.ts` 的 `labels` 改用 `Object.create(null)`；`realExecutor.ts` 用 `Object.hasOwn(labels, test.name)` 判存在，缺标签仍落 `test_error`（含 timeout 时，按最小修法）。新增 `loader.test.ts`「--labels-- 的键是 __proto__ / toString 这类名字时仍作为自己的标签保存」与 `realExecutor.test.ts`「测试名是原型链上的键（toString）且题库没有自己的标签 → test_error，不把原型函数当 Test Label」；`pnpm --filter @code-learn/server test` → 6 files / 80 tests passed。 |
| J-02 | 规格 | `packages/executor/src/parseLibtest.ts:304-307`；`apps/server/src/run/realExecutor.ts:180-185` | **失败测试的 panic 文本带着注入模块的线程名与行号**：实测 `thread '__hidden_tests::collapses_runs_of_whitespace' panicked at src/main.rs:19:5:`。规格明确要求「失败时附带 panic 文本（含期望值与实际值）」，所以文本本身必须给；但 `src/main.rs:19:5` 是学员编辑器里不存在的行，§7 的「行号可点击跳编辑器并高亮」对它无解，`__hidden_tests::` 前缀也向学员点明了 harness 的存在。是否规范化（剥掉模块前缀、把行号映射或省略）需要判断，且与 07 的呈现耦合。 | 与 R-01 一并决定：若 R-01 走「转 07」，把本条作为同一张转出单的附带项；若 R-01 走「修」，明确 panic 文本是否保留模块名与行号。 | 接受 | 人 2026-12-15 批示接受：panic 原文保留（规格要求带期望值与实际值），呈现规范化留给 07。 |

## 已核对成立（下一轮不要重做）

### 标准轴

- **全量测试绿**（审查者亲跑，WSL 原生盘）：`pnpm test` exit=0；executor **100** + server **77**（第 1 轮快照；修订后 80，新增 3 条测试）（integration 7 条真容器全跑、非跳过）；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0。
- **两种判定路径真的接通**：`git diff` 看到 `realExecutor.ts` 的 `hiddenTestsFor` 与 `worker.ts` 的 `compileArgs` 分岔；server 侧 `judge: compile：tests 为 null，不注入任何测试`、`judge: tests：Hidden Test 全绿 → passed…`、`judge: tests：只要有一条…→ test_failed` 全部真实跑过（integration 7 条真容器全绿）。
- **Test Label 查找与错误落点**：`toFeedback` 用 `labels?.[test.name]`；`realExecutor.test.ts` 的「测试结果在题库里找不到 Test Label → test_error」与「缺 tests/labels → test_error 且不调用 worker 池」都真跑过。
- **loader 的 G3 双向校验与空 fence 拒绝**：`loader.test.ts` 23 条全过（含新增 4 条「缺 --tests--」「空 fence」「labels 非映射」「空 Label」）；`judge: compile 却带着 --tests--` 与 `judge: compile 且没有 --tests--/--labels-- 时通过` 来自 05 已修的 R-01，本张没有回退。
- **学员行号不变**：integration「语法错误经 /api/run 返回真实 rustc 的 compile_error…」断言 `src/main.rs:2:20`；`hiddenTests.ts` 的追加式注入没被动过。
- **私有函数可达**：integration「只跑注入的 __hidden_tests…隐藏测试能调用私有函数」真跑过。
- **生产路径下的死循环 / fork / flood 隔离**：三条 integration 用例真跑过；`timeout` 状态断言成立；`truncated.stdout: true` 有断言。
- **术语使用**：命名与 GLOSSARY 的 **Hidden Test** / **Execution Sandbox** / **Test Label** 词汇一致，未出现 Avoid 词；`README.md` 更新段落里也用的是 **Hidden Test** / **Test Label** / **Goal** / **Starting Code** / **Hint**。
- **文件落点**：本张**没有新建任何文件**，只改已有文件与既有 README/docs，`docs/file-layout.md` 的「根目录只留总入口」「不建新目录」没有被触碰。
- **文档一致性**：`docs/spec.md` §6.2 的 2/3 条同步成两模式分支写法，与 ADR 0008 的 `cargo build` 决策一致；`packages/executor/README.md` 的「编译与运行：两次调用」节同步补了 `tests: null` 的那条命令；根 `README.md` 的「当前状态」与「下一步」同步。没有发现「一处改了、另一处还写旧语义」的漂移（除 J-02 提的预算表一句）。
- **环境纪律**：复跑全程在 `/home/panda/code-learn`（WSL 原生盘），未在 `/mnt/d` 上跑任何 pnpm；容器 runtime 走默认 `runc`；没有尝试 `runsc`。
- **代码坏味道基线**：没有 magic number、没有重复实现、没有未使用导出（`HIDDEN_TEST_MODULE` 被 worker/test 双方引用）、没有死代码（旧 `toTestResult` 被删净）、没有嵌套回调；`platformFailure` 的 `durationMs: 0` 与 `route.ts:84` 的异常路径一致。

### 规格轴

- **固定点与范围**：`HEAD == a06815de…`，交付就是上述 14 个文件的工作树 diff。
- **两种判定路径的接线忠实于规格**：`realExecutor.ts:136-142` 按 `exercise.judge` 决定 `tests: {module:'__hidden_tests', code}` 或 `null`；模块名与 ADR 0006、`docs/spec.md` §6.2 的 `mod __hidden_tests` 一致；`worker.ts:179` 保证 `tests === null` 不进运行阶段、`runMs` 为 null。
- **Feedback 契约**：`passed / compile_error / test_failed / test_error / timeout` 原样映射；`test_error` 与 `test_failed` 严格分开（缺标签、缺 tests/labels、题库无该 id 都落 `test_error`，且缺测试/标签时**不调用 worker 池**）；逐条测试带 `name/label/status/panic`，失败带 panic；`durationMs = compileMs + (runMs ?? 0)`。
- **只读端点不泄露**：`routes.ts` 的 `PublicExercise` 未变（不含 `tests`/`labels`/`solution`），`routes.test.ts` 4 条通过；`labels` 类型由 `string` 改为 `Record<string,string>` 后，全仓无其它消费方（grep `\.labels` 只剩本张文件与测试）。
- **loader 解析**：`--tests--` 去 fence 原样保留（`extractFencedBlock` 不裁剪、不重缩进，与 `hiddenTests.ts` 的「测试代码原样进去」一致），`--labels--` 解析为映射并拒绝非映射/空标签/空映射；`solution` 仍是原始小节文本（留给 08）。
- **规格同步**：`docs/spec.md` §6.2 第 2/3 步的 `judge: compile` 两句与 ADR 0008 一致，且工单 Comments 偏离第 3 条点名了这次规格改动；执行器 README 同步。
- **G4 未提前实现**属工单显式声明的转出（09），不算缺失。
- **工单验收清单 8 条逐条核对全部成立**（审查者亲跑，WSL 原生盘）：
  - `pnpm --filter @code-learn/executor test` → 10 files / 100 passed，exit=0
  - `pnpm --filter @code-learn/server test` → 6 files / 77 passed，exit=0
  - `pnpm test` → 195 条全绿；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0
  - 逐条：#1 tests 全绿 → passed 且逐条带题库中文 Test Label；#2 compile 模式 tests null / `cargo build` / `#[cfg(test)]` 编不过仍 passed；#3 追加在末尾、行号不变（`src/main.rs:2:20`）；#4 只跑 `__hidden_tests`；#5 私有 `count_words` 可达；#6 loader 四条声明/内容不一致用例抛 `CurriculumLoadError`；#7 生产路径死循环 `timeout`；#8 fork/flood `timeout`、`truncated.stdout: true`、`/api/health` 200、另一学员 `passed` 带 Test Label。
- **工单 `## Comments` 的自证数字与实测一致**：`195 = executor 100 + server 77 + web 18`、`lint/typecheck/build` 退出码 0；「真容器用例 7 条均执行」属实。

## 复核清单（给下一轮）

- [ ] 标准 R-01：确认 `routes.test.ts` 有「`/api/exercises/:id` 不带 `tests`/`labels`/`solution` 键」的**键级**断言（不是子串 marker），且能红。
- [ ] 标准 R-02：确认 `.scratch/first-release/reviews/06-two-judging-modes-and-test-injection.md` 已按模板建立，含固定点 sha `a06815de…`、两轴子代理名与模型、本轴全部 R/J 项。
- [ ] 标准 R-03：逐条读工单验收行的验证语句，确认每条都能单独复制执行（带包名 filter），不需要靠 Comments 上下文猜。
- [ ] 规格 R-01：确认走「修」还是「转出」。若修，复跑上面两条新集成用例（能红）+ `pnpm --filter @code-learn/server test`；若转出，报告里写明目标工单号并附本轮两条探针输出。
- [ ] 判据项：按人批示回填处置（标准 J-01…J-04、规格 J-01、J-02）；若批「已修」则核对修改；其余只确认处置已回填。
- [ ] 回归面（改过的文件 + 直接引用方）：`pnpm --filter @code-learn/server test`、`pnpm --filter @code-learn/executor test`、`pnpm typecheck`、`pnpm build`、`pnpm lint`；`docs/spec.md` 被根 `README.md`、`packages/executor/README.md` 引用，需确认引用处没有因 §6.2 改写而语义脱节；`apps/server/src/app.ts`（`buildApp`）、`apps/server/src/run/route.ts`（`/api/run`）、`apps/web/src/components/FeedbackPanel.tsx`（消费 `tests[].label` 与 `diagnostics`）。

## 第 1 轮处置与回归（实现者，2026-12-15）

人 2026-12-15 的批示：规格轴 R-01 选 **C 转 07**；标准 J-01 接受、J-02 已修、J-03 接受、J-04 接受；规格 J-01 已修（最小：`Object.create(null)` + `Object.hasOwn`，缺标签仍落 `test_error`）、J-02 接受。只动了人批「已修」的判据项与必修项；其余判据项只回填处置，未改代码。

**修订摘要**

- **标准 R-01（已修）**：`routes.test.ts` 新增「GET /api/exercises/:id 的响应键只有白名单：解析后的 tests、labels、solution 都不出现」，用 `not.toHaveProperty` + `Object.keys` 白名单钉住解析后的新形态。
- **标准 R-02（已修）**：本审查报告按模板建立，含固定点、范围、两轴子代理名与模型、全部 R/J 项；工单 Comments 记录第 1 轮派出的两个审查子代理与报告路径。
- **标准 R-03（已修）**：工单验收清单 8 条逐条补上可独立复制的 `pnpm --filter @code-learn/server test` / `pnpm --filter @code-learn/executor test` 命令。
- **规格 R-01（转 07）**：`07-feedback-rendering.md` 验收清单新增「`judge: tests` 的编译诊断不得把注入的 Hidden Test 源码或注入模块行号泄露给学员……由工单 06 审查转出（R-01）」，并指向本报告的探针证据。本张不改运行时诊断过滤。
- **标准 J-02（已修）**：`docs/spec.md` §6.3 补「`judge: compile` 的 `cargo build` 沿用同一组编译阶段预算（30 s 墙钟 / 20 s CPU / 2 GiB），没有运行阶段。」
- **规格 J-01（已修，最小）**：`loader.ts` 的 `labels` 改为 `Object.create(null)` 存储；`realExecutor.ts` 用 `Object.hasOwn(labels, test.name)` 查标签。新增两条能红的用例（`__proto__` / `toString` / `constructor` 作为自己的标签保存；测试名是 `toString` 且没有自己的标签 → `test_error`）。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "exit=$?"        # exit=0；executor 100 + server 80 + web 18 = 198 条
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0（三个包）
```

关键输出：`loader.test.ts (24 tests)`、`realExecutor.test.ts (18 tests)`、`routes.test.ts (5 tests)`、`realExecutor.integration.test.ts (7 tests)` 全绿；真容器 7 条均执行（未跳过）。

## 第 2 轮复审（2026-12-15）

Status: in-review
固定点: a06815de4d3f81e53975b39a46561656874f067f（交付未提交，是工作树）
审查者: 标准轴 reviewer-standards-r2（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r2（workbuddy-own/minimax-m4）
审查范围: 第 1 轮全部 R/J 项的逐条闭环 + 回归面（`routes.test.ts`、`loader.ts`/`loader.test.ts`、`realExecutor.ts`/`realExecutor.test.ts`、`docs/spec.md` §6.3、工单 06/07 验收行、报告自身）
未纳入: 第 1 轮未纳入的 02–05 既有交付与 07–12 后续工单内容；07 的实现（本张只加转出验收行）

### 标准轴（reviewer-standards-r2）

- **标准 R-01 已修复核成立，关闭**：`routes.ts:30-39` 仍是逐字段白名单构造 `PublicExercise`；`routes.test.ts:121` 新增用例用 `not.toHaveProperty('tests'/'labels'/'solution')` 三条键级断言 + `Object.keys` 全键白名单，夹具覆盖了解析后的 Record 新形态；能红性静态推证成立（改回全量 `return exercise` 会多出三键）。亲跑 `pnpm --filter @code-learn/server test` → routes.test.ts 5 tests 全绿。
- **标准 R-02 已修复核成立，关闭**：报告文件已存在并按模板含固定点、范围、两轴子代理名与模型、必修/判据全表、已核对成立、复核清单、轮次记录。
- **标准 R-03 已修复核成立，关闭**：工单第 9–16 行 8 条验收每条都带可独立复制的 `pnpm --filter @code-learn/server test` / `pnpm --filter @code-learn/executor test` 与完整用例名（共 10 处 filter 引用）。
- **规格 R-01 转出有效，关闭**：`07-feedback-rendering.md:18` 确有验收行（含规范引用、状态归属决定权、指向本报告探针证据）；本张未改诊断过滤，与「转出不修」一致。
- **判据项处置**：标准 J-01 接受、J-02 已修（`docs/spec.md:322` 一句在位，证据成立）、J-03 接受、J-04 接受、规格 J-01 已修（`Object.create(null)` + `Object.hasOwn` 与两条新用例在位，实跑触发 `Hidden Test toString … 没有对应的 Test Label` 的 test_error 路径）、规格 J-02 接受——全部按人批示回填。
- **回归**：亲跑 `pnpm test` exit=0（executor 10 files / 100 passed，含 24 条真容器 driver 用例；server 6 files / 80 passed，含 integration 7 条真容器全跑；web 18 passed；合计 198）；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0。直接引用方（`app.ts`、`route.ts`、`routes.ts`、`FeedbackPanel`、README、`docs/spec.md`）核对无脱节。
- **新发现**：无新必修项；新增判据 **J-05**（见下表）。

### 规格轴（reviewer-spec-r2）

- **规格 R-01 转出有效，关闭**：07 工单第 18 行验收行同时承接「泄露」与「状态归属/可见诊断」两件事，探针输出保留在报告 `:30-46`；07 状态 `ready-for-agent`，验收行未勾是转出的正常形态。
- **规格 J-01 已修，复核成立并关闭**：`loader.ts:428` 用 `Object.create(null)`；`realExecutor.ts:176-180` 用 `Object.hasOwn`；两条新用例在位。**变异核对（WSL 副本，已还原）**：`realExecutor.ts:177` 改回 `labels?.[test.name]` → server 套件 `1 failed | 79 passed`，失败点是 `realExecutor.test.ts:246`（期望 `test_error`，得到 `test_failed`）；`loader.ts:428` 改回 `{}` → server 套件失败；还原后 `6 passed / 80 passed`。
- **规格 J-02 接受**：处置已回填，理由指向 `0001-first-release.md:78`「失败时附带 panic 文本（含期望值与实际值）」；按阶段 4 不重新裁决。
- **新发现**：无新增必修项，无新增判据项。
- **回归**：亲跑 `pnpm test` exit=0（executor 100 / server 80 / web 18）；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；直接引用方 `types.ts`→`routes.ts`/`route.ts`/`app.ts`/`loader.ts`/`realExecutor.ts`、`worker.ts`→`parseCompile.ts`/`driver.ts`、`app.ts`→`index.ts` 与各测试、`docs/spec.md`→两份 README、`FeedbackPanel.tsx` 契约未变，全部绿。

### 第 2 轮新发现

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-05 | 标准 | `.scratch/first-release/reviews/06-two-judging-modes-and-test-injection.md`「已核对成立」节的 server 数字 | 报告「已核对成立」节的 server 数字仍写 77（第 1 轮快照），与处置节 80 不一致；三个数字各自与实测一致（100/80/18，合计 198），这条**成立**，只是读者需自行推断是修订新增 3 条测试所致 | 在「已核对成立」节加一句「第 1 轮快照为 77，修订后 80（新增 3 条）」，或留给第 2 轮记录自然覆盖 | 已修 | 人 2026-12-15 批示已修：`已核对成立` 节已补「第 1 轮快照；修订后 80，新增 3 条测试」，报告前后数字一致（100/80/18 = 198）。 |

**两轴结论**：必修 **0** 项未关闭；第 1 轮全部必修项已关闭或有效转出；第 1 轮判据项处置均已回填且两条「已修」证据复核成立；第 2 轮新增判据 J-05 人批已修并回填证据（不阻塞）。回归全绿（executor 100 + server 80 + web 18 = 198；lint/typecheck/build exit=0；真容器用例全部执行）。

## 第 3 轮复审（2026-12-15）

Status: ready-for-human
固定点: a06815de4d3f81e53975b39a46561656874f067f（交付未提交，是工作树）
审查者: 标准轴 reviewer-standards-r3（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r3（workbuddy-own/minimax-m4）
审查范围: 第 2 轮新增判据 J-05 的「已修」证据复核 + 回归面（第 2 轮后只有报告/工单文本改动）
未纳入: 第 1 轮未纳入的 02–05 既有交付与 07–12 后续工单内容；07 的实现（本张只加转出验收行）

### 标准轴（reviewer-standards-r3）

- **J-05 已修复核成立，关闭**：报告「已核对成立」节 server 数字现为「77（第 1 轮快照；修订后 80，新增 3 条测试）」，与处置节、工单 Comments 的「executor 100 + server 80 + web 18 = 198」一致；算术自洽（routes.test.ts +1、loader.test.ts +1、realExecutor.test.ts +1）。亲跑 `pnpm --filter @code-learn/server test` → 6 files / 80 passed，exit=0（integration 7 条真容器全跑、未跳过）。
- **回归**：自第 2 轮后只有报告/工单文本改动，无代码改动；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；`docs/spec.md:322`（标准 J-02 已修句）与 `07-feedback-rendering.md:18`（规格 R-01 转出验收行）仍在位。
- **全部 ID 闭环**：第 1/2 轮所有 R/J 项均已关闭、已修或有效转出；无未处置项。新发现：无。

### 规格轴（reviewer-spec-r3）

- **J-05 已修，复核成立，关闭**：报告 `:63` 明确说明 77 是第 1 轮快照、修订后 80（新增 3 条）；历史 77/195 保留在对应快照语境，当前 198 与实测一致。亲跑 `pnpm --filter @code-learn/server test` → 6 files / 80 passed（integration 7 条真容器全跑）；`pnpm test` → executor 100 + server 80 + web 18 = 198，exit=0。
- **回归**：第 2 轮后无实现、测试或规格正文改动；`pnpm lint` / `pnpm typecheck` / `pnpm build` 均 exit=0；07:18 转出验收行仍在。
- **全部 ID 闭环**：标准 R-01/R-02/R-03、规格 R-01（转 07）、标准 J-01…J-05、规格 J-01/J-02 全部有处置或已关闭；无未处置判据项。新发现：无。

**两轴结论**：必修 **0** 项；判据 **7** 项（第 1 轮 6 项 + 第 2 轮 J-05）全部有处置，未处置 0 项。交付判据满足，`Status` 由实现者按两轴结论代填为 `ready-for-human`。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | reviewer-standards-r1 / reviewer-spec-r1 | 4（标准 R-01、R-02、R-03；规格 R-01） | 6（标准 J-01…J-04；规格 J-01、J-02） | 不通过 |
| 2 | 2026-12-15 | reviewer-standards-r2 / reviewer-spec-r2 | 0 | 新增 1（标准 J-05，人批已修） | 通过（必修清零） |
| 3 | 2026-12-15 | reviewer-standards-r3 / reviewer-spec-r3 | 0 | 0（J-05 已修复核成立） | 通过 |
