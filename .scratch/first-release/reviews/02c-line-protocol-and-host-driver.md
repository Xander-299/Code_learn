# 02c-line-protocol-and-host-driver 审查报告（第 1 轮）

Status: ready-for-human
固定点: `75832eafd6ee614ed83c317df8854ffa27491e0e`（HEAD；本次交付**未提交**，是工作树）
审查日期: 2026-12-15
审查范围: 新增 `packages/executor/src/{protocol,worker,driver}.ts` 与 `src/{protocol,driver}.test.ts`；修改 `src/cli.ts`、`packages/executor/README.md`；`infra/executor-image/README.md` 的改动；工单本身（验收清单与 `## Comments`）
未纳入: 02b 的交付（`parseCompile` / `parseLibtest` / `buildFeedback` 及其测试、`fixtures/executor/**`、`eslint.config.js` 等配置）——它们已在 `reviews/02b-parsing-seam.md` 里审过，本张只把其输出当依赖读；`.scratch/executor-contract/spec.md` 与 `docs/spec.md` 只读引用

结论: **不通过（第 1 轮）→ 通过（第 3 轮）** —— 必修 2 项已修复核，判据 8 项全部处置（4 修 + 3 接受 + 1 修），现 `Status: ready-for-human` 等人合并

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是「看起来不对但需要判断」，不阻塞交付，但每一条都要有处置。
> 流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。
> 规格轴的结论是**通过**（必修 0 项）：工单验收 6 项与规格「协议」节逐条对照无缺失，11 条自述偏离逐条核对属实。不通过由下面两条必修决定。
> 审查者亲测回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`，executor 48 条（协议缝 5 条对真容器）全绿。

## 开工前读这些

1. `AGENTS.md`、`GLOSSARY.md`（尤其 **Execution Sandbox** 条的 `_Avoid_`）、本工单、规格 `.scratch/executor-contract/spec.md` 的**「协议」**一节（工单映射指派给 02c 的那一节）。引到的 ADR：0006（追加注入）、0009（runc 本地 / 禁止挂载）。
2. 把工单 `Status:` 改回 `claimed` 再动手。
3. 只修下面**必修**两项。判据项不要顺手改——处置由人定，混进同一批 diff 会让这一轮「为什么变」说不清。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 标准 | `packages/executor/src/driver.test.ts:10`、`:56`；`packages/executor/README.md:17`、`:74`；工单 `:13`、`:16` | 术语违反 GLOSSARY。「真沙箱」「对着真沙箱」用 _Avoid_ 词指代 **Execution Sandbox**。`GLOSSARY.md:61`：Execution Sandbox 的 `_Avoid_: 容器, 运行环境, 沙箱`。02b 审查的「已核对成立」明确把「包内与夹具 README 的 GLOSSARY `_Avoid_` 词零命中」当作已建立的标准，02c 的交付在包内重新引入了它。（`driver.ts:113` 的「规格『沙箱加固』」是**引用规格小节名**，不算；工单 `:3` 属 What to build、`:46`/`:101` 属贴出的运行证据，均不改。） | 包内四处改用「**Execution Sandbox**」「协议缝」或「真容器」（如 `协议缝：真容器 + 真编译器`）；工单 `:13`/`:16` 是实现者写的验收文字，一并改。改完 `driver.test.ts` 的用例组名会变，`## Comments` 里贴过的测试输出要注明「用例名已按 R-01 改」或重贴，不要让证据与代码对不上。 | `grep -rn '沙箱' packages/executor/src packages/executor/README.md` 除 `driver.ts:113` 的规格小节引用外零命中；工单验收清单区不再用「沙箱」指代 Execution Sandbox | 已修 | `grep -rn '沙箱' packages/executor/src packages/executor/README.md` 只剩 `src/driver.ts:113`（规格小节名引用）；`driver.test.ts` 组名改为「协议缝：真容器 + 真编译器」，`pnpm test` 里 5 条全绿；工单 `:13`/`:16` 已改，`## Comments` 加注并重贴本轮输出 |
| R-02 | 标准+规格 | `packages/executor/src/protocol.ts:232-238` | 响应行诊断的 `level` 只查 `typeof === 'string'` 就 `level as Diagnostic['level']` 断言过去（`:232`、`:238`），`"banana"` 之类的值会照单全收进 **Diagnostic**。`feedback.ts` 里级别枚举是 `'error' \| 'warning' \| 'note' \| 'help'`；同文件对 `status`（`RUN_STATUSES`）与 `tests[].status` 都按枚举拒绝，唯独 `level` 放行——「只做结构校验」的头注（`protocol.ts:7-9`）救不了它：同一份线上形状里，别的枚举字段都校了，这是唯一闸门（响应行的诊断不经过 `parseCompile`）。且 `packages/executor/README.md:43` 承诺「出现未收录的诊断级别……全都落成 `test_error`，不猜」，`protocol.ts:15-16` 自己写的约定也是「读不出来就是不认」。 | 与 `RUN_STATUSES` / `readTests` 同法：`level` 不在枚举内就返回人读的原因（如「响应行的诊断 level 未收录：x」）。 | `protocol.test.ts` 新增一条用例：诊断 `level` 为未收录值时 `readResult` 返回原因字符串；红测可复现（改回 `as` 断言该用例变红）。`grep -n 'level' packages/executor/src/protocol.ts` 里不再有无校验的断言式写入 | 已修 | `protocol.ts` 加 `DIAGNOSTIC_LEVELS` 校验（`error`/`warning`/`note`/`help`）；`protocol.test.ts` 新增「未收录的诊断 level 不认」；临时把校验换成 `false` 跑 `vitest run src/protocol.test.ts` → `1 failed, 12 passed (13)`，还原后 `13 passed (13)`；回归四条 `exit=0`（executor 49 / server 2 / web 9） |

