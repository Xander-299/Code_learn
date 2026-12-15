# 02d-hidden-tests-and-two-phase 审查报告（第 1 轮）

Status: ready-for-human
固定点: `75832eafd6ee614ed83c317df8854ffa27491e0e`（HEAD；本次交付**未提交**，是工作树，与 02b/02c 同一未提交批）
审查日期: 2026-12-15
审查范围: 新增 `packages/executor/src/hiddenTests.ts`、`src/hiddenTests.test.ts`；修改 `src/worker.ts`（注入 + 第二段 cargo 调用 + `runHiddenTests`）、`src/driver.ts` 与 `src/protocol.ts` 的注释、`src/driver.test.ts`（换占位用例 + 五条新用例）、`packages/executor/README.md`（新节 + 表格 + 留白清单）；工单本身
未纳入: 02b/02c 已审过的文件里 02d 未触碰的逻辑（`parseCompile` / `parseLibtest` / `buildFeedback` 一行未改，`protocol.ts` 只动注释）；`.scratch/executor-contract/spec.md` 只读引用

结论: **不通过（第 1 轮）→ 通过（第 3 轮）** —— 必修 2 项已修复核，判据 7 项全部处置（7 修），现 `Status: ready-for-human` 等人合并

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是「看起来不对但需要判断」，不阻塞交付，但每一条都要有处置。
> 流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。
> 规格轴的结论是**通过**（必修 0 项）：工单验收 7 项与规格「编译与运行必须分两次调用」「注入与过滤」两节逐条对照无缺失；9 条自述偏离逐条核对属实（含「命令不带过滤器不是偏离、是两节合读的正确实现」的判定）；运行命令与 ADR 0006 语义等价。不通过由下面两条必修决定。
> 审查者亲测回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`，executor 61 条（协议缝 9 条对真容器）全绿。

## 开工前读这些

1. `AGENTS.md`、`GLOSSARY.md`（**Hidden Test** 与 **Test Label** 两条及 `_Avoid_`）、本工单、规格 `.scratch/executor-contract/spec.md` 的**「编译与运行必须分两次调用」**与**「注入与过滤」**两节。引到的 ADR：0006（单文件 bin crate、追加注入、`use super::*`、只跑注入模块）、0009。
2. 把工单 `Status:` 改回 `claimed` 再动手。
3. 只修下面**必修**两项。判据项不要顺手改——处置由人定，混进同一批 diff 会让这一轮「为什么变」说不清。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 标准 | `docs/spec.md:271`；工单「发现但没动的」第 8 条（`:138`） | 技术参考与本张交付**事实冲突**：`docs/spec.md` §6.2 第 3 步仍写单次 `cargo test __hidden_tests -- --test-threads=1`，而本张交付的是两次调用（先 `--no-run --message-format=json` 取诊断，编译成功才跑第二段）。`docs/file-layout.md:41`：「技术参考（是什么、协议、字段、上限）｜`docs/spec.md`｜只有这一份；**改协议和数据结构先改它**」；`:60`：「一个事实只在一处写全」。工单偏离第 8 条已登记冲突，但转出去的「收口 `docs/spec.md` 的那张票」**没有编号**——`code-review-loop.md:19`：必修项「必须修，或**明确转出**到另一张工单」，未具名的转出等于不转。 | 二选一：(a) 本张顺手把 §6.2 第 3 步改成两次调用的说法（本张没有改协议形状，只是把技术参考拉回与契约一致；§6 的「gVisor 容器」问题属 02c 登记在案的另一条，不混进来）；(b) 建一张具名工单（如 `.scratch/first-release/issues/02g-spec-doc-reconcile.md`）承接 §6 全部冲突，工单偏离第 8 条改写「转 02g」。 | `docs/spec.md:271` 不再与两次调用冲突（或新工单文件存在且本工单偏离第 8 条写了它的编号）；执行器代码不动 | 已修 | 选 (a)：`docs/spec.md` §6.2 第 3 步改为「先跑 `cargo test --no-run --message-format=json` 只做编译，诊断从这个调用的 JSON 流里取；编译成功后再跑 `cargo test --offline -- --test-threads=1 __hidden_tests`，只跑我们那个模块」；工单「发现但没动的」第 8 条同步改为已按 R-01 修订并保留「§6 的 gVisor 容器是 02c 登记的另一条」；执行器代码未动 |
| R-02 | 标准 | 工单 `:17`（验收第 7 条） | 验收声称与代码不符：「`src/driver.test.ts` 的『协议缝：真容器 + 真编译器』**整组**都以 `runInSandbox()` 起真容器」。实际（审查者亲读）：9 条用例里 7 条走 `runInSandbox()`（`:115`、`:135`、`:208`、`:235`、`:265`、`:280`、`:306`），但「worker 启动先报 ready…」（`:155`）与「容器以无网络、cap 全丢、runc 启动」（`:182`）走的是 `openWorkerSession()`。`code-review-loop.md:117`：「**区分声称与核对**」——验收清单是判据区，声称必须与实况一致。 | 该条改为「7 条以 `runInSandbox()`、2 条以 `openWorkerSession()`，都起真容器、跑真 cargo」——或等价准确表述。代码不动。 | 工单验收第 7 条的表述与 `driver.test.ts` 的实际调用方式一致 | 已修 | 工单验收第 7 条（`:17`）改为「『worker 启动先报 ready…』与『容器以无网络、cap 全丢、runc 启动』两条用 `openWorkerSession()`，其余用例都用 `runInSandbox()`；两条路径都起真容器、跑真 cargo」，并去掉「整组都以 `runInSandbox()`」的错误声称；`grep -n 'runInSandbox(' packages/executor/src/driver.test.ts` 7 处、`grep -n 'openWorkerSession('` 2 处，与表述一致；代码未动 |

## 判据项

标准轴（J-01–J-05）与规格轴（J-06–J-07）各自独立编号，处置由人定。

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `src/worker.ts:131-139` ↔ `:144-160` | Duplicated Code：`compile: { outcome: compileOutcome, ms: compiled.ms, truncated: EMPTY_TRUNCATION }` 字面量在两个 return 里重复。 | 提一个局部常量（如 `const compilePhase = { outcome: compileOutcome, ms: compiled.ms, truncated: EMPTY_TRUNCATION }`） | 已修 | 采纳：worker 抽出 `compilePhase`（`worker.ts:127`）供两处 `buildFeedback` 共用；证据见工单「判据项处置」表 |
| J-02 | 标准 | `src/hiddenTests.ts:73` | Duplicated Code：`test.panic === undefined ? { name, status: test.status } : { ...test, name }` 两支等价——无 panic 的 TestResult 本来就没有 `panic` 键，spread 出来就是 `{ name, status }`。 | 恒写 `{ ...test, name }`（保留一个红测支撑：现有「通过/失败与 panic 都留着」用例 `hiddenTests.test.ts:61-74` 已断言两种形状） | 已修 | 采纳：`hiddenTests.ts:73` 恒写 `{ ...test, name }`；`hiddenTests.test.ts` 8 条全绿 |
| J-03 | 标准（文档） | `packages/executor/README.md:50-54` ↔ `:93-97` | Duplicated Code（文档）：「本张（02d）之后仍然明确留白」三条 bullets 与文末「还没有的」前几条几乎逐条重复（02e 预算/截断、02f 各写两遍）。`docs/file-layout.md:60`：「一个事实只在一处写全，其它地方链接过去」。02b/02c 修订时同一份 README 已有先例（只留「还没有的」清单）。 | 留白清单合并进「还没有的」一处（或留白处只链接过去），一处写全 | 已修 | 采纳：README 删除重复的留白 bullets，`README.md:50` 只留指路句，清单只在 `:89`「还没有的」一节；02e/02f 一项不重复 |
| J-04 | 标准 | `src/hiddenTests.ts:49`、`:62`、`:72` | 措辞触碰 GLOSSARY `_Avoid_`：「把 libtest 回来的**测试名**收回成测试函数名」「**测试名**里只有模块前缀」。GLOSSARY.md:41：Test Label 条 `_Avoid_: 提示, 测试名, test name, text`。此处指的确实是 libtest 全名而非 **Test Label**，不构成02c 那种硬违规（语义不同），但 02c 审查把「包内 _Avoid_ 词零命中」立成了标准，且「libtest 全名」更准确。 | `:49` 改「libtest 的全名」，`:62`/`:72` 的文案与测试断言改「libtest 名」或「全名」（`hiddenTests.test.ts` 对应断言文案同步） | 已修 | 采纳：`:49` 改「libtest 回来的全名」，`:72` 改「libtest 全名里只有模块前缀」；`grep -rn '测试名' packages/executor` 零命中；测试断言 `只有模块前缀` 仍匹配 |
| J-05 | 标准 | `src/worker.ts:57`（`EMPTY_TRUNCATION`） | Mysterious Name（轻）：名字读作「空截断」，语义是「本张不截断，恒 false」。注释已解释，判断题。 | 接受，或改名 `NOT_TRUNCATED` | 已修 | 采纳改名：`worker.ts:57` 起 `NOT_TRUNCATED`，`:127`、`:159` 两处使用；`EMPTY_TRUNCATION` 零残留 |
| J-06 | 规格 | `src/hiddenTests.ts:39` ↔ 工单 `:26`、README 的「测试代码**原样**进去」 | 「测试代码原样」言过其实：实现里 `tests.code.trimEnd()` 会剥掉尾部空白。行为无害（拼出的 block 本来就在末尾补 `\n`），但「原样，不重新缩进」的声称与代码不符，且没有单测钉住 `trimEnd` 的存在。 | 二选一：去掉 `trimEnd()` 做到字面意义的原样；或把「尾部空白被剥掉」写进工单/README 的表述并补一条单测钉住 | 已修 | 采纳第一种：`hiddenTests.ts:39` 改为 `const body = tests.code`，不再 `trimEnd()`，注释同步；`hiddenTests.test.ts` 的「测试代码原样进去」等 8 条全绿 |
| J-07 | 规格 | 工单偏离清单 | 偏离清单漏登记两处（均为 02c J-01 同类纪律）：① `worker.ts:54` 的 `MAX_OUTPUT_BYTES = 8 MiB` 自保上限——02c 收口时已把它写进 02c 工单偏离第 12 条，本张新增的偏离清单没有继承这条；② 偏离第 3 条说「过滤器是子串匹配…宁可说判不了」，未提「过滤器子串匹配也可能**漏跑**学员恰好以注入模块名命名的场景」——审查确认无假绿路径（多跑落 `test_error`），但偏离清单可补一句过滤器语义。 | ① 在偏离清单补一条（或注明「沿用 02c 偏离第 12 条」）；② 可选补过滤器子串语义一句 | 已修 | 采纳：工单偏离清单新增第 10 条（8 MiB 自保，沿用 02c 第 12 条）；第 3 条补「注入模块里的每条测试全名都含模块前缀，过滤器不会漏掉它们；子串匹配只可能多跑」 |

## 已核对成立（下一轮不要重做）

- **验收 7 项的判据成立**——规格轴逐条对照：注入追加（`hiddenTests.ts:31-46`，单测 `hiddenTests.test.ts:22-49` 三条 + `driver.test.ts` 真编译器钉 `src/main.rs:2:20` 与 `lineStart 2 / columnStart 20`）、编译失败不进运行（`worker.ts:130` 判据 + 用例断言 `runMs === null`、`tests` 空、`compileMs > 0`）、全绿/单失败/学员测试不判定/耗时分开（`driver.test.ts` 四条真容器用例断言与工单描述一致）、CI 门控沿用 `probeSandbox()`。
- **规格两节逐条满足**——第一次调用 `cargo test --no-run --message-format=json`、诊断只从 JSON 流取（`worker.ts:115`、`:123`）；编译成功才进第二段（`:130`）；第二段 `cargo test --offline -- --test-threads=1 <模块>`（`:176`）——规格 `spec.md:93` 原文不带过滤器，但「注入与过滤」`:104` 与 ADR 0006（`cargo test __hidden_tests`）要求带，两节合读的实现正确，**不是偏离**；模块放 `--` 之后作 libtest 过滤器与 ADR 的 cargo 层过滤器同为子串匹配、语义等价。
- **行号保证经两种方式钉住**——单测断言「前 N 行逐行相同」+ `startsWith(SOURCE)`；末行无换行补 `\n\n` 有专门用例（`hiddenTests.test.ts:44-49`）；真编译器用例钉 `2:20` 不漂。
- **守卫与状态分界正确**——`readHiddenTestResults`：0 tests → 原因（关上了 02b 留下的 `running 0 tests → passed` 洞，红测 E 可复现）；混进非模块测试 → `test_error`（无假绿路径：过滤器只会多跑不会漏跑）；`tests: null` → 只编译、`runMs: null`，与 02c 行为一致；已是 `test_error` 的不二次判定（`worker.ts:190`）。
- **红测 A–E 逐条对应真实代码位置**——slice 去前缀、模板串、去 module 过滤、`runMs` 断言、`tests.length === 0` 守卫，均存在且能红；E 的第二条正是 02b 审查留给本张的洞的复现。
- **术语其余部分**——02c 定下的「包内 `_Avoid_` 词零命中」除 J-04 三处「测试名」外无新命中；「真容器」沿用 R-01 修复后的表述；`excerpt` / `messageOf` 复用 `src/text.ts`，无 02c J-04 那种重复回潮；`EMPTY_TRUNCATION` 收掉两段手写字面量。
- **9 条自述偏离逐条属实**（规格轴）——偏离 1 的依据（契约示例 `fn a()` → `"name":"a"`、GLOSSARY Test Label「按测试函数名对应」）、偏离 2（02b 工单留洞属实）、偏离 4（`docs/spec.md:218` 的 `stdout:""`）、偏离 8（`docs/spec.md:271` 冲突属实，即 R-01）等，理由均与原文相符。
- **演示与证据可复跑**——审查者亲测：四条命令 `exit=0`；executor 61 条全绿（协议缝 9 条对真容器，`hiddenTests.test.ts` 8 条 CI 内跑）；工单贴的 `test_failed` 形状（`doubles_negative_numbers` failed + panic、`doubles_small_numbers` passed）与代码断言一致。

## 复核清单（给下一轮）

- [ ] R-01：`docs/spec.md:271` 与两次调用的说法一致，或具名承接工单存在且本工单偏离第 8 条写明编号
- [ ] R-02：工单验收第 7 条改为 7 + 2 的准确表述
- [ ] 回归：`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 四条 exit 0；协议缝 9 条对真容器全绿；`hiddenTests.test.ts` 8 条全绿；三条 `demo` 输出形状不变
- [ ] 判据项逐条有处置（人批）

