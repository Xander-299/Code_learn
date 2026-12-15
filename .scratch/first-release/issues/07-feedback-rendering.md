# 07: 反馈的完整呈现

**What to build:** 让 **Feedback** 真的能指导下一步动作。学员看到的不再是「3/5 通过」，而是「第 3 条挂了，它要求的是这个，你给的是那个」。

这一张决定产品的核心价值，也是唯一被学员直接感知的部分。

**Blocked by:** 04

**Status:** ready-for-human

- [x] 每条失败的 **Hidden Test** 显示它的 **Test Label**，以及期望值与实际值 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `FeedbackPanel.test.tsx`「每条失败 Hidden Test 都显示 Test Label、期望值与实际值，并隐藏 harness 外壳」通过（`Tests 26 passed`，两条失败项各自显示期望值 2/实际值 5 与期望值 3/实际值 1）；`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts`「judge: tests：只要有一条 Hidden Test 断言失败 → test_failed（不是 passed），带 Test Label 与 panic」「两条失败 Hidden Test 各打印 300 KiB 仍是 test_failed，两条 panic 都在」「两条失败测试的大 panic 仍 test_failed，panic 截断有标记且名单完整」「judge: tests：段体伪造完整 failures 关闭块与 summary 后仍按真实测试判定并保留 panic」通过（`Tests 95 passed`）。
- [x] 诊断的行号可点击，跳转到编辑器对应行并高亮 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `FeedbackPanel.test.tsx`「默认显示 Diagnostic 原文，并把源码位置变成可点击的跳转入口」与 `App.test.tsx`「点 Diagnostic 的源码位置会跳到编辑器对应行并高亮」通过（点击 `src/main.rs:2:9` 后 `.cm-diagnostic-target` 落在 `// TODO: basics-01` 那行，`Tests 26 passed`）。
- [x] 学员 `println!` 的输出在反馈面板里可见 —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts`「judge: tests：Hidden Test 调用到的学员 println! 出现在 Feedback.stdout」真实容器通过（`Feedback.stdout` 含 `count_words: hello rust world` 与 `count_words:   a   b `）；`pnpm --filter @code-learn/executor test` 的 `parseLibtest.test.ts`「--show-output：从 successes 段取出学员 println!，静默通过的测试没有段」通过（`Test Files 11 passed`）；`pnpm --filter @code-learn/web test` 的 `FeedbackPanel.test.tsx`「展示学员程序的标准输出与标准错误，被截断时明确说明内容不完整」通过。
- [x] **平台出错**与**学员代码失败**在措辞与视觉上明确区分 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `FeedbackPanel.test.tsx`「平台出错与学员代码失败在措辞和视觉语气上明确区分」通过（`compile_error` → `data-tone="learner"`「你的代码没有通过编译」；`test_error` → `data-tone="platform"`「运行环境出错」「平台的问题，不是你的代码错误」；`Tests 26 passed`）。
- [x] 超时有专门的说明，指向「可能是死循环或死锁」，而不是笼统的「失败」 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `FeedbackPanel.test.tsx`「超时给出专门说明，指向死循环或死锁，而不是笼统的失败」通过（`FeedbackPanel.test.tsx (14 tests)`，标题「超时」，说明含「编译或运行超过了时间上限」「死循环」「死锁」）。
- [x] 输出被截断时明确告知被截断过，而不是让学员以为程序只输出了这么多 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `FeedbackPanel.test.tsx`「展示学员程序的标准输出与标准错误，被截断时明确说明内容不完整」「截断标志为真但对应输出为空时，不渲染空的输出区块也不谎称学员打印超限」通过（`truncated.*` 任一为真时一条 `role="note"` 提示「这次 Run 的输出超过上限，已被截断；反馈内容可能不完整。」；空输出不渲染空区块）；`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts`「judge: tests：学员打印超过 256 KiB 仍按测试判定，stdout 截断并置位 truncated.stdout」「judge: tests：两条失败 Hidden Test 各打印 300 KiB 仍是 test_failed，两条 panic 都在」「judge: tests：段体打印 300 KiB 形似骨架的 failures: 行仍按判定，不落 test_error」「judge: tests：两条失败测试的大 panic 仍 test_failed，panic 截断有标记且名单完整」「judge: tests：段体重复伪造已知测试名段标题与同名 panic 头时预算不重置、输出有界且仍 test_failed」「judge: tests：段体伪造完整 successes 关闭块后的 300 KiB 文本不消耗骨架预算」「judge: tests：段体伪造完整 failures 关闭块与 summary 后仍按真实测试判定并保留 panic」「judge: tests：全通过时段体伪造完整 successes 关闭块与 summary 后仍 passed」真实容器通过（`status` 仍按判定，`stdout` ≤ 256 KiB，`truncated.stdout: true`）；`pnpm --filter @code-learn/executor test` 的 `libtestOutput.test.ts` 十三条骨架保真/边界用例通过（`Tests 116 passed`）。
- [x] 全部通过时，反馈面板给出清晰的「通过」状态，而不是一个空面板 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `FeedbackPanel.test.tsx`「全部通过时即使没有 Diagnostic 与测试，也给出明确的「通过」状态」与 `App.test.tsx`「全部通过时右栏显示清晰的「通过」状态，而不是空面板」通过（`data-status="passed"`、`data-tone="success"`，文案「通过」「这次 Run 已通过全部判定」）。
- [x] `judge: tests` 的编译诊断不得把注入的 **Hidden Test** 源码或注入模块行号泄露给学员（GLOSSARY「**Hidden Test**：**Learner** 看不到源码」）；注入模块自身编译失败时的状态归属与可见诊断由本张定 —— 由工单 06 审查转出（R-01，证据见 `.scratch/first-release/reviews/06-two-judging-modes-and-test-injection.md` 规格轴 R-01）—— 怎么验证：`pnpm --filter @code-learn/server test` 的 `realExecutor.test.ts`「judge: tests 只保留完全落在学员源码行数内的 Diagnostic，注入模块的源码与行号被过滤」「注入模块自身编译失败且过滤后没有可见 Diagnostic 时，状态仍是 compile_error」「passed 的 Run 也过滤注入模块的 unused import warning，不把隐藏测试行号带进 Feedback」通过（`realExecutor.test.ts (21 tests)`）；同命令 `realExecutor.integration.test.ts`「judge: tests：注入模块自身编译失败时仍是 compile_error，过滤掉隐藏测试源码与注入行号」「judge: tests：注入模块的 unused import warning 不进入 passed 的 Feedback」真实容器通过（`Tests 95 passed`）；`FeedbackPanel.test.tsx` 的安全提示用例通过（无可见 error 级 Diagnostic 时显示对照 Goal 检查函数名、参数和返回类型的提示）。

## Comments

### 2026-12-16 初次交付记录（第 1 轮审查前快照，Status: in-review；末尾有修订）

**做了什么**

- **隐藏测试诊断过滤**：新增 `apps/server/src/run/learnerDiagnostics.ts`，`realExecutor` 在 `judge: tests` 时只保留所有 span 都落在学员源码行数之内、且 `message` / `rendered` 中出现的每个 `src/main.rs:<line>` 都在范围内（忽略 ANSI 颜色码）的 Diagnostic；`judge: compile` 不注入测试、不经过这层过滤。`rendered` 也要扫，是因为 rustc 的原文会印出子诊断，子诊断的 span 不一定在顶层 `Diagnostic.spans` 里。没有位置引用的构建级诊断（如链接器错误）保留。
- **右栏 Feedback 呈现**：`FeedbackPanel.tsx` 增加六种状态的标题、说明与视觉语气（`data-tone`）：通过态明确显示「通过」；平台错误（`test_error`）写「这是平台的问题，不是你的代码错误」，与 `compile_error` / `test_failed` 的学员代码失败用不同文案和配色；`timeout` 专门提示死循环或死锁；`quota` 单独提示稍后再试。Diagnostic 默认展示 `rendered` 原文，`src/main.rs:<line>[:<col>]` 变成可点击按钮；失败测试逐条展示 Test Label，从 Rust `assert_eq!` panic 的 `left:` / `right:` 取出实际值 / 期望值并保留 panic 正文；标准输出/标准错误为空且未截断时不显示空区块，截断时用 `role="note"` 明说「已被截断；下面不是全部内容」。
- **诊断跳转与高亮**：`CodeEditor.tsx` 增加诊断目标 effect 与独立的行装饰 `StateField`（`cm-diagnostic-target`），接收 Diagnostic 位置后把光标移到对应行列、滚动到可视区并高亮整行；`App.tsx` 在切题、重新运行和开始新 Run 时清掉旧目标。新增直接依赖 `@codemirror/view`（`apps/web/package.json` 与 `pnpm-lock.yaml` 的 importer 条目）。
- **学员 `println!` 可见**：`packages/executor/src/worker.ts` 的运行命令加 `--show-output`；`parseLibtest.ts` 同时接受 02a 录制的旧形状与 07 起的 `successes:` / `failures:` 输出段形状，从通过测试的 `successes:` 段与失败测试的 `failures:` 段（真 panic 头之前）剥出学员测试期间打印的内容，按测试行顺序拼进 `RunOutcome.capturedOutput`；失败段从真 panic 头起交回 `panic`，不再把学员打印混进 panic 文本；原始行用于段体以保留行尾空格。worker 把 `capturedOutput` 填进 `Feedback.stdout`。
- **文档同步**：`docs/spec.md` §5.2 写入 `judge: tests` 诊断过滤与过滤后空诊断时的提示；§6.2 运行命令改为 `--show-output` 并说明 `Feedback.stdout` 的来源；§7 补全 Feedback 渲染语义。`packages/executor/README.md`、`fixtures/executor/README.md`（只加旧录制形状说明）、根 `README.md`（当前状态与下一步）同步。
- **测试**：新增/更新 `apps/web/src/components/FeedbackPanel.test.tsx`、`apps/web/src/__tests__/App.test.tsx`、`apps/server/src/run/realExecutor.test.ts`、`apps/server/src/run/realExecutor.integration.test.ts`、`packages/executor/src/parseLibtest.test.ts`，并补齐 `RunOutcome.capturedOutput` 的测试夹具。没有改题库内容，也没有提前做 08 的草稿/进度/Sample Solution。

**怎么验证的（全部在 WSL 原生盘 `/home/panda/code-learn`，先 `sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm install --frozen-lockfile ; echo "install_exit=$?"   # Lockfile up to date；exit=0
pnpm test ; echo "test_exit=$?"                           # exit=0；executor 103 + server 86 + web 25 = 214 条
pnpm lint ; echo "lint_exit=$?"                           # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"                 # exit=0（三个包）
pnpm build ; echo "build_exit=$?"                         # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"              # exit=0
docker info --format '{{.DefaultRuntime}}'                # runc
```

关键输出：

```
✓ src/driver.test.ts (24 tests) 49537ms
✓ src/realExecutor.test.ts (21 tests)
✓ src/realExecutor.integration.test.ts (10 tests)
  ✓ judge: tests：注入模块自身编译失败时仍是 compile_error，过滤掉隐藏测试源码与注入行号
  ✓ judge: tests：注入模块的 unused import warning 不进入 passed 的 Feedback
  ✓ judge: tests：Hidden Test 调用到的学员 println! 出现在 Feedback.stdout
  ✓ judge: tests：只要有一条 Hidden Test 断言失败 → test_failed（不是 passed），带 Test Label 与 panic
