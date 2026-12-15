# 06: 两种判定模式与测试注入

**What to build:** 一道 `judge: tests` 的题能判定「通过/未通过」；一道 `judge: compile` 的题只在编译成功时判通过。这是**Exercise** 的两条判定路径，各自的语义不同——前者证明行为正确，后者只证明它能编译。

**Blocked by:** 04, 05

**Status:** ready-for-human

- [x] `judge: tests` 的题：**Hidden Test** 全绿才算通过 —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts` 用例「judge: tests：Hidden Test 全绿 → passed，逐条带题库的 Test Label；同一学员第二次走热路径」通过；同命令的 `realExecutor.integration.test.ts` 用例「judge: tests：只要有一条 Hidden Test 断言失败 → test_failed（不是 passed），带 Test Label 与 panic」通过（`status: test_failed`，每条失败测试带 Test Label 与 panic）。
- [x] `judge: compile` 的题：编译成功即通过，不注入任何测试 —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `realExecutor.test.ts` 用例「judge: compile：tests 为 null，不注入任何测试」通过（交给 worker 的请求 `tests: null`）；同命令的 `realExecutor.integration.test.ts` 用例「judge: compile：编译成功即 passed、不注入也不跑任何测试；编译失败仍是 compile_error」通过（带必失败 `#[test]` 的代码仍 `passed`、`tests` 为空、记录里 `runMs` 为 null）；`pnpm --filter @code-learn/executor test` 的 `driver.test.ts` 用例「能编译的代码 → passed（tests 为 null 是合法输入）」通过。
- [x] 隐藏测试被追加到学员代码**末尾之后**并包在独立模块里，学员代码的行号完全不变 —— 怎么验证：`pnpm --filter @code-learn/executor test` 的 `hiddenTests.test.ts` 用例「测试模块追加在末尾，学员的每一行原位不动」「模块与 `use super::*;` 都在，测试代码原样进去（够得到学员的私有函数）」通过；`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts` 用例「语法错误经 /api/run 返回真实 rustc 的 compile_error：诊断原文、行号与 API 的 runId」在已注入隐藏测试的 `basics-01` 上断言 `rendered` 含 `src/main.rs:2:20`、`spans` 含第 2 行第 20 列。
- [x] 只跑我们那个模块——学员自己写的测试不参与判定 —— 怎么验证：`pnpm --filter @code-learn/executor test` 的 `driver.test.ts` 用例「学员自己写的必失败 #[test] 不参与判定：只跑注入的那个模块」通过；`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts` 用例「只跑注入的 __hidden_tests：学员自己写的必失败 #[test] 不参与判定；隐藏测试能调用私有函数」通过（`status: passed`，`tests` 只有注入的两条）。
- [x] 注入的测试能调用学员的**私有**函数（同 crate 内） —— 怎么验证：`pnpm --filter @code-learn/executor test` 的 `hiddenTests.test.ts` 断言模块内有 `use super::*;`；同命令的 `driver.test.ts` 的 `DOUBLER` 中 `fn double` 不 `pub` 而被注入测试调用；`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts` 用 `basics-01` 的私有 `fn count_words` 通过注入测试。
- [x] 声明与内容不一致时（`tests` 型却没有测试、`compile` 型却带着测试）被判为错误，而不是被忽略 —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `loader.test.ts` 用例「judge: tests 缺少 --tests-- 时明确报错」「judge: tests 缺少 --labels-- 时明确报错」「judge: compile 却带着 --tests-- 时明确报错」「--tests-- 的 fenced block 为空时明确报错，而不是忽略成「没有测试」」通过（均抛 `CurriculumLoadError`）。
- [x] `judge: tests` 的题在生产路径下死循环 → `timeout`，不是 `passed` —— 由工单 04 审查转出（R-01） —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts` 用例「生产路径下 judge: tests 的死循环 → timeout（不是 passed）」通过（真题库 `basics-01`、默认 `buildApp()` 真执行器、无测试专用包装；响应 `status: timeout`，记录 `runMs` 非 null）。
- [x] 生产路径下 fork 炸弹与巨量输出被沙箱收掉，另一个学员仍能拿到反馈 —— 由工单 04 审查转出（R-01） —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `realExecutor.integration.test.ts` 用例「生产路径下 fork 炸弹与巨量输出被沙箱收掉，另一个学员仍能拿到反馈」通过（fork/flood 均 `timeout`、flood `truncated.stdout: true`，`/api/health` 200，另一学员 `passed` 且带 Test Label）。

## Comments

### 2026-12-15 交付（实现者记录）

**做了什么**

- 题库 loader：`--tests--` 去掉 fence 后作为 Rust 源码存入 `ExerciseDocument.tests`；`--labels--` 解析为 `Record<string, string>`（测试函数名 → **Test Label**）存入 `labels`。空 `--tests--` fenced block、空/非映射 `--labels--`、空 Test Label 都抛 `CurriculumLoadError`；`judge` 与 `--tests--`/`--labels--` 的双向存在性校验沿用 05 的 loader 校验（已补 `tests` 型缺 `--tests--` 的用例）。
- `apps/server/src/run/realExecutor.ts`：`curriculum` 成为必填选项；按 `exercise.judge` 决定注入：`tests` → `{ module: '__hidden_tests', code: exercise.tests }`，`compile` → `tests: null`。逐条测试结果按函数名查 `--labels--` 换成 **Test Label**；找不到标签、`judge: tests` 却缺 tests/labels、题库没有该 id 时落 `test_error`（平台/题库错误），不冒充 `test_failed`。`buildApp` 把已加载的题库传给真执行器。
- `packages/executor/src/worker.ts`：`tests: null`（`judge: compile`）的编译阶段改为 `cargo build --message-format=json`（ADR 0008），有测试时仍是 `cargo test --no-run --message-format=json`；`docs/spec.md` §6.2、执行器 README、`parseCompile.ts` 的注释同步。
- 测试：`realExecutor.test.ts` 覆盖注入、`compile` 不注入、Test Label 来自题库、缺标签落 `test_error`、缺 tests/labels 不调用 worker 池；`realExecutor.integration.test.ts` 改为**生产路径**（默认 `buildApp()` 真执行器 + 真题库，移除 04 的测试专用注入包装），覆盖 `tests` 全绿/失败、只跑 `__hidden_tests`、私有函数、`compile` 模式、生产路径死循环/fork/flood 与另一学员；`loader.test.ts` 新增 4 条；`routes.test.ts` 跟随 `labels` 类型；README 当前状态与下一步同步。
- 未改题库内容（仍只有 3 道 `judge: tests` 的题）；`judge: compile` 用集成测试里注入的最小 `Curriculum` 验证，不提前做 11 的内容。

**怎么验证的（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "exit=$?"        # exit=0；executor 100 + server 77 + web 18 = 195 条
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0（三个包）
```

