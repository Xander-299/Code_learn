# 02b-parsing-seam 审查报告（第 1 轮）

Status: ready-for-human
固定点: `75832eafd6ee614ed83c317df8854ffa27491e0e`（HEAD；本次交付**未提交**，是工作树）
审查日期: 2026-12-15
审查范围: 新增 `packages/executor/**`；新增夹具 `fixtures/executor/{tests-killed.cargo-test.txt,tests-corrupt.cargo-test.txt,compile-truncated.cargo-test-no-run.jsonl}` 与 `fixtures/executor/README.md` 的改动；`pnpm-workspace.yaml`、`eslint.config.js`、`pnpm-lock.yaml`、`docs/file-layout.md` 的一行、`README.md` 的一行；工单本身（验收清单与 `## Comments`）
未纳入: `apps/**` 的既有代码、02a 的交付与其它工单、`.scratch/executor-contract/spec.md`（只读引用，不作为本张的交付物）

结论: 最终通过 —— 第 1 轮曾不通过（必修 2、判据 12）；经第 2–6 轮修复与复审，当前必修 0 项，全部判据均有处置，第 6 轮新发现 0 项

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是「看起来不对但需要判断」，不阻塞交付，但每一条都要有处置。
> 流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。
> 规格轴的结论是**通过**（必修 0 项）；不通过由标准轴的两条必修决定。

## 开工前读这些

1. `AGENTS.md`、`GLOSSARY.md`、本工单，以及规格 `.scratch/executor-contract/spec.md` 里 02b 那行所指的两节：**「测试结果的解析」**、Testing Decisions 的**「解析缝」**。引到的 ADR：0005（钉版本）、0006（追加注入）。§5.2 只看响应形状与 `status` 取值。
2. 把工单 `Status:` 改回 `claimed` 再动手。
3. 只修下面**必修**两项。判据项不要顺手改——处置由人定，混进同一批 diff 会让这一轮「为什么变」说不清。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 标准 | `.scratch/first-release/issues/02b-parsing-seam.md:17` | 验收清单第 7 条把耗时与断言条数回填进了判据：「`pnpm --filter @code-learn/executor test` **25 条断言 196 ms 跑完**」。`docs/agents/code-review-loop.md:118`：「**数字不进验收清单。** 耗时、镜像大小、哈希写进 `## Comments`，验收清单只留判据（「版本是钉死的那个」「断网能编译并运行」）。判据一旦被回填成实现输出，验收就变成了自述。」（`196 ms` 已原样出现在同文件 `## Comments` 的「怎么验证的」里，清单这条属于重复回填。） | 该条只留判据：「executor 的全部测试只读 `fixtures/executor/`，不 spawn 容器、不调真编译器，因此 CI 可跑」。`25 条` / `196 ms` 只留在 `## Comments`。 | `grep -n '196 ms\|25 条' .scratch/first-release/issues/02b-parsing-seam.md` 的全部命中都落在 `## Comments` 之后；清单区（`:11-18`）不再出现耗时数字 | 已修 | `Select-String -Path .scratch/first-release/issues/02b-parsing-seam.md -Pattern '196 ms\|25 条\|25 passed'` 只命中 `:46`（Comments 里贴的测试输出）与 `:60`（红测记录）；清单区 `:11-18` 无数字；`:17` 改为「测试只读 `fixtures/executor/` 下的文件，因此在没有容器的 CI 里也跑得动。跑出来的条数与耗时见 `## Comments`」 |
| R-02 | 标准 | `.scratch/first-release/issues/02b-parsing-seam.md:27`；`packages/executor/src/feedback.ts:1`、`:7`、`:9` | 自述声称「数据形状（`src/feedback.ts`）**对齐 `docs/spec.md` §5.2** … 没有新造字段」，但 §5.2 的响应体只有单个 `"durationMs": 812`（`docs/spec.md:225`），本包给的是 `compileMs` 与 `runMs`；§5.2 的 `tests` 条目还带 `label`（`docs/spec.md:221`），本包的 `TestResult` 没有。`docs/agents/code-review-loop.md:95` 要求「工单 `## Comments` 点名了**偏离规格/字面的地方**及理由」；`:117` 要求「区分声称与核对」；`docs/file-layout.md:41` 又规定技术参考「只有这一份；**改协议和数据结构先改它**」。这里既没改 §5.2，也没把这两处写进偏离清单，而是声称对齐。 | 选 (a)：把「`compileMs` / `runMs` 是执行器内部的分段耗时（规格 `.scratch/executor-contract/spec.md` 的响应行要的就是这两个），`durationMs` 由 03 在 API 层合成；`label` 由 06 从题库附上」写成偏离清单的一条；并把 `feedback.ts:1` 的「以 `docs/spec.md` §5.2 为准」改成指向**执行器契约的响应行**，把 §5.2 说成「API 层的最终形状」。不改 `docs/spec.md`——本张没有改变协议，只是不把两个层次的字段混成一个。 | `grep -n 'compileMs\|runMs\|durationMs\|label' docs/spec.md packages/executor/src/feedback.ts packages/executor/README.md` 后，两侧的字段集不再被声称相等；工单偏离清单里出现点名这两处的一行；`feedback.ts` 头注不再声称以 §5.2 为准 | 已修 | `packages/executor/src/feedback.ts:1-14` 头注改为「字段以**执行器契约的响应行**为准；§5.2 是学员最终看到的那一层」，并写明 `durationMs` 归 03、`label` 归 06、`panic` 与契约示例行的 `message` 冲突时取 §5.2 的写法；`packages/executor/README.md:9` 与新增的「两层不是一层」一段同步；工单 `## Comments` 的「做了什么」第 2 条不再声称对齐 §5.2，偏离清单新增第 7 条点名三处差异。`docs/spec.md` 未改（本张没改协议） |

## 判据项