✓ src/components/FeedbackPanel.test.tsx (13 tests)
✓ src/__tests__/App.test.tsx (12 tests)
packages/executor: Tests 103 passed (103)
apps/server: Tests 86 passed (86)
apps/web: Tests 25 passed (25)
```

**偏离规格 / 字面的地方（点名）与规格洞处置**

1. **注入模块自身编译失败的状态归属（本张定义）**：过滤后仍保持 **`compile_error`**，不改成 `test_error`（编译确实没有通过，Hidden Test 在合规题库/参考解上应能编译；G2 归 09）；`diagnostics` 可以是空数组或只剩学员源码里的 warning；`test_error` 仍只表示平台/题库错误。为免学员在空诊断前不知所措，`FeedbackPanel` 在没有 error 级 Diagnostic 的 `compile_error` 下显示通用提示：对照 **Goal** 检查函数名、参数与返回类型。该定义已写进 `docs/spec.md` §5.2，本张没有伪造带原文的编译器 Diagnostic。
2. **`Feedback.stdout` 的来源边界**：按 02e 留给 07 的决定，`judge: tests` 的标准输出是 **Hidden Test 执行期间**学员被调用函数打印的内容（`println!` / `eprintln!`，libtest 的 `--show-output` 捕获时合并为一路，因此 `stderr` 仍为空串）；`fn main()` 不被 `cargo test` 执行，`judge: compile` 按 `docs/spec.md` §6.2 不进入运行阶段，所以这两种情况下没有运行期输出。libtest 的测试行、cargo 进度行与 panic 外壳不进 `stdout`。
3. **panic 呈现规范化（承接 06 J-02）**：API 的 `tests[].panic` 保留原文（含期望值与实际值）；面板只呈现 panic 正文，不显示 libtest 的 `thread '__hidden_tests::…' panicked at src/main.rs:<注入模块行号>` 外壳与 `RUST_BACKTRACE` 提示，避免在界面上暴露注入模块名/行号。期望值取 `right:`、实际值取 `left:`，符合 Hidden Test 用 `assert_eq!(actual, expected)` 的写法。
4. **`--show-output` 属于本张新增的执行器行为**：02a 录制的四份 libtest 样例仍保持旧形状，解析器兼容两种形状；新形状由单测与 10 条真容器集成用例覆盖。执行器 README 与 fixtures README 已说明，没有重录历史样例。
5. **新增直接依赖 `@codemirror/view`**：用于行高亮装饰，版本落在已锁定的 6.44.3；只改 `apps/web/package.json` 与 `pnpm-lock.yaml` 的 importer 条目。

**发现但没动的（点名，留给后面）**

- `judge: compile` 与 `fn main()` 运行期输出仍没有执行路径（前者是 ADR 0008 / §6.2 的明确决定，后者不在 `cargo test` 里）；本张只把 Hidden Test 调用到的学员函数输出接到 `Feedback.stdout`。
- 09 的题库门禁（G2/G4/G7 等）仍未提前实现。
- `--show-output` 下学员若绕过 libtest 捕获直接写 fd 1/2，仍会污染 libtest 骨架并落 `test_error`（02e 已登记的资源隔离边界），本张未改。

### 2026-12-16 第 1 轮审查后的修订（第 1 轮快照，Status: in-review；R-02 的尾部窗口已被下文 R2-01 的骨架保真方案取代）

第 1 轮审查报告：`.scratch/first-release/reviews/07-feedback-rendering.md`（标准轴必修 0、判据 6；规格轴必修 2（R-01、R-02）、判据 6）。人 2026-12-16 对 12 条判据的批示为「按建议处置」。本轮只修必修项与人批「已修」的判据项，其余判据按批示接受并回填报告。

**必修项**

- **R-01（已修）**：`FeedbackPanel.tsx` 只在 `stdout` / `stderr` 非空时渲染对应区块；任一 `truncated` 标志为真时只在顶部显示一条通用提示「这次 Run 的输出超过上限，已被截断；反馈内容可能不完整。」，不再把编译流或运行流被截断说成学员的标准输出，也不硬编码 256 KiB。`docs/spec.md` §7 同步。新增 `FeedbackPanel.test.tsx`「截断标志为真但对应输出为空时，不渲染空的输出区块也不谎称学员打印超限」。
- **R-02（已修）**：`phaseRunner.ts` 新增 `stdoutTailBytes` 与有界的 `HeadTailText`（头 256 KiB + 尾 256 KiB，总内存上界 512 KiB）；`worker.ts` 运行阶段传 `stdoutTailBytes: OUTPUT_LIMIT_BYTES`，解析后把 `capturedOutput` 按 UTF-8 字节裁到 256 KiB 并置 `truncated.stdout`。这样 `--show-output` 的学员大段打印不会把流尾的 libtest 汇总行与失败名单挤掉而落 `test_error`。新增 `phaseRunner.test.ts` 头尾窗口用例与真容器集成用例「judge: tests：学员打印超过 256 KiB 仍按测试判定，stdout 截断并置位 truncated.stdout」（`status: passed`、2 条 Hidden Test 通过、`stdout` UTF-8 字节 ≤ 262144、`truncated.stdout: true`）。`docs/spec.md` §6.2 与执行器 README 点名了这个额外尾部窗口。

**判据项处置（人批「按建议处置」）**

- 已修：标准 J-01（截断文案，随 R-01）、J-02（timeout 标题改「超时」，说明「编译或运行超过了时间上限…死循环或死锁」）、J-03（`runHiddenTests` 注释补 `--show-output`）、J-05（`panicBody` 不再全局擦除 `__hidden_tests::`，避免改写期望值/实际值中的字面量）、J-06（删掉脆弱 `not.toContain('undefined')` 断言）；规格 J-04（`docs/spec.md` §6.2/§7 与执行器 README 写明 `println!`/`eprintln!` 合并进 `Feedback.stdout`、`stderr` 为空串，面板只在非空时显示标准错误区块）、J-06（空诊断提示不再假设一定是 Hidden Test 题，改用「若题目使用 Hidden Test…」）。
- 接受：标准 J-04（`learnerDiagnostics` 经 `realExecutor.execute` 外部契约用例覆盖，不在同层重复加纯函数单测）；规格 J-01（嵌套 panic 的第二处注入行号属极窄边界，精准区分需改 Feedback 契约，后续另行立项）、J-02（`assert_eq!(实际, 期望)` 的约定由 09 题库门禁承载，本张不扩规格）、J-03（多行 Debug 值的结构化摘要只取首行，完整 panic 正文仍显示）、J-05（`judge: compile` 不进运行阶段与 `fn main()` 不由 `cargo test` 执行都是首版已知边界；已核对 08–12 无归属，将来若需要另开新票）。

**修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 104 + server 87 + web 26 = 217 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (9 tests)`、`driver.test.ts (24 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (11 tests，全部真容器执行未跳过)`；`packages/executor: Tests 104 passed`、`apps/server: Tests 87 passed`、`apps/web: Tests 26 passed`。