关键输出：

```
✓ src/curriculum/loader.test.ts (23 tests)
✓ src/run/realExecutor.test.ts (17 tests)
✓ src/run/realExecutor.integration.test.ts (7 tests)
  ✓ 语法错误经 /api/run 返回真实 rustc 的 compile_error：诊断原文、行号与 API 的 runId
  ✓ judge: tests：Hidden Test 全绿 → passed，逐条带题库的 Test Label；同一学员第二次走热路径
  ✓ judge: tests：只要有一条 Hidden Test 断言失败 → test_failed（不是 passed），带 Test Label 与 panic
  ✓ 只跑注入的 __hidden_tests：学员自己写的必失败 #[test] 不参与判定；隐藏测试能调用私有函数
  ✓ judge: compile：编译成功即 passed、不注入也不跑任何测试；编译失败仍是 compile_error
  ✓ 生产路径下 judge: tests 的死循环 → timeout（不是 passed）
  ✓ 生产路径下 fork 炸弹与巨量输出被沙箱收掉，另一个学员仍能拿到反馈
packages/executor: Tests 100 passed (100)
apps/web: Tests 18 passed (18)
apps/server: Tests 77 passed (77)
```

**偏离规格 / 字面的地方（点名）**

1. `ExerciseDocument.tests` 从原始小节文本改为去掉 fence 的 Rust 代码，`labels` 从字符串改为 `Record<string, string>`：这是 06 注入与标签映射需要的解析结果；`solution` 仍是原始小节文本（08 用）。只读端点不变，仍不泄露 tests/labels/solution。
2. 题库标签在运行时找不到对应测试结果时落 `test_error`（平台/题库错误），不把函数名冒充 **Test Label**；`judge: tests` 的题库若缺 tests/labels 也在调用 worker 前落 `test_error`。G4（每个 `#[test]` 都有 Test Label、每条 Test Label 都指向存在的测试）的 CI 门禁仍归 09，本张没有提前实现。
3. `judge: compile` 的编译阶段用 `cargo build --message-format=json`（ADR 0008），不是 §6.2 给 `judge: tests` 写的 `cargo test --no-run`；`docs/spec.md` §6.2 已补两句区分。`.scratch/executor-contract/spec.md` 的「编译与运行分两次调用」是 `tests` 存在时的路径，本张未改那份 02 功能规格。
4. `createRealExecutor` 的 `curriculum` 改为必填，不再有无题库的默认路径；`buildApp` 负责传入。`createRealExecutor` 不在包对外入口里，调用方只有 `apps/server/src/app.ts` 与两份测试。
5. 真实沙箱用例在 Docker/镜像不可用时仍按 04 的先例跳过并打印原因（GitHub 托管 runner 没有镜像）；本机/WSL 上 7 条真容器用例均执行通过。