标准轴（J-01–J-06）与规格轴（J-07–J-12）各自独立编号，处置由人定。

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `fixtures/executor/README.md:34-46`；`fixtures/executor/record.sh` | 三份派生夹具只由 README 的散文描述（「前三行」「第 4 行只留半行」「第 1 行原样 + 截断前缀」），`record.sh` 里查不到任何派生分支（`grep -n 'killed\|corrupt\|truncated' record.sh` 零命中）。`docs/file-layout.md:36` 要求夹具目录的 README 写「重录方式」，`code-review-loop.md:116` 要求「可复跑的才算证据」——现在复跑这三份得靠手抄，截断点也无法逐字节复现。 | 把三条派生命令（`head -3`、去掉行尾 ` ok`、`cut` 到第 66 字节）写成 `record.sh` 的 `derive` 分支，或在 README 里贴成可直接粘贴的命令块 | 待处置 | |
| J-02 | 标准 | `packages/executor/src/parseLibtest.test.ts:107-118`；守卫在 `src/parseLibtest.ts:127-129` | 测试名叫「出现被忽略的测试 → test_error：隐藏测试不该带 `#[ignore]`」，实际断言的是 `errorReason` 含「不是 libtest 的任何一种行」——`test a ... ignored` 先被逐条行正则拦下，根本没走到 `ignored/measured` 守卫。删掉那两条守卫这条测试照样绿：声称覆盖的分支未被覆盖（`code-review-loop.md:119`「断言必须能红」）。 | 要么改成断言守卫的原因（用「逐条行都对、只在汇总行的 `ignored` 上不一致」的输入），要么把测试名改成它真正验证的东西，并另补一条覆盖守卫的测试 | 待处置 | |
| J-03 | 标准 | `src/parseCompile.ts:171-177`、`src/parseLibtest.ts:180-186`；三个测试文件 `:9-16` / `:11-21` | 重复：`excerpt` 与 `failed` 在两个解析器里逐字相同；`readFixture`、`capture`/`captureFixture` 在三个测试文件里各抄一份。坏味道基线里的「重复」，也是改一处漏一处的入口（`excerpt` 的 120 字上限、`failed` 的空 `tests` 约定靠人记）。 | 抽到包内一个 `src/testSupport.ts`（测试用）与一个共享的文本辅助（`excerpt`）；属于本包内整理，不跨包 | 待处置 | |
| J-04 | 标准 | `src/parseLibtest.ts:38-174` | `parseRunOutput` 一个函数 135 行、`while` 里五个分支加结尾六段交叉校验，缩进最深四层。坏味道基线里的「过长函数」；新加一种行要在一个巨函数里挤。 | 按「扫行 → 事件」与「校验：数目 / 汇总 / 名单 / 退出码」拆成两个小函数，不改判定结果 | 待处置 | |
| J-05 | 标准 | `src/parseLibtest.ts:167-173`（配合 `:83` 的 `panicText.set`） | 错误吞掉：`panicText` 里多出来的段（名字没有对应测试行，或对应的是一条 `ok` 的测试）谁都不取用，静默消失。这与 `packages/executor/README.md:22` 的承诺（「汇总行与逐条行对不上…全都落成 `test_error`」）方向相反：一个 `---- ghost stdout ----` 段会被无声丢掉，其余交叉校验一条都不会红。 | 收尾时断言 `panicText` 的键集合 ⊆ 失败测试名集合，多出来就 `test_error`，并补一条带 `---- ghost stdout ----` 的输入断言 | 待处置 | |
| J-06 | 标准 | `fixtures/executor/README.md:44` | 故事与文件不符：README 把 `compile-truncated` 解释成「输出被 **256 KiB** 上限切断」，但这份文件只有 2158 字节（原 `compile-error` 2681 字节），离 256 KiB 差两个数量级；截断点落在第 2 行第 66 个字符。 | 把因果改成「截断类事故的一般形状，此处手工截在第二行第 66 字符」，或补一句「256 KiB 是 §6.3 的上限，这份夹具只演示形状」 | 待处置 | |
| J-07 | 规格 | `src/feedback.ts:2-15`、`:39-44`；`packages/executor/README.md:9` | 与 R-02 同源：类型头注与包 README 称对齐 §5.2，实现却用 `compileMs`/`runMs` 取代 `durationMs`、`TestResult` 没有 `label`；而执行器契约又要 `compileMs`/`runMs`，且失败文本字段写作 `message`（§5.2 为 `panic`）。两份规格对同一份 Feedback 的说法不一致，当前实现是两边的混合。 | 明确以哪份为执行器内部 Feedback 的规范；若按执行器契约，就把「对齐 §5.2」改成「`durationMs` 由 03 补、`label` 由 06 补」，并统一 `message`/`panic`（见下条） | 待处置 | |
| J-08 | 规格 | `fixtures/executor/README.md:22-28`；`src/parseCompile.test.ts:81-88`；`src/buildFeedback.test.ts:23` | 仓库里没有一次**成功**的 `cargo test --no-run --message-format=json` 真输出；`parseCompile` 的 `ok` 分支只用合成事件验证，全绿 Feedback 测试直接写死 `{status:'ok'}`。解析缝宣称「吃的是录下来的真输出」，但「编译成功 → 通过」在 cargo JSON 这一半没有录制输入。 | 用 `record.sh` 补一份成功编译样例（至少含 `compiler-artifact` + `build-finished success:true`）喂给 `parseCompile`；否则这条路径的形状错误只能等协议缝暴露 | 待处置 | |
| J-09 | 规格 | `src/parseCompile.ts:124-139`；`src/parseCompile.test.ts:40-50` | 验收写「每条 **Diagnostic** 同时带级别、错误码、行列与编译器原文」，但 `readDiagnostic` 允许 `code: null` 与 `spans: []`，测试只覆盖真录样例里那一条带 `E0308` 与两个 span 的诊断。rustc 真会发出无错误码、无 span 的 error（链接失败等），当前会照样进 `diagnostics`。 | 明确归属：要么与 `failure-note` 一样不算 **Diagnostic**，要么保留并在测试/README 里声明「允许无位置」——别让「每条都有错误码与行列」只停留在验收文字上 | 待处置 | |
| J-10 | 规格 | `src/parseLibtest.ts:76-84`、`:176-178` | panic 段体遇到任意一行恰好是 `failures:`、`---- … stdout ----` 或汇总行就提前结束。失败测试的捕获输出（学员 `println!`）会原样打印在 panic 段里；只要其中有一行 `failures:`，后续 panic 行就会被当成顶层行，整次运行落成 `test_error`——把学员的断言失败判成平台出错。 | 按 libtest 整体结构识别段边界（例如记录 `failures:` 出现次数，只在收完所有段后的失败名单前后收束），并补一条「失败测试输出含 `failures:` 行」的测试固定预期 | 待处置 | |
| J-11 | 规格 | `fixtures/executor/README.md:76` | 「这里故意没有的」仍写「**超时与截断的样例**」，而同文件 `:44` 新增的 `compile-truncated` 正是「输出被切断」的形状；括注只说「不是超时样例」，没消解前后矛盾。 | 改成「没有 02e 的字节上限执行与超时样例；`compile-truncated` 只是解析事故形状」，与上方表格一致 | 待处置 | |
| J-12 | 规格 | `src/parseLibtest.test.ts:63-68`；工单 `:14` | 验收写「四份输入…每条都断言 `status === 'test_error'` 且 `tests` 为空」，但 `signalCode: SIGKILL` 这条只断言了状态与 `errorReason`；`buildFeedback.test.ts:142-156` 也没断言 `tests === []`。行为本身正确（`failed()` 返回空数组），是验收证据的声称过头。 | 在 SIGKILL 用例与 buildFeedback 的 `test_error` 用例补 `expect(...tests).toEqual([])`，或把工单那句改成与实际断言一致 | 待处置 | |