### 2026-12-16 第 2 轮审查后的修订（实现者记录，Status: in-review）

第 2 轮审查报告续在 `.scratch/first-release/reviews/07-feedback-rendering.md`：标准轴通过（新增必修 0、判据 0）；规格轴不通过，新增必修 **R2-01**（R-02 修复不完整：两条失败 Hidden Test 各打印 300 KiB 时，头尾窗口会丢掉靠前那条的 panic 头，落 `test_error`）。只修这一个必修项。

- **R2-01（已修）**：撤销 `stdoutTailBytes` / `HeadTailText`，改为 `packages/executor/src/libtestOutput.ts` 的 `LibtestOutputText`，在 `phaseRunner` 运行阶段逐行收集 stdout：libtest 骨架（`running N tests`、测试行、`---- <名字> stdout ----`、`successes:` / `failures:` 关闭行与名单、`test result:` 汇总行）始终保留；学员段体（段标题之后、真 panic 头之前）跨条测试共享 256 KiB 预算，失败测试的 panic 正文另有 256 KiB 预算。超出时只丢学员段体并置 `truncated.stdout`，仍继续读流并保留后续测试的 panic 与汇总行。`phaseRunner` 选项改为 `libtestOutputLimitBytes`，`worker.ts` 运行阶段传 `OUTPUT_LIMIT_BYTES`；解析后 `Feedback.stdout` 仍裁到 256 KiB。`docs/spec.md` §6.2 与执行器 README 已改成骨架保真的实际语义。
- **新增验证**：`packages/executor/src/libtestOutput.test.ts` 两条单测（两条失败各 300 KiB → `test_failed`、两条 panic 都在、capturedOutput ≤ 预算；通过测试大段输出后排失败测试 → panic 保留）；`realExecutor.integration.test.ts` 新增真容器用例「judge: tests：两条失败 Hidden Test 各打印 300 KiB 仍是 test_failed，两条 panic 都在」通过（`status: test_failed`、两条失败均带 `panic` 与题库 Test Label、`stdout` ≤ 256 KiB、`truncated.stdout: true`）。