## 轮次记录

| 轮 | 日期 | 必修 | 判据 | 结论 |
|---|---|---|---|---|
| 1 | 2026-12-15 | 2（R-01 spec.md 冲突未具名转出、R-02 验收声称不实） | 7（标准 5 + 规格 2） | 不通过 |
| 2 | 2026-12-15 | 0 | 0（判据 7 项仍待人处置） | 通过 |
| 3 | 2026-12-15 | 0 | 0（判据 7 项全部处置并复核：5 修 + 2 修） | 通过 |

## 第 2 轮复核（审查者，2026-12-15）

结论：**通过（必修 0 项）** —— 两项必修逐条闭环；判据 7 项仍待人逐条处置（见第 1 轮表，本轮未动）。`Status:` 写 `ready-for-human` 等人合并；判据处置不阻塞交付，但别忘了——「忘了处置」比「判据存在」更糟。

| ID | 声明 | 复核结论 | 依据（审查者亲核） |
|---|---|---|---|
| R-01 | 已修（选 (a)：本张改 `docs/spec.md` §6.2 第 3 步） | 已关闭 | `git diff HEAD -- docs/spec.md` 恰一行：`:271` 改为「先跑 `cargo test --no-run --message-format=json` 只做编译，诊断从这个调用的 JSON 流里取；编译成功后再跑 `cargo test --offline -- --test-threads=1 __hidden_tests`，只跑我们那个模块」——与执行器实现（`worker.ts:115`、`:176`）逐字一致，与契约「编译与运行必须分两次调用」一致；§6 其余位置（`:30`、`:258`、`:318`、`:332`、`:348` 的 gVisor 表述）按工单「发现但没动的」第 8 条（`:138`）的明确划界未动，属 02c 登记在案的另一条冲突。执行器代码零改动（`git status -- packages/` 仍是未跟踪整目录，无新增改动） |
| R-02 | 已修 | 已关闭 | 工单验收第 7 条（`:17`）现为「『worker 启动先报 ready…』与『容器以无网络、cap 全丢、runc 启动』两条用 `openWorkerSession()`，其余用例都用 `runInSandbox()`；两条路径都起**真容器**、跑真 `cargo`」——与 `driver.test.ts` 实况（grep：`runInSandbox(` 7 处、`openWorkerSession(` 含 import 共 3 处、调用 2 处）一致；「整组都以 runInSandbox()」的不实声称已消失 |