> 这 12 条的处置见文末「判据项处置（2026-12-15，人批后落地）」；上表「待处置」按第 1 轮原样保留。

## 已核对成立（下一轮不要重做）

- **验收 1 / 2 / 3 / 5 的判据成立** —— 两条轴各自逐条比对真录样例：`compile-error` 第 1 条诊断 `level=error`、`code=E0308`、spans `6:5–6:16`（主）与 `5:16–5:19`（次），第 2 条是 `failure-note`（有意丢弃），第 3 条 `build-finished success:false`；`tests-failed` 的 panic 只挂在 `__hidden_tests::doubles_negative_numbers`，通过的那条没有 `panic`。
- **三份派生夹具确实是「真输出 + 只弄坏一处」** —— `compile-truncated` 第 1 行与 `compile-error` 第 1 行逐字节相同（2091 字符），第 2 行是原 `failure-note` 行的前 66 字节；`tests-killed` = `tests-all-green` 前三行；`tests-corrupt` 第 4 行 = all-green 第 4 行去掉行尾 ` ok`；三份均 LF、无 BOM。
- **`test_error` / `test_failed` 的分界守住了** —— 编译侧以 `build-finished.success` 为准并交叉核对退出码与 error 级诊断；运行侧交叉核对 `running N tests`、逐条行、失败名单、汇总行与退出码；`test_failed` 只在拿到完整结构且确有 FAILED 时出现。
- **没有越界** —— 包内无注入、模块名、预算、超时、截断执行、**Test Label**、题库；`PhaseCapture` 只有 stdout / exitCode / signalCode；`running 0 tests → passed` 与 `Feedback.stdout` 归属两处留给 02d/07，与工单自述一致。
- **落点、命名、接线都对** —— `packages/executor`（`@code-learn/executor`）、`src/*.test.ts` 与被测代码同层、camelCase；`pnpm-workspace.yaml:3`、lockfile 新 importer（`:259-273`）、`package.json` 的四个 devDependency 三者一致；`eslint.config.js` 扩到 `packages/**/*.ts`；`docs/file-layout.md:33` 与 `README.md:50` 两处同步动作都做了。
- **术语** —— `packages/executor` 与夹具 README 里 GLOSSARY `_Avoid_` 词零命中（`报错 / 错误信息 / 测试用例 / 题目 / 案例 / 评分 / 答案 / 试运行`），`result` 只出现在 libtest 原文与正则里。
- **演示命令真的能跑** —— 审查者在 WSL 原生盘实跑 `pnpm --filter @code-learn/executor demo compile|run …`，分别得到 `compile_error` 与 `test_failed`（带 panic），退出码 0。

## 复核清单（给下一轮）

- [ ] R-01：`grep -n '196 ms\|25 条'` 只命中 `## Comments` 之后
- [ ] R-02：`feedback.ts` 头注不再声称以 §5.2 为准；工单偏离清单新增那条
- [ ] 回归：`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 四条 exit 0；`pnpm --filter @code-learn/executor test` 全绿；两条 `demo` 命令输出不变

## 轮次记录

| 轮 | 日期 | 必修 | 判据 | 结论 |
|---|---|---|---|---|
| 1 | 2026-12-15 | 2（R-01、R-02，均标准轴） | 12（标准 6 + 规格 6） | 不通过 |
| 2 | 2026-12-15 | 0 | 4（J-09 退回 + N-01～N-03） | 通过 |
| 3 | 2026-12-15 | 0 | 3（J-09 再退回 + N-04、N-05） | 通过 |
| 4 | 2026-12-15 | — | 见文末「第 4 轮处置」（措辞级，改完未再送审） | 待下一轮 |
| 5 | 2026-12-16 | 0 | 2（标准 J-01、规格 J-01，均人批已修） | 通过（第 4 轮处置复核成立） |
| 6 | 2026-12-16 | 0 | 0 | 通过（第 5 轮两项已修复核成立） |

## 第 2 轮修复记录（实现者回填，2026-12-15）

必修 **R-01、R-02** 修完以后，判据项按人 2026-12-15 的批注一并落地（「现在修这三条 + 其余按下面建议处置」），12 条全部有处置，逐条证据见文末「判据项处置」。固定点未变（交付仍是工作树）。

**R-01 — 已修。** 验收清单第 7 条只留判据：「`packages/executor` 里没有任何 `child_process` / `spawn`，测试只读 `fixtures/executor/` 下的文件，因此在没有容器的 CI 里也跑得动」，末尾改成「跑出来的条数与耗时见 `## Comments`」。