## 判据项

标准轴（J-04–J-08）与规格轴（J-01–J-03）各自独立编号，处置由人定。

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 规格 | `src/worker.ts:45`（`MAX_OUTPUT_BYTES = 8 MiB`，`:41-44` 有注） | worker 自带一道 8 MiB 的隐式输出上限（`execFile` 的 `maxBuffer`），超限整条落 `test_error`——这是「资源上限」的行为，属 02e；偏离清单第 3 条声明了「`truncated` 恒为 false」，却没说 worker 已有这道与 256 KiB 规格值差两个数量级的自保上限。代码注释里有解释，但 `code-review-loop.md:95` 要求偏离在工单里点名。 | 工单偏离清单补一条（或并进第 3 条）：「worker 的 `maxBuffer` 8 MiB 是自保，不是规格的 256 KiB 执行截断；真截断是 02e」 | 已修 | 人批 2026-12-15（采纳审查者建议「现在修」）：工单偏离清单新增第 12 条；证据见工单 `:188` 起「判据项处置」表 |
| J-02 | 规格 | `src/worker.ts:119-123` | `writeCrate` 只覆盖 `Cargo.toml` 与 `src/main.rs`，同一 worker 会话第二次 `run` 时不清理 crate 里的其它残留。「每次 Run 的源码都是干净的」（规格 user story 15）按工单映射属 02f，跨 Run 复用也是 02f，但残留风险在单会话内已存在，工单「发现但没动的」没有点名。 | 写进工单「发现但没动的」，归 02d/02f 收口 | 已修 | 人批 2026-12-15：写进工单「发现但没动的」第 7 条；证据见工单「判据项处置」表 |
| J-03 | 规格 | `src/worker.ts:77`（配合 `driver.ts:250-251`） | 请求行读不出来时 `failure('', toolchain)` 回**空 `runId`** 的响应行，驱动的 `readResult` 会因 `runId` 不符再落一次 `test_error`——结果正确，但同一次失败出现两条原因日志，空 `runId` 也不在契约响应行的语义内。低危。 | 修法可选：请求读不出来时日志里带上原始行的 `excerpt`，响应保持现状（契约不许多带字段）；或把「请求行坏 → 空 runId 响应」写成 worker/驱动的约定注释 | 接受 | 人批 2026-12-15（采纳审查者建议）：结果正确、契约禁止响应行多带字段，空 `runId` 是唯一合法选择；双条日志只出现在「请求行本身坏」的罕见路径且两条原因都真实。`failure()` 处补一句约定注释即视为落地 |
| J-04 | 标准 | `src/driver.ts:354-367` ↔ `src/worker.ts:160-174`；`messageOf`（`driver.ts:378` ↔ `worker.ts:176`）；`excerpt`（`protocol.ts:310` 上限 120 ↔ `driver.ts:373` 上限 300，一个 trim 一个不 trim） | Duplicated Code：同一份字面 Feedback（`test_error` 形状）在 driver 与 worker 各手写一遍，`messageOf` 逐字相同，`excerpt` 已是四处（工单「没动的」第 6 条自曝，且点名「留给审查判」）。02b 的 J-03 当时接受的理由是「两个调用点，不为第三处提前抽象」——现在第三、第四处已出现。 | 接受并写明理由，或下一张（02d 要动 driver/worker）一起抽：`failureFeedback` 收进 `feedback.ts`（或包内小工具模块），`excerpt` 参数化上限 | 已修（转本轮落地） | 人批 2026-12-15：**现在抽**——`excerpt` 已是「同一概念四种实现」（两种上限、两种 trim 行为），漂移风险真实；02b 的 J-03 预约的「第三处出现时」已到，再推迟等于推翻上次处置。落地：`excerpt(text, limit)` 与 `messageOf` 收进共享模块，02b 两个解析器一起改（机械移动）；`failureFeedback`/`failure` 二选一收进 `feedback.ts`。修完送复核 |
| J-05 | 标准 | `src/protocol.ts:70`（`RUN_STATUSES` `export`）；`readRequest` 对 `tests`/`limits` 的完整校验（`:98` 起） | Speculative Generality（轻）：`RUN_STATUSES` 只被本文件使用却导出；`readRequest` 把 `tests`/`limits` 校得很全，而 worker 侧目前收到非 null `tests` 直接拒绝——校验暂无真实消费方。协议是契约、02d 马上要用，属可接受的提前量。 | 接受（写明理由），或去掉 `RUN_STATUSES` 的 `export` | 接受 | 人批 2026-12-15（采纳审查者建议）：协议文件是契约面，导出常量、把线上形状校全是本分；02d 一到就有真实消费方。代码不动 |
| J-06 | 标准 | `src/driver.ts` 的 `DriverOptions`（`docker`/`runtime` 等裸 `string`） | Primitive Obsession（轻）：docker 路径与 runtime 名用裸字符串，可收成小类型。规模小，接受即可。 | 接受或收小类型 | 接受 | 人批 2026-12-15（采纳审查者建议）：两个字段收 branded type 收益为负。代码不动 |
| J-07 | 标准 | `src/worker.ts:139-141` | Mysterious Name 倾向：「`error.code` 非 number 且无 signal」判 spawn 失败（ENOENT 等）的写法隐晦，注释虽解释了，但读者要自己拼出「这其实是 `execFile` 起不来」的语义。 | 抽 `isSpawnFailure(error)` 之类的命名谓词，注释随函数走 | 已修 | 人批 2026-12-15（采纳审查者建议「顺手修」）：抽 `isSpawnFailure` 命名谓词，注释随函数走，零行为变化；证据见工单「判据项处置」表 |
| J-08 | 标准 | `src/driver.test.ts:46`；工单 `:101` | 措辞：「构建见 sh docs/setup/smoke-rust.sh」里内嵌了整条命令，读起来像「构建见 sh …」多了个 `sh`。修代码后贴出的证据（工单 `:101`）要随之注明或重贴。 | 改成「构建命令见 `docs/setup/smoke-rust.sh`（`sh docs/setup/smoke-rust.sh`）」或等价形式 | 已修 | 人批 2026-12-15（采纳审查者建议「顺手修」）：跳过文案改写并给工单 `:101` 的证据加注；证据见工单「判据项处置」表 |