**发现但没动的（点名，留给后面）**

- 09 的 G4 标签与测试函数名双向对应门禁未做（运行时缺标签只落 `test_error`）。
- `--tests--` 里没有 `#[test]` 时由执行器落 `test_error`（02d 已有），loader 只拒绝空 fenced block，不在这里提前做 09 的门禁。
- 浏览器里对真实 dev server 的视觉验收仍只有 jsdom 测试与 `app.inject()` 真容器接缝，与前面工单口径一致。

### 2026-12-15 第 1 轮审查后：规格洞（已确认：转 07）

审查报告：`.scratch/first-release/reviews/06-two-judging-modes-and-test-injection.md`（第 1 轮：标准轴必修 3 项；规格轴必修 1 项、判据 2 项；标准轴判据 4 项）。

**规格轴 R-01 是一个规格洞**：`judge: tests` 的编译阶段对「学员源码 + 注入的 Hidden Test 模块」整体跑 `cargo test --no-run`，诊断原样透传后会把注入模块的源码行与行号带进 `diagnostics`（例如学员把 `count_words` 改名后，`rendered` 里印出隐藏测试的 `assert_eq!(count_words(...), 3)`；隐藏测试有 `unused import` 警告时，一次 `passed` 的 Run 也带 `--> src/main.rs:4:9` 这种指向学员编辑器里不存在的行的诊断）。这违反 GLOSSARY「**Hidden Test**：Learner 看不到源码」与 `docs/spec.md` §3.4「学员看不到」，但 02d 的「发现但没动的」第 1 条已经写明这是「规格里没找到该由谁定」的洞：注入模块自己编译不过时，该落什么状态、诊断怎么给学员看，规格没有规定。

可选处置：

- **A. 本张修（过滤 + `test_error`）**：`judge: tests` 的响应只保留主 span 落在学员源码行数之内的诊断；若编译失败且诊断只剩注入模块里的，落 `test_error`（按平台/题库问题处理，不冒充学员的 `compile_error`）。代价：学员把题目要求的函数改名时，看到的是「运行环境出错」而不是「你的函数名不对」。
- **B. 本张修（过滤 + 保留 `compile_error`）**：同样过滤，但编译失败仍落 `compile_error`；若过滤后没有可见诊断，学员只看到「编译失败」而没有诊断原文。不改变状态归属，但反馈信息少。
- **C. 转 07（反馈的完整呈现）**：本张只登记，把「注入模块的诊断不得泄露 Hidden Test 源码/行号；如何呈现与状态归属」作为 07 的验收行；本张报告记 `转 07`。07 管诊断原文呈现与行号跳转，适合定这个呈现语义。
- **D. 转 09（门禁）**：不作为运行时问题处理，转 09 用题库门禁/Reference Solution 侧约束（不太贴切：泄露发生在学员任意代码的编译诊断里，门禁拦不住）。

**人的答复（2026-12-15）**：选 **C（转 07）**。`07-feedback-rendering.md` 验收清单已新增「`judge: tests` 的编译诊断不得把注入的 **Hidden Test** 源码或注入模块行号泄露给学员……由工单 06 审查转出（R-01）」；本张报告记 `转 07`，不在这里改诊断过滤。同一审查的判据项批示：标准 J-01 接受、J-02 已修、J-03 接受、J-04 接受；规格 J-01 已修（最小）、J-02 接受。