证据（第 3 轮复核时的当前状态）：

```
Select-String -Path .scratch/first-release/issues/02b-parsing-seam.md -Pattern '196 ms|25 条'
（零命中——原来的回填数字已被替换）

Select-String … -Pattern '31 passed|198ms|42 条'
:46   Tests  31 passed (31)
:47   Duration  198ms
:58   四条均 exit=0；pnpm test 合计 42 条通过…
:77   …改回后 31 passed。
```

四条命中全部落在 `:20` 的 `## Comments` 之后；清单区 `:11-18` 只剩判据（`:17` 末尾是「跑出来的条数与耗时见 `## Comments`」）。

**R-02 — 已修（按建议走 (a)，不改 `docs/spec.md`）。**

- `packages/executor/src/feedback.ts` 头注不再声称「以 §5.2 为准」，改为：字段以**执行器契约的响应行**为准；`compileMs` / `runMs` 是分段耗时、`durationMs` 由 03 在 API 层合成；**Test Label** 由 06 附上；§5.2 是学员最终看到的那一层；并点名 `panic`（§5.2）与契约示例行的 `message` 冲突时取哪个。
- `packages/executor/README.md` 的表格行与新增「两层不是一层」一段同步了这个说法。
- 工单 `## Comments`：「做了什么」第 2 条改为「字段以执行器契约的响应行为准；与 §5.2 的差异见偏离清单第 7 条」；偏离清单新增第 7 条，把 (a) 分段耗时、(b) 没有 `label`、(c) `panic` 与 `message` 的命名冲突三处逐条点名。

证据（改动后逐条 grep 过）：

```
grep -n 'compileMs|runMs|durationMs' packages/executor/src/feedback.ts
:5   …头注：`compileMs` / `runMs` 是**分段耗时**，API 层那个 `durationMs` 由 03 合成
:9   …那一层的 `durationMs`、`label`、`sampleSolution` 都不是执行器能知道的
:19  compileMs: number
:21  runMs: number | null

grep -n '§5.2' .scratch/first-release/issues/02b-parsing-seam.md
:27  …字段以**执行器契约的响应行**为准；与 `docs/spec.md` §5.2 的差异见下面偏离清单第 7 条
:104 …契约（§5.2、executor-contract 的响应行）都没有 errorReason 这个字段
:108 …偏离清单第 7 条：分段耗时 / label / panic 与 message 三处
:113 …「`cargo test` 的 stdout 与学员程序的标准输出是两个东西」（发现但没动的第 2 条）
```

即：`feedback.ts` 头注里剩下的 §5.2 提法都是在**说明层次差异**，没有一处再声称「对齐 §5.2」。

**回归**（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）：

```
pnpm lint      → exit 0
pnpm typecheck → packages/executor、apps/server、apps/web 三个 Done
pnpm test      → executor 25 passed / server 2 passed / web 9 passed
pnpm build     → 三个包 Done
pnpm --filter @code-learn/executor demo run ../../fixtures/executor/tests-failed.cargo-test.txt
               → "status": "test_failed"（输出形状不变）
```

## 判据项的处置建议（实现者提，供人裁决；未改任何一条）

按 `code-review-loop.md` 的「终止与升级」，判据项不阻塞交付，但每一条都要有处置。以下只是建议：

- **建议现在修**：**J-08**（补一份真录的「编译成功」cargo JSON 样例——`parseCompile` 的 `ok` 分支目前只对着合成事件验证，这是解析缝唯一没有真输出兜着的路径）、**J-10**（panic 段里出现一行 `failures:` 时会把学员的断言失败判成平台出错）、**J-05**（未被取用的 `---- ghost stdout ----` 段会静默消失，与包 README 的承诺相反）。这三条都是「分类错」风险，0 成攻击面，但要动解析器与夹具。
- **建议接受（理由）**：**J-03**（重复的 `excerpt` / `failed` / 测试辅助）——只有两个调用点、各十行，抽公共模块等于为一个还没出现的第三个调用点提前抽象；02c 加驱动层时若真出现第三处再抽。**J-04**（`parseRunOutput` 135 行）——拆分不改判定结果，收益在可读性；本张刚过一轮审查，此时大改会让 diff 归因变差，留给 02c 真加「运行阶段」调用时一起动。**J-09**（允许无 code / 无 span 的诊断）——保留更宽的形状是**有意**的：rustc 的链接失败就是这种，丢掉它等于让学员看不到失败原因；验收那句「每条都带错误码与行列」应按「真录样例里那条」读，不必改代码。
- **建议顺手修（很便宜）**：**J-01**（把三条派生命令写进 `record.sh` 或 README 的可粘贴命令块）、**J-11**（夹具 README 里「没有截断样例」那句改为与新增表一致）、**J-02**（测试名改成它真正验证的东西，或补一条覆盖 `ignored/measured` 守卫的输入）、**J-12**（两处补 `expect(tests).toEqual([])`）、**J-06**（`compile-truncated` 的因果改成「形状演示」）、**J-07**（与 R-02 同源，已随 R-02 落地——若判据项也要写处置，这条写「已修」即可）。

## 判据项处置（2026-12-15，人批后落地）

人的批注：选项「现在修这三条（推荐）」——即 J-08 / J-10 / J-05 现在修，其余按上面「判据项的处置建议」处置。下表是落地结果：**11 条已修、1 条接受**（J-03）。其中 J-09 第一版写的是「接受」，第 2 轮复核**退回**（理由见下），现已按复核意见改判为「已修」。