## 已核对成立（下一轮不要重做）

- **验收 6 项的判据成立**——规格轴逐条对照工单清单与规格「协议」节：请求行/响应行逐字段一致（含 `tests: null` 合法、`limits` 两数字、状态五值、`ready` 行、`runId` 配对、JSON Lines）；诊断 span 要求四字段齐全比规格示例（只列 `lineStart`/`columnStart`）严，与 02b 的 Feedback 类型一致，不算偏离。
- **五条协议缝用例真实存在且断言与工单描述一致**（审查者亲读）：`driver.test.ts` 的 `tests: null`、`2:20` 行列、`pair-a`/`pair-b` 配对、`docker inspect` 三项（`:149-151`：`NetworkMode=none`、`CapDrop` 含 `ALL`、`Runtime=runc`）、带 `tests` → `test_error`（`:159-175`）；`protocol.test.ts` 12 条与工单声称一致。跳过门控 `probeSandbox()`（`:30-54`）两条探测齐全、`console.warn` 走 stderr，不静默。
- **断言能红**——工单三条 sed 复红命令与代码对应（`--network=none` 在 `driver.ts`；`compile_error` 判定在 `parseCompile`；`runId !== expectedRunId` 在 `protocol.ts`）；其中 R-02 涉及的 `level` 校验修完应补第四条红测（见验收方式）。
- **数字不进验收清单**——耗时数字（compileMs 127 等）都在 `## Comments`，清单区合规；「1.3 GB」出现在跳过理由里属镜像大小判据，可接受。
- **11 条自述偏离逐条核对属实**（规格轴）——偏离 4 与 ADR 0009「禁止把宿主目录**挂进** Execution Sandbox」的表述相符（`cp` 非挂载）；偏离 6 与「worker 生命周期」属 02f 相符；偏离 8 与 `feedback.ts` 头注记载一致；唯偏离 3 有遗漏（8 MiB 隐式上限未点名，见 J-01）。
- **演示与证据可复跑**——审查者在 WSL 原生盘亲跑：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 四条 `exit=0`，executor 48 条全绿（协议缝 5 条真容器真编译）；工单声称的演示文件 `fixtures/executor/cases/compile-error/main.rs` 存在。
- **术语其余部分**——`driver.ts:113` 的「沙箱加固」是规格小节名引用；包内其余 _Avoid_ 词（报错/错误信息/测试用例/题目/案例/评分/答案/试运行）零命中。

