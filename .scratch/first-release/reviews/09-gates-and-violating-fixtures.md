# 09-gates-and-violating-fixtures 审查报告（第 1 轮）

Status: ready-for-human
固定点: f2d43661917c3449a3b8e4a8c7a3eefc946a91de（交付未提交，是工作树）
审查日期: 2026-12-16
实现者: 主代理（DeepSeek Harness 会话模型）
审查者: 标准轴 reviewer-standards-r1（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-r1（workbuddy-own/hy4flash）
审查范围: 本张 09 的交付：`.github/workflows/ci.yml`、根 `package.json`、`apps/server/package.json`、`apps/server/src/curriculum/{gates.ts,gateRunner.ts,verify.ts,verify-cli.ts,gates.test.ts,gates.integration.test.ts}`、`curriculum/zh/chapters/ownership/ownership-01.md`、`infra/executor-image/{Dockerfile,README.md}`、`fixtures/curriculum-gates/**`、`README.md` 中关于 `pnpm verify:curriculum` 的段落、`docs/spec.md` 中 §4/§9 的「七条」措辞、工单 09 自身。
未纳入: 工单 08 的未提交改动（`.scratch/first-release/issues/08-*.md`、`.scratch/first-release/reviews/08-*.md`、`apps/server/src/curriculum/{loader.ts,loader.test.ts,types.ts}` 的 08 hunk、`apps/server/src/run/**`、`apps/web/**`、`docs/spec.md` 的 08 hunk、`README.md` 的 08 hunk），以及 01–08、10–12 的其他既有交付。

结论: 通过 —— 第 1 轮必修 0 项、判据 10 项（5 项已修、5 项接受）；第 2 轮必修 0 项、新增判据 1 项（人批示接受）；交付判据满足