### 第 2 轮回归面（审查者亲测，WSL 原生盘，先 `scripts/sync-to-wsl.sh`）

- `pnpm lint` / `pnpm typecheck` / `pnpm build` 均 `exit=0`；`pnpm test` 合计 **72 条通过**（executor 61 / server 2 / web 9），协议缝 9 条对真容器全绿；`hiddenTests.test.ts` 8 条单独复跑全绿。
- **demo 形状不变**：`demo sandbox` → `compile_error` / `compileMs: 94`；`demo compile` → `compile_error`。
- **本轮 diff 面**：工作树新增的 `docs/spec.md` 一行（R-01 修复）与工单/报告记录，执行器包内无新改动；`.scratch/first-release/issues/02-sandbox-execution-contract.md` 是同步脚本从 Windows 带过来的既有文件（02 拆单前的母工单，2026-12-13 时间戳、`Status: ready-for-agent`），**不是**本张新建的承接工单——R-01 走的是修法 (a)，无需承接票。

### 第 2 轮新发现

无。

## 第 3 轮复核（审查者，2026-12-15）

结论：**通过（必修 0 项；判据 7 项全部处置并复核）** —— J-01～J-07 全部按审查者建议落地，逐条证据与代码实况相符；`Status:` 维持 `ready-for-human`，交人合并。工单 `## Comments` 的「判据项处置」记录（`:177-189`）与实况逐条对得上。