## 复核清单（给下一轮）

- [ ] R-01：`grep -rn '沙箱' packages/executor/src packages/executor/README.md` 只剩 `driver.ts:113` 的规格小节引用；工单清单区与测试组名不再用「沙箱」；`## Comments` 的证据与新用例名对得上
- [ ] R-02：`protocol.test.ts` 新用例「未收录 level → 原因字符串」在位，且把校验改回 `as` 断言时它会红；`status`/`tests[].status`/`level` 三处枚举校验样式一致
- [ ] 回归：`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 四条 exit 0；协议缝 5 条对真容器全绿；两条 `demo` 命令输出形状不变
- [ ] 判据项逐条有处置（人批）：不要求清零，但「忘了处置」比「判据存在」更糟

## 轮次记录

| 轮 | 日期 | 必修 | 判据 | 结论 |
|---|---|---|---|---|
| 1 | 2026-12-15 | 2（R-01 术语、R-02 level 枚举） | 8（标准 5 + 规格 3） | 不通过 |
| 2 | 2026-12-15 | 0 | 0（判据 8 项仍待人处置） | 通过 |
| 3 | 2026-12-15 | 0 | 0（判据 8 项全部处置并复核：4 修 + 3 接受 + 1 修） | 通过 |

## 第 2 轮复核（审查者，2026-12-15）

结论：**通过（必修 0 项）** —— 两项必修逐条闭环；判据 8 项仍待人逐条处置（见第 1 轮表，本轮未动）。按闭环流程，`Status:` 写 `ready-for-human` 等人合并；判据处置不阻塞交付，但**别忘了**——「忘了处置」比「判据存在」更糟。

| ID | 声明 | 复核结论 | 依据（审查者亲核） |
|---|---|---|---|
| R-01 | 已修 | 已关闭 | 包内 grep 实况：`grep -rn '沙箱' packages/executor/src packages/executor/README.md` 只剩 `src/driver.ts:113`（规格小节名引用，按第 1 轮判定不算）；`driver.test.ts:10`、`:56` 与 README `:17`、`:47`、`:74` 均已改「真容器」；工单验收清单 `:13`、`:16` 已改，`:46` 的旧输出按 `:57` 的加注说明为修订前记录；修订记录 `:155-158` 与实况一致 |
| R-02 | 已修 | 已关闭 | `protocol.ts:87` 的 `DIAGNOSTIC_LEVELS` 与 `feedback.ts:32` 枚举一字不差；`:243-244` 按枚举拒绝并返回人读原因，`level as Diagnostic['level']`（`:252`）在枚举校验之后，不再是绕过闸门的断言；`protocol.test.ts:74-80` 新用例在位且断言与返回文案逐字一致。红测审查者亲自复现：把 `:243` 的枚举校验换成 `false` 后 `vitest run src/protocol.test.ts` → **1 failed / 12 passed**（「未收录的诊断 level 不认」变红），还原后 **13 passed**——断言能红成立。实现者声称的红测（工单 `:164`）与实测一致 |

### 第 2 轮回归面（审查者亲测，WSL 原生盘，先 `scripts/sync-to-wsl.sh`）

- `pnpm lint` / `pnpm typecheck` / `pnpm build` 均 `exit=0`；`pnpm test` 合计 **60 条通过**（executor 49 / server 2 / web 9），协议缝 5 条对真容器全绿，用例组名已是「协议缝：真容器 + 真编译器」。
- **dist 闸门**——编出的 `dist/protocol.js` 对 `level: "banana"` 的响应行返回原因字符串（闸门随构建产物生效，协议缝真测的是编好的 JS）。
- **无越界改动**——本轮 diff 只落在报告点名的位置（`driver.test.ts` 两处、README 三处、`protocol.ts` 校验、`protocol.test.ts` 一条新用例、工单与本文档的记录），没有顺手改判据项或重构。
- 工单 `## Comments` 的「第 1 轮修订」记录（`:151-186`）与代码实况逐条相符，含测试计数 48 → 49 与组名变更的加注。