> 两个轴分开跑（标准轴 / 规格轴），结论不合并、不重排。**必修**只有两种：违反本仓库写明了的规范，或规格要求缺失/做错；**判据**是看起来不对但需要判断，不阻塞交付，但每一条都要有处置。流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/agents/` 下规则、`docs/file-layout.md`、`docs/adr/` 下与本张相关的 ADR，以及交付文件的直接引用方。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、工单 09、`.scratch/first-release/spec.md`、`docs/spec.md` 的「3. 题库格式」「4. 门禁（CI）」及 G1–G7 相关 ADR、`docs/specs/0001-first-release.md` 的 Testing Decisions 与题库/判定相关决策；至少读 ADR 0004、0005、0006、0008、0009。
3. 两个轴都是只读：只把发现作为最终回答交回，不修改仓库里的任何文件。规格轴的突变实验只在 WSL `/tmp` 副本进行并已删除。

## 必修项

两轴均 **0 项**。

| ID | 轴 | 位置 | 问题（引用标准/规格原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| — | — | — | 无必修项 | — | — | — | — |

## 判据项

### 标准轴（reviewer-standards-r1）

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `apps/server/src/curriculum/gates.ts:383-533` vs `loader.ts:98-374` | **Duplicated Code**：`readIndex` / `splitRawSections` / `extractFence` / `parseLabels` 校验 / `isRecord` 与 loader 的对应函数各写一份（`isRecord` 在 gates/gateRunner/loader 三处）。注释解释了「loader 首错即抛」的动机，但规则细节（如 labels 空名/非空串校验、fence 语法）已经开始双轨演化：gates 版没有 loader 的无原型对象处理（`gates.ts:707` 用普通 `parsed` 当 labels，靠 `Object.hasOwn` 规避，而 `loader.ts:436` 用 `Object.create(null)`）。将来改一处漏一处的风险真实存在。 | 接受现状但加一行注释互相指向；或抽 `rawParse.ts` 共享底层解析（不阻塞）。 | 接受 | 人 2026-12-16 批示接受：静态门禁需要逐条收集全部违规，保留独立的原始解析，已知重复留待以后有第三处需求时再抽。 |
| J-02 | 标准 | `.github/workflows/ci.yml:30` | **Duplicated Code / Mysterious Name**：镜像 tag `code-learn/executor:rust1.83.0-node26.15.0` 在 ci.yml 硬编码，与 `packages/executor` 的 `DEFAULT_IMAGE`（`gateRunner.ts:92` 依赖它）是同一事实的两份。若升级镜像只改了一处，CI 构建的镜像与门禁/集成测试要找的镜像不一致时，`gates.integration.test.ts` 的 `probeSandbox` 会**静默跳过**——恰好是本工单要治的「永远绿的检查」的变体。 | 接受（YAML 取不到 TS 常量），或在工单/镜像 README 写明「改 tag 必须同步 ci.yml」；下一张升级镜像的工单里把这条列为验收点。 | 已修 | 人 2026-12-16 批示已修：`.github/workflows/ci.yml` 写明同步点，`infra/executor-image/README.md` 升级步骤补 tag 同步；`gates.test.ts` 新增「CI 构建的镜像 tag 与门禁默认使用的 DEFAULT_IMAGE 一致」。证据：`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts` → 16 passed。 |
| J-03 | 标准 | `apps/server/src/curriculum/gateRunner.ts:18-36` | **Duplicated Code**：容器加固常量（tmpfs、pids、内存、OOM、user 10001）与 `CARGO_TOML` 的单文件 bin 形状，和 `packages/executor` 的 worker 是同一套口径的第二份拷贝。executor 侧改加固参数时这里是 Shotgun Surgery 点。 | 同上：在两处注释里互指（gates 侧已有部分注释），升级时一起改。 | 接受 | 人 2026-12-16 批示接受：G7 需要独立的加固容器入口，接受与 executor 的常量重复，升级时一起核对。 |
| J-04 | 标准 | `fixtures/curriculum-gates/README.md:12-16` | `docs/file-layout.md:60`「一个事实只在一处写全，其它地方链接过去」：锁定镜像 tag、`rustc 1.83.0` 与运行命令在 `infra/executor-image/README.md`、工单 09、本 README 三处复述。README 已带「见 `infra/executor-image/README.md`」的链接，算轻。 | 接受；或把工具链段缩成纯链接。 | 接受 | 人 2026-12-16 批示接受：违规语料 README 保留简短自包含说明，便于单独阅读。 |
| J-05 | 标准 | `apps/server/src/curriculum/gates.test.ts:355` | **Mysterious Name**：`join(FIXTURES, '..', '..', 'curriculum', 'zh')` 靠数 `..` 表达「仓库根下的真实题库」，与上方 `FIXTURES` 的构造方式不一致，读者要心算层级。 | 抽一个 `REPO_ROOT` 常量（`gates.integration.test.ts:22` 已有同款 `REPO`，两文件还可共用）。 | 已修 | 人 2026-12-16 批示已修：`gates.test.ts` 与 `gates.integration.test.ts` 都改用 `REPO_ROOT` 统一路径构造。证据：`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts` → 16 passed；`pnpm --filter @code-learn/server typecheck` exit 0。 |
| J-06 | 标准 | `apps/server/src/curriculum/gates.ts:99/170/238` | **Speculative Generality（轻）**：`expectedToolchain` 形参三个 evaluate 函数都带默认值，但仓库内没有任何调用方传过第二实参（测试也只用默认）。当前无害，若没有「换镜像时注入期望」的近期计划，属提前抽象。 | 接受（升级镜像工单可能真用它）；否则删参，直接用 `PINNED_RUST_TOOLCHAIN`。 | 接受 | 人 2026-12-16 批示接受：保留注入点，供镜像升级时替换期望版本。 |

### 规格轴（reviewer-spec-r1）

> 审查者自行更正：早先一条关于 `judge` 的 `source` 未被断言的 J 项已撤回（`gates.test.ts:151-165` 已有 `seen` 断言覆盖 tests/compile）；以下为更正后的最终 4 项。

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 规格 | `apps/server/src/curriculum/gates.ts:118-127,343-346`；`apps/server/src/curriculum/gates.integration.test.ts:87-108` | 实际脚本从容器取的是 `rustc --version` 完整输出，但 `matchesToolchain` 接受裸 `rustc 1.83.0` 或 `rustc 1.83.0 (...)`，集成测试也没有单独断言输出必须带 commit/date；工单验收第 2 条写的是「断言实际工具链是 `rustc 1.83.0`（完整输出带 commit 与日期）」。 | 加一条正则断言（如 `/^rustc 1\.83\.0 \(.+\)$/`）或收紧匹配；验收：集成测试对真实工具链输出断言含 commit/date。 | 已修 | 人 2026-12-16 批示已修：`matchesToolchain` 收紧为完整 `rustc 1.83.0 (commit date)` 形式，裸版本号失败；新增单元断言与真沙箱测试「真沙箱报告的 rustc 是完整锁定输出（含 commit 与日期）」。证据：`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts` → 21 passed。 |
| J-02 | 规格 | `apps/server/src/curriculum/gates.ts:176,334-341` | G6 用规范化后完整 solution 子串检测；全同函数但变量名/空白大改的 Starting Code 可能不被抓；规格是「正文不得出现」所以不阻塞。 | 判据式记录/评估更严格规范化；验收：增合约样本。 | 已修 | 人 2026-12-16 批示已修：G6 改为忽略空白/注释、把标识符统一占位后的 token 序列子串检测；新增单元「改了空白、注释与标识符名字的整段抄写仍变红」与违规样本 `renamed-copy`。证据：同一测试命令 → 21 passed；G6 真沙箱语料 3 项失败均命中。 |
| J-03 | 规格 | `apps/server/src/curriculum/gates.ts:212-229` | G6 把 `timeout` / `test_error` 判为「无法证明未解」是比 G6 字面更严，但受 M4「Starting Code 都必须编译失败或测试失败」支持。 | 建议：接受当前更严判定，并在工单 Comments 点名。 | 接受 | 人 2026-12-16 批示接受：保留更严判定，工单 Comments 的偏离第 3 条已点名。 |
| J-04 | 规格 | `fixtures/curriculum-gates/cases.json:30-49` | G3 的 `compile-with-tests` 同时含合法 `--labels--`，所以相同 labels 漂移不会被 G3 独立观测；但 G3 双向判据已由 G4 覆盖，工单只要求每条门禁有样本。 | 可选拆开 compile 带 tests 与 compile 带 labels 两样本；验收：`cases.json` 增项且测试变红。 | 已修 | 人 2026-12-16 批示已修：G3 违规语料新增 `compile-with-labels`（只带 `--labels--`），`cases.json` 与 README 同步。证据：`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts` → 16 passed，G3 期望失败项 4 条全中。 |

## 已核对成立（下一轮不要重做）

### 标准轴

- **必修 0 项**：未发现违反写明规范之处。
- **ADR 0009 加固清单**：无网络、`--cap-drop=ALL`、只读根、tmpfs 上限、pids/内存/OOM、非 root、不挂宿主目录，在 `gateRunner.ts:146-181` 全部保留。
- **ADR 0005 锁定工具链**：Dockerfile 不另选工具链，`rustup component add clippy rustfmt` 跟随 `rust:1.83-slim-bookworm`；G2/G6/G7 都断言实际 `rustc 1.83.0`（`gates.ts:118/202/257`、`gates.integration.test.ts:90`）。
- **file-layout**：`fixtures/curriculum-gates/` 有 README（来源、工具链、运行、重录方式），符合 `fixtures/<subsystem>/` 规则；无新顶层目录。
- **规格笔误修正**：`docs/spec.md` §4/§9「六条→七条」与 ADR 0004 的七条清单一致；G1–G7 判据未改，只修了笔误，符合工单点名的偏离流程。
- **题库内容修正**：`ownership-01.md` 的期望值修正（`"world"`→`"hello"`）与 Goal「长度相同时返回先出现的那个」及参考解的严格 `>` fold 一致。
- **审查者亲跑（WSL 原生盘）**：`pnpm verify:curriculum` exit=0、`✓ G1…G7`、`7 条通过`；`gates.test.ts` 14/14 通过；`g4-label-mismatch` 夹具正确退出码 1。实现者声称的输出可复现。

### 规格轴

- 五条验收逐条静态核对成立；G1–G7 判据逐条对应：G1 `gates.ts:536-612` 双向查索引/磁盘/重复；G2 `gates.ts:96-165` 在默认 `runc`/锁定镜像执行并查 toolchain/status/tests；G3 `gates.ts:614-666` 双向；G4 `gates.ts:668-756` 双向且输出具体到 exercise/test；G5 `gates.ts:758-800`；G6 `gates.ts:167-233` 子串+真实判定；G7 `gates.ts:235-289` + `gateRunner.ts:121-230` 在同镜像跑 fmt/clippy。
- 验收第 2 条：`SandboxGateRunner` 默认锁定镜像+runc（`gateRunner.ts:83-103`、`packages/executor/src/driver.ts:27,30`），并在 G2/G6/G7 校验 `rustc 1.83.0`。
- 验收第 4 条：CI 在 Test 前构建锁定镜像，`Build` 后跑 `pnpm verify:curriculum`（`.github/workflows/ci.yml:29-39`）；违规夹具 CLI 退出 1（G2/G4/G1 均实测）。
- 只读测试命令均通过：WSL 原生盘同步后 `pnpm verify:curriculum` exit 0（✓ G1–G7，结果 7/0/0）；`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts` → 2 files/18 tests passed；`docker info` DefaultRuntime=runc。
- 能红：静态/输出类已实测 G1/G2/G4 CLI exit 1，G2/G6/G7 真容器变红；对 G6 抄解算子串守卫在 `/tmp` 副本做突变（`if (false && …)`），`gates.test.ts` 与 `gates.integration.test.ts` 共 2 failed/16 passed、exit 1，副本已删除。

## 复核清单（给下一轮）

- [ ] 标准 J-01…J-06、规格 J-01…J-04 的处置已由人回填；人批「已修」的项复核证据成立，其余只确认处置已回填。
- [ ] 回归：`pnpm verify:curriculum`、`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts`、`pnpm test`、`pnpm lint`、`pnpm typecheck`、`pnpm build`。
- [ ] 直接引用方：`.github/workflows/ci.yml` 的镜像 tag ↔ `DEFAULT_IMAGE`；`README.md` / `docs/spec.md` / 镜像 README ↔ 实现；`curriculum/zh/chapters/ownership/ownership-01.md` ↔ G2/G7。

## 第 1 轮处置（实现者，2026-12-16）

人 2026-12-16 的批示：标准 J-02 / J-05 与规格 J-01 / J-02 / J-04 **已修**；标准 J-01 / J-03 / J-04 / J-06 与规格 J-03 **接受**。实现者只改了人批「已修」的 5 项，其余 5 项只回填处置，没有动代码。

**5 项已修的证据**

- **标准 J-02**：`.github/workflows/ci.yml` 写明镜像 tag 与 `DEFAULT_IMAGE` 的同步点，`infra/executor-image/README.md` 升级步骤补同步要求；`gates.test.ts` 新增「CI 构建的镜像 tag 与门禁默认使用的 DEFAULT_IMAGE 一致」。`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts` → `Tests 16 passed (16)`。
- **标准 J-05**：`gates.test.ts` 与 `gates.integration.test.ts` 统一使用 `REPO_ROOT` 构造路径。`pnpm --filter @code-learn/server typecheck` exit 0；门禁测试全绿。
- **规格 J-01**：`matchesToolchain` 收紧为完整 `rustc 1.83.0 (commit date)` 形式；新增单元断言（裸 `rustc 1.83.0` 失败）与真沙箱测试「真沙箱报告的 rustc 是完整锁定输出（含 commit 与日期）」。门禁测试 21 项全绿。
- **规格 J-02**：G6 改为忽略空白/注释、标识符统一占位后的 token 连续子序列检测；新增单元测试「改了空白、注释与标识符名字的整段抄写仍变红」与违规样本 `fixtures/curriculum-gates/g6-starting-code-solved/chapters/basics/renamed-copy.md`；G6 真沙箱语料断言 3 项失败全中。
- **规格 J-04**：G3 语料新增 `fixtures/curriculum-gates/g3-judge-mismatch/chapters/basics/compile-with-labels.md`（只带 `--labels--` 的 `judge: compile`），`cases.json` 与语料 README 同步；`gates.test.ts` 的 G3 期望失败项 4 条全中。

**修复后回归（实现者，WSL 原生盘，先 `scripts/sync-to-wsl.sh`；runtime 只用 `runc`）**

```sh
pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts
# exit=0；Test Files 2 passed (2)，Tests 21 passed (21)
pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm verify:curriculum
# 全部 exit=0；executor 116 + server 123 + web 42 = 281 条通过
# ✓ G1 … ✓ G7；结果：7 条通过，0 条失败，0 条未执行
```

注：上面「已核对成立」保留第 1 轮审查者亲跑的当时快照（`gates.test.ts` 14 项、合并 18 项、server 120 项、总计 278 项）；修复后当前数字为 16 项、合并 21 项、server 123 项、总计 281 项。回归面与直接引用方待第 2 轮新审查子代理复核。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | reviewer-standards-r1（workbuddy-own/glm-5.3-flash） / reviewer-spec-r1（workbuddy-own/hy4flash） | 0 | 10（标准 6 + 规格 4；5 项已修、5 项接受） | 通过（必修清零；判据均已处置，待第 2 轮复核） |
| 2 | 2026-12-16 | reviewer-standards-r2（workbuddy-own/hy4flash） / reviewer-spec-r2（workbuddy-own/glm-5.3-flash） | 0 | 新增 1（规格 J-01，人批示接受） | 通过（必修清零；全部判据已处置） |

## 第 2 轮复审（2026-12-16）

Status: ready-for-human
固定点: f2d43661917c3449a3b8e4a8c7a3eefc946a91de（交付未提交，是工作树）
审查者: 标准轴 reviewer-standards-r2（workbuddy-own/hy4flash）；规格轴 reviewer-spec-r2（workbuddy-own/glm-5.3-flash）
审查范围: 第 1 轮 10 项判据的闭环（人批已修的 5 项证据 + 其余 5 项处置回填）与回归面；改过文件：`gates.ts`、`gates.test.ts`、`gates.integration.test.ts`、`.github/workflows/ci.yml`、`infra/executor-image/README.md`、`fixtures/curriculum-gates/**`、工单与报告。
未纳入: 工单 08 的未提交改动，以及本张范围外的 01–08、10–12 交付。

结论: 通过 —— 本轮必修 0 项；标准轴新增 0 项，规格轴新增判据 1 项（人 2026-12-16 批示接受）；第 1 轮全部判据闭环成立。

### 标准轴（reviewer-standards-r2）

- **逐条闭环**：第 1 轮人批「已修」的标准 J-02 / J-05 与规格 J-01 / J-02 / J-04 证据全部成立，且断言能红；其余 5 项处置已回填，只确认未重新裁决。
- 标准 J-02：临时副本把 CI tag 改成 `...node26.14.0` 后，`gates.test.ts` 的 tag 一致性用例 `1 failed / 15 skipped`、exit 1；恢复后全绿。
- 标准 J-05：`gates.test.ts` 与 `gates.integration.test.ts` 都由 `REPO_ROOT` 构造路径，typecheck 0。
- 规格 J-01：`matchesToolchain` 收紧为完整输出，错误版本与裸版本号都被单测覆盖；临时副本改成恒真后相应单测失败，恢复后全绿。
- 规格 J-02：G6 token 子序列检测在位，原样与改名抄写各有单测与语料；临时副本把 needle 置空后两条 G6 单测失败，恢复后全绿。
- 规格 J-04：`compile-with-labels.md`、`cases.json` 与 README 同步；临时副本关闭 `!hasLabels` 分支后 G3 用例失败，恢复后全绿。
- **回归**：`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts` → 2 files / 21 tests passed；`pnpm verify:curriculum` exit 0（7 条通过）；违规 CLI G2/G4 均 exit 1；`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 均 exit 0，全量 116 + 123 + 42 = 281 条；直接引用方（CI tag ↔ `DEFAULT_IMAGE`、README/docs spec/镜像 README、`ownership-01.md`、根脚本入口）一致。
- **新发现：0 项（必修 0，判据 0）**。

### 规格轴（reviewer-spec-r2）

- **逐条闭环**：规格 J-01 / J-02 / J-04 与标准 J-02 / J-05 的修复证据全部成立；其余 5 项处置回填完整。
- 规格 J-01：`matchesToolchain` 正则与裸版本号单测在位；真沙箱测试以同一正则断言真实 `rustc --version` 并核对 quality 与 feedback 的工具链一致；突变恒真后单测 `1 failed / 15 passed`，恢复后 16/16。
- 规格 J-02：token 子序列检测在位；单测与 `renamed-copy.md`、`copied-solution.md`、`starting-passes.md` 及 `cases.json` 一致；把子序列匹配改为 `if (false)` 后该单测与语料断言共 2 failed，恢复后 16/16。
- 规格 J-04：`compile-with-labels.md` 只带 `--labels--`，G3 期望 4 条全中，README 同步。
- **回归**：`pnpm verify:curriculum` exit 0（7/0/0）；门禁测试 21 条全绿（真沙箱 5/5）；`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` 全部 exit 0，全量 281 条；直接引用方与语料清单逐条一致。
- **新发现：判据 1 项（必修 0）**：

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 规格 | `fixtures/curriculum-gates/g6-starting-code-solved/chapters/basics/renamed-copy.md:15` vs `copied-solution.md:15` | `renamed-copy` 的 Starting Code token 化后恰是 solution 的前缀（solution 无尾部 token），「连续子序列」退化为「前缀匹配」；`copied-solution` 覆盖中段/带尾缀情形。两条语料合起来覆盖完整，但单看 `renamed-copy` 未独立证明中段/后缀也能抓到（该情形目前只有单测覆盖）。 | 接受（单测已补中段情形）或把 `renamed-copy` 的 Starting Code 在抄写的正文后再补几行未抄代码；验收：`renamed-copy` 仍红、`cases.json` 不变。 | 接受 | 人 2026-12-16 批示接受：单元测试已覆盖中段情形，两份违规语料合起来覆盖完整，保留现状。 |