| ID | 处置 | 复核结论 | 依据（审查者亲核） |
|---|---|---|---|
| J-01 | 已修 | 已关闭 | `worker.ts:127` 抽出 `compilePhase` 局部常量，`:137`、`:150` 两处 `compile:` 字段共用；字面量不再重复 |
| J-02 | 已修 | 已关闭 | `hiddenTests.ts:73` 恒写 `{ ...test, name }`；三元已消失；`hiddenTests.test.ts:61-74` 的两种形状断言（带/不带 panic）仍全绿，行为未变 |
| J-03 | 已修 | 已关闭 | README `:50` 现为一句指路（「本张（02d）之后仍然留白的项见下面『还没有的』一节」）；`:89-94` 是唯一留白清单，02e/02f 各只写一遍——「一个事实只在一处写全」落实 |
| J-04 | 已修 | 已关闭 | `grep -rn '测试名' packages/executor` 零命中（02c 立的标准恢复）；`hiddenTests.ts:49` 改「libtest 回来的全名」、`:72` 文案改「libtest 全名里只有模块前缀」，语义更准 |
| J-05 | 已修 | 已关闭 | `worker.ts:57` 的 `NOT_TRUNCATED` 在位，`EMPTY_TRUNCATION` 零残留；「不截断」语义从名字可读 |
| J-06 | 已修 | 已关闭 | `hiddenTests.ts:39` 现为 `const body = tests.code`（`trimEnd()` 已去掉），`:38` 注释明确「不重新缩进、也不裁掉尾部空白」——字面意义的原样成立；包内 `trimEnd` 只剩两个解析器对 libtest 原文的既有用法（02b 范围） |
| J-07 | 已修 | 已关闭 | 工单偏离清单第 10 条（`:128`）登记 8 MiB 自保并回指 02c 第 12 条；第 3 条（`:121`）补「注入模块里的每条测试全名都含模块前缀，过滤器不会漏掉它们；子串匹配只可能多跑」——过滤器语义一句话写全 |