| ID | 处置 | 证据 |
|---|---|---|
| J-08 | **已修**（人指定的三条之一） | 新录一份真输出 `fixtures/executor/tests-all-green.cargo-test-no-run.jsonl`（595 字节，2 行：`compiler-artifact` + `build-finished success:true`）；`record.sh` 第 4 段录它并断言 `"success":true` 与 `"reason":"compiler-artifact"`；`parseCompile.test.ts` 新增一条用例直读这份文件，断言 `ok` 且 `diagnostics` 为空，并先断言样例里真有那两种事件（否则该用例会退化成「空流也算成功」） |
| J-10 | **已修**（人指定的三条之一） | `parseRunOutput` 改成**按骨架读**：汇总行在最后、失败名单紧贴汇总行、段标题只在名单之外；段体里出现 `failures:` 不再当边界。新增用例「学员的输出里出现一行 failures: 时，仍然认得清段体边界」——输入里段体含 `failures:` 与四格缩进的行，断言 `test_failed` 且 panic 文本含那几行 |
| J-05 | **已修**（人指定的三条之一） | `judge` 现在同时核对三处：失败名单 ⊆ 失败测试名、失败测试名 ⊆ 失败名单、`---- 名字 ----` 段 ⊆ 失败测试名。新增两条用例：失败名单里多出 `ghost`、以及段标题挂在一条通过的测试 `a` 上，都断言 `test_error` |
| J-01 | **已修** | 三条派生命令进了 `record.sh` 第 5 段（`head -3` / `awk` 去行尾 ` ok` / `head -1` + `cut -c1-66`），重录时一起重新派生；`fixtures/executor/README.md` 的派生一节改成指向它。重录后 `tests-killed` 与 `compile-truncated` 的字节内容随之变了（派生成了唯一来源），`tests-corrupt` 少了一个行尾空格 |
| J-02 | **已修** | 原用例拆成两条：一条用「逐条行都对、只在汇总行 `ignored` 上不一致」的输入断言「被忽略」守卫；另一条用 `test a ... ignored` 断言「不是逐条测试行」。两条各自能红（红测见下） |
| J-04 | **已修**（随 J-10 落地） | `parseRunOutput` 由 135 行拆成 6 个函数：`lastMeaningfulLine` / `findFailureList` / `findSectionHeader` / `parseTestLines` / `readPanicSections` / `judge`，主函数只剩「定骨架 + 派发 + 汇总」 |
| J-06 | **已修** | `fixtures/executor/README.md` 的派生一节改成「只演示**形状**，截断点在第 2 行第 66 个字符；§6.3 的 256 KiB 上限是 02e 的执行结果」 |
| J-11 | **已修** | 「这里故意没有的」那条改为「**超时与字节上限的实测样例**：那是 02e 的事；`compile-truncated` 只演示形状，不是 256 KiB 的实测，也不是超时」 |
| J-12 | **已修** | `parseLibtest.test.ts` 的 SIGKILL 用例与 `buildFeedback.test.ts` 的 `test_error` 用例都补了 `expect(...tests).toEqual([])` |
| J-03 | **接受** | 只有两个调用点、各十来行；这一轮已经有大幅改写，再抽公共模块等于为「还没出现的第三处」提前抽象。02c 加驱动层时若真出现第三处再抽——写进工单「发现但没动的」第 4 条 |
| J-09 | **已修**（第 2 轮复核把「接受」退回后改判） | 退回的理由成立：原来一边用 GLOSSARY 的「指向具体位置」把 `failure-note` 丢掉、一边又说「无位置的诊断保留」，同一条定义两种用法。现在判据写成一句话：**判据是「是不是针对这段代码的诊断」，不是「有没有 span」**——`failure-note` 不算（它说的是这条错误本身），链接失败这类留（它说的就是这段程序）。落地三件事：① `parseCompile.ts` 的注释改成这套判据；② `packages/executor/README.md` 新增一段「`Diagnostic` 允许没有行列」；③ 新用例 `linking with cc failed`（`code: null`、`spans: []`）断言仍然进 `diagnostics`；④ 工单偏离清单新增第 8 条，点名这条偏离了 GLOSSARY 的字面，并说明取舍 |
| J-07 | **已修**（与 R-02 同源） | 见上文 R-02 的证据；`feedback.ts` 与包 README 不再声称「对齐 §5.2」，工单偏离清单第 7 条点名三处差异 |

**这一轮的回归**：`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 四条 `exit=0`；`pnpm test` 合计 **41 条通过**（executor 30 / server 2 / web 9）；`sh fixtures/executor/record.sh` `exit=0`（四份真输出 + 三份派生，逐段 `ok`）。

## 第 2 轮复核（审查者，2026-12-15）

结论：**通过** —— 必修 0 项，判据 4 项（1 条退回 + 3 条新）。

| ID | 声明 | 复核结论 | 依据（审查者亲核） |
|---|---|---|---|
| R-01 | 已修 | 已关闭 | 数字只出现在 `## Comments`（`:46`/`:47`/`:58`/`:77`），清单区只剩判据；`196 ms`/`25 条` 已从文件里消失 |
| R-02 | 已修 | 已关闭 | `feedback.ts:1-13` 以执行器契约的响应行为准、点明 `durationMs`/`label`/`panic` 三处；`README.md:9`、`:18` 同步；工单偏离清单第 7 条；`docs/spec.md` 未被改 |
| J-01 | 已修 | 已关闭 | 三条派生命令原样跑到 `/tmp` 后 `cmp` 仓库三份 **byte-identical**；整套 `record.sh` 重录后 7 份夹具全 `SAME` |
| J-02 | 已修 | 已关闭 | 两条用例分别命中「被忽略」守卫与「不是逐条测试行」，删任一侧该条会红 |
| J-03 | 接受 | 已关闭 | 仓库没有强制 DRY 的规则；「两个调用点、不为不存在的第三处提前抽象」站得住，且已写进工单「发现但没动」第 4 条 |
| J-04 | 已修 | 已关闭 | `parseRunOutput` 现 54 行，拆成 6 个函数；30 条测试全绿、`demo` 输出不变 |
| J-05 | 已修 | 已关闭 | 三向交叉（名单↔失败名、段名⊆失败名、失败名⊆段名）+ 两条新用例；删掉守卫会红 |
| J-06 | 已修 | 已关闭 | README 改成「只演示形状，截断点在第 2 行第 66 字符」，与 `docs/spec.md:285` 的 256 KiB 因果分开 |
| J-07 | 已修 | 已关闭 | 与 R-02 同源；`grep §5.2` 每处都只在说明层次差异 |
| J-08 | 已修 | 已关闭 | 新夹具 595 B / 2 行（`compiler-artifact` + `build-finished success:true`），容器内重录后 `cmp` SAME |
| J-09 | 接受 | **退回** | 同一个 GLOSSARY 定义被两种用法：一边丢 `failure-note`、一边留无位置诊断；且「允许无位置」当时只写在工单一句话里，README/测试没有声明 |
| J-10 | 已修 | 已关闭 | 骨架化解析后段体只在 `PANIC_HEADER` 处切段；同形输入复跑得 `test_failed` |
| J-11 | 已修 | 已关闭 | README「故意没有的」那条与派生表不再矛盾 |
| J-12 | 已修 | 已关闭 | 两处补了 `expect(...tests).toEqual([])`；工单 `:14` 的措辞偏松但不影响验收 |