### 第 2 轮新发现

无。

## 判据项处置批注（人，2026-12-15）

采纳审查者 2026-12-15 的建议：**J-01、J-02、J-07、J-08 现在修；J-03、J-05、J-06 接受；J-04 现在抽**（含 02b 两个解析器的机械移动，修完送复核）。落地由实现者窗口执行，逐条证据回填进工单 `## Comments` 的「判据项处置」记录，并按第 2 轮复核同样方式送审。**J-04 修完前 `Status:` 不动**（仍是 `ready-for-human`），J-04 落地复核通过后一并交人合并。

## 第 3 轮复核（审查者，2026-12-15）

结论：**通过（必修 0 项；判据 8 项全部处置并复核）** —— J-01/J-02/J-04/J-07/J-08 已修、J-03/J-05/J-06 接受，逐条证据与代码实况相符；`Status:` 维持 `ready-for-human`，交人合并。工单 `## Comments` 的「判据项处置」记录（`:192-216`）与实况逐条对得上。

| ID | 处置 | 复核结论 | 依据（审查者亲核） |
|---|---|---|---|
| J-01 | 已修 | 已关闭 | 工单偏离清单第 12 条（`:143`）在位，写明 8 MiB 自保与 256 KiB 执行截断的数量级区别；`MAX_OUTPUT_BYTES` 常量与 `execFile` 调用如记录 |
| J-02 | 已修 | 已关闭 | 工单「发现但没动的」第 7 条（`:153`）在位，归 02d/02f；`writeCrate` 行为未改（只覆盖两份文件），与记录一致 |
| J-03 | 接受 | 已关闭 | `worker.ts:80-81` 的约定注释在位（「请求行读不出来…只能回空 runId…两条原因日志都真实，不当重复」），与处置理由一致 |
| J-04 | 已修 | 已关闭 | **唯一出口**：`grep -rn 'function excerpt\|function messageOf\|function failureFeedback' packages/executor/src` 只剩 `text.ts:7`、`:15` 与 `feedback.ts:69`；四处 excerpt 全部改为共享调用（parseCompile 2 处 / parseLibtest 4 处 / protocol 6 处 / driver 2 处，上限 120/300 与原实现一致）；02b 两个解析器的移动是机械的（调用点上限、文案逐字未变，`pnpm test` 49 条全绿）。`text.ts:13` 明示「不 trim，调用方自己先 trim」，driver 两处 `excerpt(x.stderr.trim(), 300)` 保留了原 trim 语义。`driver.ts` 与 `worker.ts` 的 `failure`/`failureFeedback` 手写体已删，统一 import 共享份 |
| J-05 | 接受 | 已关闭 | `RUN_STATUSES` 导出与 `readRequest` 校验未动，与人批理由一致 |
| J-06 | 接受 | 已关闭 | `DriverOptions` 未改 |
| J-07 | 已修 | 已关闭 | `worker.ts:166` 的 `isSpawnFailure` 定义、`:144` 的调用在位；`:162-165` 的注释把「`code` 是字符串、无 signal = 没起来；数字退出码/有 signal = 交给解析器」讲清了；判定条件与原写法逐字相同（`typeof error.code !== 'number' && error.signal === undefined`），零行为变化 |
| J-08 | 已修 | 已关闭 | `driver.test.ts:46` 改为「构建命令见 docs/setup/smoke-rust.sh：sh docs/setup/smoke-rust.sh」；工单 `:111` 的旧证据加注在位（「这是 J-08 修订前的跳过文案」） |

### 第 3 轮回归面（审查者亲测，WSL 原生盘，先 `scripts/sync-to-wsl.sh`）

- `pnpm lint` / `pnpm typecheck` / `pnpm build` 均 `exit=0`；`pnpm test` 合计 **60 条通过**（executor 49 / server 2 / web 9），协议缝 5 条对真容器全绿。
- **三条 demo 输出形状不变**（J-04 抽取的回归面）：`demo compile` → `compile_error` / `compileMs: 0`；`demo run` → `test_failed`（panic 文本、`tests[].status: failed` 与第 1 轮所见一致）；`demo sandbox` → `compile_error`、`compileMs: 115`、spans 指到 `lineStart 6` / `lineStart 5`——与工单 `## Comments` 贴的形状一致。
- **共享 `excerpt` 边界实测**（dist 产物）：恰等于 `limit` 时原样返回（120 字符）、超 1 切断加省略号（121 字符）、空串返回空串——与原四处实现的语义一致，无 trim 侧写。

### 第 3 轮新发现

无。判据项「发现但没动的」第 6 条（excerpt 四处）随 J-04 落地自然消解，工单 `:152` 已加处置回指。