**第 2 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 105 + server 88 + web 26 = 219 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (2 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (12 tests，全部真容器执行未跳过)`；`packages/executor: Tests 105 passed`、`apps/server: Tests 88 passed`、`apps/web: Tests 26 passed`。

### 2026-12-16 第 3 轮复审：按规则升级（Status: changes-requested）

第 3 轮标准轴 `reviewer-standards-r3` 通过（新增必修 0、判据 0）；规格轴 `reviewer-spec-r3` 不通过：R2-01 退回未关闭，新增 R3-01（段体形似骨架行耗尽骨架预算）、R3-02（panic 预算溢出丢失败名单）、R3-03（无换行输出让 `pending` 无界增长）、R3-04（R2-01 证据/能红记录未按一条一证据回填），合计 5 项必修。按 `docs/agents/code-review-loop.md`「第 3 轮之后仍有必修项 → 由人裁决（拆单、降级为判据、或换实现者）」，本张停止自动修改并升级给人；报告见 `.scratch/first-release/reviews/07-feedback-rendering.md` 第 3 轮节。

### 2026-12-16 第 3 轮裁决后的修复（人裁决：继续在本张修完再复审；Status: in-review）

人 2026-12-16 选择「继续在本张修完再复审」。本轮修 R2-01 退回与 R3-01…R3-04，不改其他范围。

- **骨架/段体真正分开（R2-01、R3-01、R3-02）**：重写 `packages/executor/src/libtestOutput.ts`。状态机区分 outside-body 与段体：只有匹配测试行的 `---- <已知测试全名> stdout ----` 才进入段体。段体里的 `failures:` / `successes:` / 名单样行 / 未知标题一律按段体预算计量；关闭行必须形成「关闭标题 + 空行 + 与测试行完全对应的名单 + 终止行」候选并验证通过，才转回骨架；候选不成立时整段退回段体。关闭候选检查优先于 `inPanic`，所以 panic 预算耗尽后 `failures:` 名单与汇总仍保留。panic 预算按失败条数分摊 256 KiB（每条至少 256 字节），溢出时保留已到部分并追加 `[panic 文本超过上限，已截断]`。
- **无换行输入有界（R3-03）**：`LibtestOutputText.push` 对无换行且超过 `limitBytes` 的 `pending` 按 UTF-8 字节切块逐块处理；段体/panic/结构骨架三份预算都受 256 KiB 约束，未结束行不再无界增长。
- **证据口径（R3-04）**：上一轮 R-02 的 `HeadTailText` 方案已被本轮骨架状态机取代；报告 R2-01 行已改成直接命令+关键输出，不再只写「见下节」。本轮新增 `libtestOutput.test.ts` 5 条边界用例，新增真容器集成用例「段体打印 300 KiB 形似骨架的 failures: 行仍按判定，不落 test_error」「两条失败测试的大 panic 仍 test_failed，panic 截断有标记且名单完整」；`docs/spec.md` §6.2 与执行器 README 同步为最终语义。

**能红记录（WSL 原生盘临时副本，跑完已还原并重建）**：

```sh
# 去掉 worker.ts 的 libtestOutputLimitBytes → 两条失败各 300 KiB 用例红
#   AssertionError: expected 'test_error' to be 'test_failed'；mutant_exit=1
# 段体内 successes:/failures: 直接走 appendStructural → 形似骨架行用例红
#   AssertionError: expected 'test_error' to be 'test_failed'；mutant_exit=1
# 关闭候选判断加 && !this.inPanic → 大 panic 用例红
#   AssertionError: expected 'test_error' to be 'test_failed'；mutant_exit=1
```

**修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 108 + server 90 + web 26 = 224 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (5 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (14 tests，全部真容器执行未跳过)`；`packages/executor: Tests 108 passed`、`apps/server: Tests 90 passed`、`apps/web: Tests 26 passed`。另 256 MiB 无换行输入探针：`{"inputMiB":256,"rssDeltaMiB":33,"keptBytes":262144,"truncated":true}`。

### 2026-12-16 第 4 轮复审后的修订（实现者记录，Status: in-review）

第 4 轮标准轴 `reviewer-standards-r4` 通过（新增必修 0、判据 0）；规格轴 `reviewer-spec-r4` 不通过：R3-01 退回（段体伪造已知测试名段标题/完整假关闭块）、新 R4-01（段体循环伪造已知标题与同名 panic 头会反复重置 panic 预算，保留量与内存无界）。按第 3 轮人裁决「继续在本张修完再复审」继续修复。

- **R3-01（已修）**：`LibtestOutputText` 新增 `seenSections` 与状态守卫：段体里再次出现已见测试名标题直接丢弃并置截断，不输出、不重置预算；失败区尚未进 panic 时出现段标题、或成功/失败区出现相反状态测试名标题也丢弃。段体外未知行不再走 `appendStructural`，而是丢弃并置截断；段体外 `successes:` / `failures:` / 名单只允许合法位置出现。单测新增 2 条（当前 7 条）；真容器新增「段体重复伪造已知测试名段标题与同名 panic 头时预算不重置、输出有界且仍 test_failed」「段体伪造完整 successes 关闭块后的 300 KiB 文本不消耗骨架预算」，均 `test_failed`、`stdout ≤ 256 KiB`、`truncated.stdout: true`。能红：把已见标题守卫改回 `false ||` → 重复伪造用例 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`）；把段体外未知行改回 `appendStructural` → 伪造关闭块用例 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`）；还原重建后全绿。
- **R4-01（已修）**：重复同名校验阻止重入 `enterBody`；进入 panic 后重复同名 panic 头只按 panic 正文计量，不重置 `panicBudget`；每个失败测试最多一次 panic 预算，`panicBudget = floor(limit / failedCount)` 总量不超过上限。单测「段体里伪造当前测试名的段标题与重复 panic 头不会重置预算，仍按判定且有界」（100 轮 ×4 KiB，保留 <96 KiB、`test_failed`、panic 含已截断）与上述真容器重复伪造用例通过；同一能红突变（`false ||`）使该用例红。`docs/spec.md` §6.2 同步「伪造已知测试名标题、关闭块不消耗骨架预算也不重置 panic 预算」。

**第 4 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 110 + server 92 + web 26 = 228 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (7 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (16 tests，全部真容器执行未跳过)`；`packages/executor: Tests 110 passed`、`apps/server: Tests 92 passed`、`apps/web: Tests 26 passed`。

### 2026-12-16 第 5 轮复审后的修订（实现者记录，Status: in-review）

第 5 轮标准轴 `reviewer-standards-r5` 通过（新增必修 0、判据 0）；规格轴 `reviewer-spec-r5` 不通过：R3-01 退回（伪造完整 failures 关闭块+summary 仍被当真边界，双汇总导致 test_error；全通过场景的完整 successes+summary 同理）、新 R5-01（失败测试很多时总保留量超过 256 KiB，且 panic 预算未纳入总上限）。继续在本张修复。

- **R3-01（已修）**：`LibtestOutputText` 增加 `pendingClose`：关闭候选若以 `test result:` 汇总行收尾，先悬置关闭块与汇总行；之后只要再出现任何非空内容，就判定该关闭块+汇总行是段体里的伪造内容——关闭块行退回段体预算、伪造汇总行丢弃并置截断，继续按原段体解析；只有直到 EOF 都无更多非空内容，才写成真骨架。这样失败区/成功区伪造完整关闭块+汇总行都不能制造双汇总。新增单测「段体里伪造完整 failures 关闭块 + summary 后仍有真实 panic 与真实汇总」「段体里伪造完整 successes 关闭块 + summary 后仍按真实汇总判 passed」；真容器新增「段体伪造完整 failures 关闭块与 summary 后仍按真实测试判定并保留 panic」「全通过时段体伪造完整 successes 关闭块与 summary 后仍 passed」通过。能红：把 `pendingClose` 汇总判断临时改成不可能成立条件后，失败块真容器用例红 `expected 'test_error' to be 'test_failed'`（`mutant_exit=1`；还原重建复绿）。
- **R5-01（已修）**：单条 stdout 总保留量严格合计 ≤ `limitBytes`（骨架 192 KiB / panic 合计 32 KiB / 学员段体 32 KiB 于 256 KiB 配置），panic 头走骨架预算、截断标记计入 panic 预算，不再出现三项各自独立 256 KiB；新增显式 `MAX_HIDDEN_TESTS = 512` 条 Hidden Test 上限并在 `docs/spec.md` §6.2 与执行器 README 写明，超限按平台/题库规模错误处理；上限内 512 条失败测试仍按测试行 `test_failed`。新增单测「大量失败测试的总保留量不超过上限，显式测试条数上限内仍按测试行判定」通过（总字节 ≤256 KiB、512 条结果）。

**第 5 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 113 + server 94 + web 26 = 233 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (10 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (18 tests，全部真容器执行未跳过)`；`packages/executor: Tests 113 passed`、`apps/server: Tests 94 passed`、`apps/web: Tests 26 passed`。

### 2026-12-16 第 6 轮复审后的修订（实现者记录，Status: in-review）

第 6 轮标准轴 `reviewer-standards-r6` 通过（新增必修 0，新增判据 1：`pendingClose` 对真实汇总行后非空残流的边界观察，待处置）；规格轴 `reviewer-spec-r6` 不通过：R5-01 退回（512 条失败使用宽度 100 的长测试名时骨架本身超过 192 KiB，解析落 test_error）、新 R6-01（`candidate.lines` 只限行数不限字节，576×256 KiB 纯空白行使暂存约 144 MiB）。继续在本张修复。

- **R5-01（已修）**：单次 stdout 总预算改为骨架 **7/8**（默认 224 KiB）、panic 合计 **1/16**（16 KiB）、学员段体 **1/16**（16 KiB），合计严格等于 256 KiB；显式上限下调为 **`MAX_HIDDEN_TESTS = 256`** 并在 `docs/spec.md` §6.2 与执行器 README 写明。单测改为 256 条失败、每条测试名宽度 100（长名骨架可容纳），结果 `test_failed`、256 条结果、输出总字节 ≤256 KiB。
- **R6-01（已修）**：`CloseCandidate` 增加 `bytes` 与 `maxBytes = max(4096, floor(limitBytes/2))`；空行与名单项入候选前按字节记账，超出立即 `flushCandidateAsBody()` 退回段体/panic 预算并重处理当前行。新增单测「关闭候选遇到超长空白行时按字节上限退回段体，不把候选数组撑大」（64×64 KiB 空白行，输出 ≤64 KiB，仍 `test_failed`）；`docs/spec.md` §6.2/README 补充候选也受字节预算约束。

**第 6 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 114 + server 94 + web 26 = 234 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (11 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (18 tests，全部真容器执行未跳过)`；`packages/executor: Tests 114 passed`、`apps/server: Tests 94 passed`、`apps/web: Tests 26 passed`。

### 2026-12-16 第 7 轮复审后的修订（实现者记录，Status: in-review）

第 7 轮标准轴 `reviewer-standards-r7` 通过（新增必修 0；新增判据标准 J-R7-01 段体外纯空白行、J-R7-02 候选字节记账）；规格轴 `reviewer-spec-r7` 不通过：新必修 R7-01（伪造 successes 关闭块后段体外形似 `test ... ok` 行被当真测试行，落 test_error）、新判据规格 J-R7-01（测试名长度无显式边界）。人 2026-12-16 对三条判据批「按建议全部已修」。

- **R7-01（已修）**：`LibtestOutputText` 增加 `testRegionClosed`；进入结果区（段标题/`successes:`/`failures:`）后，段体外再出现的 `test <name> ... ok|FAILED` 行不写入 `knownNames`、不写入骨架，直接丢弃并置截断；只有结果区开始前的真实测试行会被学习。单测与真容器的「伪造完整 successes 关闭块」用例都追加 `test __hidden_tests::fake ... ok`，仍 `test_failed`/`passed`、测试条数不变。
- **标准 J-R7-01（已修）**：段体外骨架空行改为仅 `line === ''`；纯空白行按未知行丢弃并置截断。新增单测「段体外纯空白行不当作骨架空行保留，按未知行丢弃并置截断」通过（64 KiB 空白行，输出 <64 KiB、`passed`）。
- **标准 J-R7-02（已修）**：`advanceCandidate` 遇到非空纯空白行（`trimmed === '' && line !== ''`）立即 `flushCandidateAsBody()` 退回段体/panic 预算并重处理当前行，不再按候选字节暂存；候选字节按实际入队行字节 +1 记账。原「关闭候选遇到超长空白行」单测（64×64 KiB 行，输出 ≤64 KiB、`test_failed`）继续通过。
- **规格 J-R7-01（已修）**：新增并导出 `MAX_HIDDEN_TEST_NAME_BYTES = 128` 并强制：全名（含模块前缀，UTF-8 字节）超过 128 的测试行按平台/题库规模错误处理；`docs/spec.md` §6.2 与 README 写明 128 字节全名上限与结果区后不接受新测试行。256 条测试名宽度 100（全名 ≤128）的长名用例仍 `test_failed`、256 条结果。

**第 7 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 115 + server 94 + web 26 = 235 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (12 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (18 tests，全部真容器执行未跳过)`；`packages/executor: Tests 115 passed`、`apps/server: Tests 94 passed`、`apps/web: Tests 26 passed`。

### 2026-12-16 第 8 轮复审后的修订（实现者记录，Status: in-review）

第 8 轮标准轴 `reviewer-standards-r8` 通过（新增必修 0、判据 0）；规格轴 `reviewer-spec-r8` 不通过：新必修 R8-01（段体/panic 正文裸写 `test result:` 汇总行被保留造成双汇总→test_error）与 R8-02（伪造 successes 关闭块后段体外的 `running N tests` 被骨架白名单保留→test_error），R7-01 与三条判据均关闭。继续在本张修复。

- **R8-01（已修）**：`processLine` 在 body 非空时对任何匹配 `TEST_SUMMARY_PREFIX` 的行直接丢弃并置 `overflow`，覆盖段体/panic 正文及候选无效退回后的裸汇总行；真正汇总只由关闭候选 + EOF/`pendingOutsideSummary` 确认。新增单测「段体与 panic 正文里裸写 test result 汇总行按伪行丢弃，仍按真实测试判定」；真容器新增「judge: tests：通过/失败段体裸写 test result 汇总行仍按真实测试判定」通过（1 passed/1 failed、fail panic 含 assertion、stdout 含 hello 不含 test result）。
- **R8-02（已修）**：`running N tests` 仅在 `!testRegionClosed && knownNames.size===0`（开头骨架）时保留；结果区开始后出现按未知行丢弃并置截断。段体外 `test result:` 改为 `pendingOutsideSummary` 悬置到 EOF 才输出，后续有非空内容则丢弃并置截断。伪造 successes 关闭块单测/真容器用例补充 `running 9 tests` 与伪造 summary，仍按真实判定且测试条数不变。
- `docs/spec.md` §6.2 与执行器 README 同步裸汇总行与段体外伪造 running 行的处理。

**第 8 轮修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 116 + server 95 + web 26 = 237 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`libtestOutput.test.ts (13 tests)`、`parseLibtest.test.ts (18 tests)`、`phaseRunner.test.ts (8 tests)`、`driver.test.ts (24 tests)`、`FeedbackPanel.test.tsx (14 tests)`、`App.test.tsx (12 tests)`、`realExecutor.test.ts (21 tests)`、`realExecutor.integration.test.ts (19 tests，全部真容器执行未跳过)`；`packages/executor: Tests 116 passed`、`apps/server: Tests 95 passed`、`apps/web: Tests 26 passed`。

### 2026-12-16 第 9 轮复审通过（Status: ready-for-human）

第 9 轮标准轴 `reviewer-standards-r9` 通过（新增必修 0、判据 0）；规格轴 `reviewer-spec-r9` 通过（必修 0、新增判据 1：J-R9-01）。人 2026-12-16 对 J-R9-01 批「接受并留痕」：

- **J-R9-01（接受并留痕）**：既有 `packages/executor/src/driver.test.ts` 的「编译阶段超过预算 → timeout，不干等」在并行负载下偶发时序红（`feedback.diagnostics.length` 为 0），单跑 executor 与重复全量均绿；该文件不在本张改动面，不本张修改。本工单 Comments 与报告第 9 轮节留痕，后续如需可另立项排查时序裕度。
- 两轴最终复核：R8-01/R8-02 已修成立并有 `/tmp` 突变能红记录（标准轴）；规格轴亲跑通过段体/panic 裸汇总与 7 个伪造 running/summary 变体均按真实测试判定。此前全部必修关闭、所有判据有处置。
- 最终回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 一律 `runc`）：`pnpm test` exit=0（executor 116 + server 95 + web 26 = 237；`realExecutor.integration.test.ts (19 tests)` 与 `driver.test.ts (24 tests)` 真容器全执行未跳过）；`pnpm lint` / `pnpm typecheck` / `pnpm build` / `git diff --check` 均 exit=0。

**交付判据**：报告 `.scratch/first-release/reviews/07-feedback-rendering.md` 必修项全部关闭、判据全部有处置、自证命令可复跑、偏离规格与已知边界均已点名；`Status: ready-for-human`。