### 第 2 轮新发现

| ID | 位置 | 问题 | 级别 |
|---|---|---|---|
| N-01 | `parseLibtest.ts:32-35`（头注）与 `:178-185` | 头注声称 `failures:` 与 `---- … ----` 两种都已解决，实际只解决了前者：段体里放一行 `---- results stdout ----` 仍会落 `test_error`，正是 J-10 要消灭的那个误判类 | 判据 |
| N-02 | `packages/executor/README.md:22` | 「**三份**真输出对应三种真结局」与 J-08 落地后的实际不符：现在是四份真输出 | 判据 |
| N-03 | 本报告 `:132` 与 R-01 证据块 | ①「9 条已修、3 条接受」数错（实为 10 修 2 接受）；② R-01 的证据块引用已被替换的 `25 passed` / `196 ms`，无法复现 | 判据 |

### 第 2 轮回归面（审查者亲测）

`pnpm lint` / `pnpm typecheck` / `pnpm test`（executor 30 + server 2 + web 9）/ `pnpm build` 全部 `exit=0`；`demo run` 输出与工单 `## Comments` 一致；`sh fixtures/executor/record.sh` 重录后 7 份夹具与仓库副本 `cmp` 全 SAME；`fixtures/executor/README.md` ↔ 表格 ↔ `record.sh` 断言 ↔ 实跑退出码（101/0/101/0）四者一致。

## 第 3 轮处置（实现者，2026-12-15）

四条判据全部落地，无新增必修。

| ID | 处置 | 证据 |
|---|---|---|
| J-09（退回） | **已修** | 判据统一成「是不是针对这段代码的诊断」；`parseCompile.ts` 注释改写、包 README 新增「`Diagnostic` 允许没有行列」一段、新用例 `linking with cc failed`（`code: null`、`spans: []` 仍保留）、工单偏离清单第 8 条点名这条偏离 GLOSSARY 字面及取舍 |
| N-01 | **已修** | `readPanicSections` 现在只在**名字属于失败测试**的 `---- X stdout ----` 行切段，其余 `---- … ----` 一律当段体内容；新增/改写两条用例：段体含 `failures:`（原 J-10 用例）与段体含 `---- a stdout ----`（N-01 用例），都断言 `test_failed` 且 panic 文本里能看到那几行。名字对不上的真段改由失败名单校验兜住（`失败名单里的 X 没有对应的失败测试行`） |
| N-02 | **已修** | `packages/executor/README.md:22` 改成「**四份**真输出覆盖三种真结局：编译失败 → `compile_error`、编译成功 → `passed`、测试失败 → `test_failed`，另有三份派生事故形状对应 `test_error`」 |
| N-03 | **已修** | 本报告 `:132` 的计数改为「11 条已修、1 条接受」并写明 J-09 是复核退回后改判；R-01 的证据块换成当前有效命令（`'196 ms|25 条'` 零命中 + `'31 passed|198ms|42 条'` 四条命中都在 `## Comments` 之后） |

**第 3 轮回归**：`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 四条 `exit=0`；`pnpm test` 合计 **42 条通过**（executor 31 / server 2 / web 9）；红测重跑一次：把 `status: test[2] === 'ok' ? 'passed' : 'failed'` 改成恒 `'passed'` → **6 failed / 25 passed**，改回 → 31 passed。

## 第 3 轮复核（审查者，2026-12-15）

结论：**通过** —— 必修 0 项，判据 3 项（J-09 再次退回 + 新发现 N-04、N-05）。

| ID | 复核结论 | 依据（审查者亲核） |
|---|---|---|
| J-09 | **退回** | 共识已落到 `parseCompile.ts:62-67`、包 README`:28`、用例 `parseCompile.test.ts:119-141`（`linking with cc failed` 仍保留）、工单偏离第 8 条；但**旧说法仍在两处**：用例名 `parseCompile.test.ts:66`「它不指向任何代码位置」仍拿「没有位置」当排除理由，工单偏离第 2 条（`:120`）仍写「按 GLOSSARY 对 Diagnostic 的定义（指向代码中具体位置）不该进列表」。同一条定义两种用法，退回 |
| N-01 | 已关闭 | `parseLibtest.ts:198-203` 只在名字属于失败测试时切段；`:205-211` 其余行一律进段体；两条用例（`:47-76` 的 `failures:`、`:127-154` 的 `---- a stdout ----`）都断言 `test_failed` |
| N-02 | 已关闭 | 包 README`:22` 已是「四份真输出」，与夹具 README 的四份表、`record.sh` 的四次 `record` + 两次派生一致 |
| N-03 | 已关闭 | 报告`:137` 的「11 条已修、1 条接受」与处置表逐行对得上；R-01 证据块里的两条 grep 均可复现 |

### 第 3 轮新发现

| ID | 位置 | 问题 | 级别 |
|---|---|---|---|
| N-04 | 工单 `:11`、`:14`；`parseCompile.test.ts:80-85` | ① 验收第 1 条仍写「每条 **Diagnostic** 同时带级别、错误码、行列…」，与「无行列也保留」的用例相反；② 验收第 14 条声称编译侧 SIGKILL 用例也断言了 `diagnostics` 为空，实际只断言了状态与原因 | 判据 |
| N-05 | `record.sh:69-70`、`cli.ts:8`、工单 `:122`、`:132` | 「三份样例」的旧计数残留在四处（实际已四份、退出码 101/0/0/101） | 判据 |

## 第 4 轮处置（实现者，2026-12-15）

三条全部落地，都是措辞与一处断言；无新增必修。

| ID | 处置 | 证据 |
|---|---|---|
| J-09（退回） | **已修** | 用例名改成「产物里的 failure-note 不算 Diagnostic：它说的是这条错误本身，不是学员写的哪一行」（`parseCompile.test.ts`）；工单偏离第 2 条改成同一判据，并显式回指第 8 条「无位置的诊断反而要留」。现在四处（代码注释、包 README、用例名、工单偏离）只有**一套**判据 |
| N-04 | **已修** | ① 验收第 1 条改成「**Diagnostic** 带级别、错误码、行列与原文」+ 真录样例四项都齐 + 「无行列的诊断不丢（偏离第 8 条）」，并点名用例；② 给编译侧 SIGKILL 用例补了 `expect(outcome.diagnostics).toEqual([])`，第 14 条的声称因此成立 |
| N-05 | **已修** | `record.sh` 的注释改成「四份样例」表与退出码 `101 / 0 / 0 / 101`；`cli.ts` 的注释改成「四份样例录制时」；工单偏离第 4 条改成「样例只有输出」、发现但没动第 3 条改成「四份样例」那张表 |

**第 4 轮回归**：`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 四条 `exit=0`；`pnpm test` 合计 **42 条通过**（executor 31 / server 2 / web 9）。