### 第 3 轮回归面（审查者亲测，WSL 原生盘，先 `scripts/sync-to-wsl.sh`）

- `pnpm lint` / `pnpm typecheck` / `pnpm build` 均 `exit=0`；`pnpm test` 合计 **72 条通过**（executor 61 / server 2 / web 9），协议缝 9 条对真容器全绿；`hiddenTests.test.ts` 8 条单独复跑全绿。
- **demo 形状不变**：`demo sandbox` → `compile_error` / `compileMs: 134`（真测值）；`demo run` → `test_failed`（`__hidden_tests::doubles_negative_numbers` FAILED + panic，与第 1 轮所见一致）。
- **本轮 diff 面**：改动只落在判据表点名的位置（`worker.ts` 常量名与抽取、`hiddenTests.ts` 三行、README 两处、工单偏离两条与处置记录），无越界改动，没有顺手动必修区或新增逻辑。

### 第 3 轮新发现

无。

## 判据项处置（实现者，2026-12-15）

按人批「J-01–J-07 处理一下」，七条全部采纳审查者建议并落地（J-01/J-02/J-03/J-04/J-05/J-06/J-07 均为已修）。逐条证据见上表与工单 `## Comments` 的「判据项处置」表。回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`，合计 72 条通过（executor 61 / server 2 / web 9），协议缝 9 条对真容器全绿。待审查者复核。