### 2026-12-15 第 1 轮审查后修订（实现者记录）

审查报告：`.scratch/first-release/reviews/06-two-judging-modes-and-test-injection.md`（第 1 轮：标准轴必修 3 项；规格轴必修 1 项、判据 2 项；标准轴判据 4 项）。只修必修项与人批「已修」的判据项；其余判据项按批示回填处置。

**必修项**

- **标准 R-01（已修）**：`routes.test.ts` 新增「GET /api/exercises/:id 的响应键只有白名单：解析后的 tests、labels、solution 都不出现」，用 `not.toHaveProperty` + `Object.keys` 白名单钉住解析后的新形态。
- **标准 R-02（已修）**：审查报告已按模板建立（固定点、范围、两轴子代理名与模型、全部 R/J 项）；本节所在的 Comments 也记下了第 1 轮的两个审查子代理。
- **标准 R-03（已修）**：验收清单 8 条逐条补上可独立复制的 `pnpm --filter @code-learn/server test` / `pnpm --filter @code-learn/executor test` 命令。
- **规格 R-01（转 07）**：`07-feedback-rendering.md` 新增验收行（见上）；探针证据在报告「规格轴 R-01 取证」。

**判据项处置**

- 标准 J-01 接受（一次性平台错误诊断走 stderr，保证测试确定性，记入已知取舍）。
- 标准 J-02 已修：`docs/spec.md` §6.3 表格后补「`judge: compile` 的 `cargo build` 沿用同一组编译阶段预算（30 s 墙钟 / 20 s CPU / 2 GiB），没有运行阶段。」
- 标准 J-03 接受（规范没写 Test Label 长度上限，留 09 的 G4）。
- 标准 J-04 接受（与 executor 包既有先例一致，不本张重构）。
- 规格 J-01 已修（最小）：`loader.ts` 的 `labels` 改用 `Object.create(null)`；`realExecutor.ts` 用 `Object.hasOwn(labels, test.name)` 查标签，缺标签仍落 `test_error`（含 timeout 时）。新增 `loader.test.ts`「--labels-- 的键是 __proto__ / toString 这类名字时仍作为自己的标签保存」与 `realExecutor.test.ts`「测试名是原型链上的键（toString）且题库没有自己的标签 → test_error，不把原型函数当 Test Label」。
- 规格 J-02 接受（panic 原文保留，呈现规范化留给 07）。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
pnpm test ; echo "exit=$?"        # exit=0；executor 100 + server 80 + web 18 = 198 条
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0（三个包）
```

关键输出：`loader.test.ts (24 tests)`、`realExecutor.test.ts (18 tests)`、`routes.test.ts (5 tests)`、`realExecutor.integration.test.ts (7 tests)` 全绿；真容器 7 条均执行（未跳过）。

### 2026-12-15 第 2 / 3 轮复审（reviewer-standards-r2 / reviewer-spec-r2；reviewer-standards-r3 / reviewer-spec-r3）

**第 2 轮**：两轴通过，必修 0。标准 R-01 / R-02 / R-03 已修复核成立；规格 R-01 转 07 有效；第 1 轮判据处置均已回填，规格 J-01 的修法经变异核对能红（改回 `labels?.[test.name]` → server `1 failed | 79 passed`；改回 `{}` → server 失败；还原后 80 passed）。标准轴新增判据 J-05（报告「已核对成立」节的 server 数字 77 是第 1 轮快照，与修订后 80 不一致）；人 2026-12-15 批「已修」：报告该节补「第 1 轮快照；修订后 80，新增 3 条测试」，J-05 行回填状态与证据。

**第 3 轮**：两轴复核 J-05 证据成立，第 2 轮后只有报告/工单文本改动；回归全绿（executor 100 + server 80 + web 18 = 198；lint / typecheck / build 均 exit=0；真容器用例全部执行）。必修 0，判据 7 项全部有处置、无未处置项。报告：`.scratch/first-release/reviews/06-two-judging-modes-and-test-injection.md`。

**结论**：交付判据满足，`Status: ready-for-human`。