> 这一轮只动措辞与一条断言，**没有再送审**：三条判据都是「说法与实现对齐」，改完不再有争议面。报告头的 `Status:` 留在 `in-review`——`ready-for-human` 按流程由审查者/人填。

## 第 5 轮复审（2026-12-16）

Status: in-review
固定点: 75832eafd6ee614ed83c317df8854ffa27491e0e（工单 02b 开工时 HEAD；交付已提交在 a06815d，当前 HEAD 925ad75）
审查日期: 2026-12-16
审查者: 标准轴 reviewer-standards-02b5（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-02b5（workbuddy-own/hy4flash）
审查范围: 02b 交付与第 4 轮处置直接相关的文件；按第 1 轮报告的范围排除 02c–02f、03–09 的其他改动。
未纳入: 02c–02f 的协议缝、03–09 的后续交付（回归中暴露的问题按新发现记录，不当作 02b 的 hunk）。

结论: 通过 —— 本轮必修 0 项；第 4 轮 J-09、N-04、N-05 均复核成立；两轴各新增判据 1 项，人 2026-12-16 批示均已修，待第 6 轮复核。

### 标准轴（reviewer-standards-02b5）

- **J-09（第 3 轮再次退回）→ 已关闭**：`parseCompile.ts:68-73` 注释、`packages/executor/README.md:81`、`parseCompile.test.ts:66` 用例名、工单偏离第 2 条四处统一为「是不是针对这段代码的诊断，不是有没有 span」；旧说法只在报告历史记录里。`parseCompile.test.ts:119-141` 的 `linking with cc failed`（`code: null`/`spans: []`）仍在。
- **N-04 → 已关闭**：工单 `:11` 验收第 1 条改为真录样例四项齐全 + 无行列诊断不丢；`parseCompile.test.ts:80-86` 的编译侧 SIGKILL 用例已有 `expect(outcome.diagnostics).toEqual([])`；运行侧 SIGKILL 与 `buildFeedback` 的 `toEqual([])` 断言也在。
- **N-05 → 已关闭**：`record.sh:69-70` 四份样例与退出码 `101 / 0 / 0 / 101`、`cli.ts:9` 四份样例、工单 `:122` / `:132` 均已改；剩余的「三份」指运行侧三条输入与三份派生夹具，计数正确。
- **回归**：`pnpm lint` / `pnpm typecheck` / `pnpm build` exit 0；02b 解析缝三份测试文件 41/41；02b 之后同包 CI 侧测试 44/44；`apps/server` 123/123、`apps/web` 42/42；两条 `demo` 输出形状与工单一致。
- **新发现：判据 1 项（必修 0）**：

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `packages/executor/src/driver.test.ts:644-660`（02c 协议缝，不是 02b hunk） | 回归中「编译阶段超过预算 → timeout」用例失败：`compileMs: 250` 掐断后 `diagnostics` 为 0，`:655` 的 `expect(diagnostics.length).toBeGreaterThan(0)` 不成立；亲测 `250 → 0`、`500 → 185`、`2000 → 编译约 1.8 s 完成并落 test_error`。用例的前提与预算数值不匹配，且依赖时序，慢机器可能 flake。 | 三选一：把预算提到实测能截到诊断的量级并写明下限；删掉 `:655` 的断言保留 timeout 核心；或换一份极早吐 error 的源码。倾向前两者结合。 | 已修 | 人 2026-12-16 批示已修：删掉依赖机器速度的 `diagnostics.length > 0` 断言，保留 `status=timeout` / `runMs=null` / `compileMs >= 250` 核心，并注释指向 `parseCompile.test.ts` 的 `readCompileDiagnosticsPrefix` 用例；同一用例连跑 3 次均通过，全量回归 281 条全绿。 |

### 规格轴（reviewer-spec-02b5）

- **J-09 → 成立**：四处判据统一；临时删除 `failure-note` 守卫后 `parseCompile.test.ts` 2 failed / 12 passed，恢复后 14/14。
- **N-04 → 成立**：工单验收第 1/14 条与 `parseCompile.test.ts` 的 SIGKILL `diagnostics: []` 断言一致；临时移除 signalCode 早退后 SIGKILL 用例 1 failed / 13 passed，恢复后 14/14。
- **N-05 → 成立**：`record.sh`、`cli.ts`、工单四处计数已改为四份；另见本轮 R5-J-01。
- **回归**：解析缝 `parseCompile` / `parseLibtest` / `buildFeedback` 3 files / 41 tests passed；`demo compile` 与 `demo run` exit 0；`RUNTIME=runc sh fixtures/executor/record.sh` exit 0（101/0/0/101，派生三份，重录后夹具无 diff）；`pnpm lint` / `typecheck` / `build` exit 0；server 123 passed。全量 `pnpm test` 在两处副本均因 02c 的 `driver.test.ts:655` 失败（1 failed / 115 passed），该文件属 02c–02f 且 `a06815d..925ad75` 无改动，不阻塞 02b 三条处置复核。
- **新发现：判据 1 项（必修 0）**：

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 规格 | `docs/file-layout.md:80` | 仍写「`fixtures/executor/` … 三份录制输出、对应输入与重录脚本」，但 02b 已有四份真输出（`fixtures/executor/README.md:24-31` 四份表与 `record.sh` 四次 record）；N-05 未覆盖这个 02b 范围文件。 | 改为「四份录制输出（另有三份派生事故形状）」或等价措辞；验收 `git grep -n '三份录制输出' 925ad75 -- docs/file-layout.md` 零命中。 | 已修 | 人 2026-12-16 批示已修：`docs/file-layout.md:80` 改为「四份录制输出（另有三份派生事故形状）、对应输入与重录脚本」，旧计数零命中。 |

**两轴结论**：第 5 轮必修 0 项；J-09、N-04、N-05 复核成立。新增两条判据经人 2026-12-16 批示均为「已修」，实现者只改了这两项：

- **标准 J-01（已修）**：`packages/executor/src/driver.test.ts:653-658` 删除 `diagnostics.length > 0` 的时序依赖断言，保留 `status=timeout` / `runMs=null` / `compileMs >= 250` 的核心判据，注释说明已读前缀由 `parseCompile.test.ts` 的 `readCompileDiagnosticsPrefix` 用例覆盖。
- **规格 J-01（已修）**：`docs/file-layout.md:80` 的「三份录制输出」改为「四份录制输出（另有三份派生事故形状）、对应输入与重录脚本」。

**第 5 轮处置后回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`；runtime 只用 `runc`）**

```sh
pnpm --filter @code-learn/executor exec vitest run src/driver.test.ts -t '编译阶段超过预算'
# 连续 3 次均 1 passed | 23 skipped，exit=0
pnpm lint && pnpm typecheck && pnpm test && pnpm build
# 全部 exit=0；executor 116 + server 123 + web 42 = 281 passed
```

两条判据的修复证据与回归待第 6 轮新子代理复核。

## 第 6 轮复审（2026-12-16）

Status: ready-for-human
固定点: 75832eafd6ee614ed83c317df8854ffa27491e0e（工单 02b 开工时 HEAD；交付已提交在 a06815d，当前 HEAD 925ad75 + 本轮两处工作树修复）
审查者: 标准轴 reviewer-standards-02b6（workbuddy-own/hy4flash）；规格轴 reviewer-spec-02b6（workbuddy-own/glm-5.3-flash）
审查范围: 第 5 轮人批「已修」的两条判据（标准 J-01、规格 J-01）与回归面；不重做全量审查，不扩到 02c–02f/03–09 其他 hunk。
未纳入: 02c–02f、03–09 的其他交付。

结论: **通过 —— 必修 0 项，判据 0 项，新发现 0 项**。第 5 轮两条判据修复证据成立；交付判据满足，`Status` 改为 `ready-for-human`。

### 标准轴（reviewer-standards-02b6）

- **标准 J-01 复核成立，关闭**：`packages/executor/src/driver.test.ts:643-662` 相对 HEAD 只删除 `expect(feedback.diagnostics.length).toBeGreaterThan(0)` 并加注释；保留 `status=timeout`、`runMs=null`、`compileMs >= 250`、`elapsed < 15s`。注释指向 `parseCompile.test.ts:154-177` 的三条 `readCompileDiagnosticsPrefix` 用例（完整行取诊断、半行停、未换行半行丢弃）。定点用例连跑 3 次均 `1 passed / 23 skipped`、exit=0；前缀用例 `3 passed / 11 skipped`、exit=0。
- **规格 J-01 复核成立，关闭**：`docs/file-layout.md:80` 现为「四份录制输出（另有三份派生事故形状）、对应输入与重录脚本」；`三份录制输出` 零命中；`fixtures/executor/README.md:24-31` 四份真输出、`:39-53` 三份派生与目录实际 7 份夹具 + README + record.sh 一致。`RUNTIME=runc sh fixtures/executor/record.sh` exit=0，重录后 7 份夹具 `cmp` 全 SAME；两条 demo 输出形状不变。
- **回归**：`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` 全部 exit=0；executor 11 files / 116 tests、server 8 files / 123 tests、web 4 files / 42 tests，共 281 passed；无失败/异常跳过。
- **新发现：0 项（必修 0，判据 0）**。

### 规格轴（reviewer-spec-02b6）

- **规格 J-01 复核成立，关闭**：`docs/file-layout.md:80` 的四份真输出 + 三份派生事故形状与目录实况一致；全 docs 与 WSL 副本 grep 旧计数零命中。
- **标准 J-01 复核成立，关闭**：`driver.test.ts:653-659` 保留 timeout / runMs / compileMs 核心，删除时序依赖断言并注释说明 `readCompileDiagnosticsPrefix` 的确定性覆盖在 `parseCompile.test.ts:154-177`；全文件 grep `diagnostics.length` 零命中。
- **回归**：定点用例连跑 3 次均 `1 passed / 23 skipped`；`pnpm lint` / `typecheck` / `build` exit 0；`pnpm test` exit 0，281 passed；此前 `driver.test.ts:655` 导致的全量红已消除。
- **新发现：0 项（必修 0，判据 0）**。

**最终结论**：两轴均通过，必修 0 项，判据全部有处置且第 5 轮两项已修复核成立，无新增发现。交付判据满足，工单 02b `Status` 改为 `ready-for-human`。
