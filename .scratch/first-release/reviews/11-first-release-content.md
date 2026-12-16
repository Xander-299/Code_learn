# 11-first-release-content 审查报告

Status: ready-for-human
固定点: `d01539552e46b540f194174841113a93a692091c`（开工时 HEAD；交付为未提交工作树）
审查日期: 2026-12-16
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards-11-r1（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-11-r1（workbuddy-own/hy4flash）
审查范围: `.scratch/first-release/issues/11-first-release-content.md`、`curriculum/zh/index.yaml`、`curriculum/zh/chapters/basics/basics-03.md` 至 `basics-05.md`、`curriculum/zh/chapters/ownership/ownership-02.md` 至 `ownership-05.md`、`curriculum/zh/chapters/structs-enums/`（5 个文件）、`curriculum/zh/chapters/results/`（5 个文件）、`curriculum/zh/chapters/traits-generics/`（5 个文件）、`curriculum/zh/chapters/iterators/`（5 个文件）、`apps/server/src/curriculum/gates.integration.test.ts`（仅 `TEST_TIMEOUT` 常量改动）
未纳入: 工单 10 的并行未提交改动（`README.md`、`apps/web/**`、`apps/server/src/app.ts`、`apps/server/src/run/**`、`packages/executor/**`、`.scratch/first-release/issues/10-*`、`.scratch/first-release/reviews/10-*`），以及既有 01–09 交付；既有 `basics-01`、`basics-02`、`ownership-01` 未改，仅作参照

结论: 第 1 轮**不通过** —— 必修 1 项（规格轴 R-01），判据 8 项（标准轴 3 + 规格轴 5）；修复后第 2 轮**通过** —— 必修 0 项、新判据 1 项（标准轴观察，人批「接受（不修）」），交付判据满足

> 两个轴用独立上下文、只读子代理分开审（`subagent`，不是 fork）；结论不合并、不重排。主代理只把两轴发现原样并入，下面保留各自轴的判定。
>
> 第 1 轮后（2026-12-16）实现者按负责人批示修复：R-01 与批「已修」的判据逐条回填证据（见上表）；规格 J-02 / J-03 人批「接受（不修）」。`Status` 改回 `in-review`，随即派第 2 轮新子代理复审。
>
> 第 2 轮（2026-12-16）两轴均**通过**、必修 0；新增标准轴判据观察 J-04，负责人批示「接受（不修）」。全部必修关闭、判据均有处置，`Status` 改为 `ready-for-human`。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/agents/` 下规则、`docs/file-layout.md`、`docs/adr/` 下与本张相关的 ADR（至少 0004、0005、0006、0008、0009）、`docs/spec.md` 的「3. 题库格式」「4. 门禁（CI）」及相关小节、工单、交付文件。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/file-layout.md`、工单、`.scratch/first-release/spec.md`、`docs/spec.md` 的「3. 题库格式」「4. 门禁（CI）」「5. Run 协议」「7. 前端」、`docs/specs/0001-first-release.md` 的「Feedback 契约」及引到的 ADR。

## 必修项

| ID | 轴 | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|---|
| R-01 | 规格 | `apps/server/src/curriculum/gates.integration.test.ts:26-28`；关联实现者声称 `.scratch/first-release/issues/11-first-release-content.md:82,103-104` | `docs/agents/code-review-loop.md:136` 写明「**可复跑的才算证据。** 工单里每个「怎么验证的」必须是一条**仓库里存在的命令**（脚本、夹具），不是一次性的终端粘贴。」工单偏离 1 用 112.2 s / 199.3 s 为把 `TEST_TIMEOUT` 从 120 s 提到 300 s 辩护，但这些数字不是仓库中的可复跑命令输出；仓库里的 `pnpm verify:curriculum` 实测约 208–209 s，专用集成测试则是通过 CLI `--testTimeout=600000` 跑完 231 s，按仓库命令默认 300 s 会超时。偏离理由的关键证据不可复跑，且变更把超时放宽到现命令实测值之外。 | 把 120 s→300 s 的理由改为仓库内可复跑命令的可验证输出（例如新增/复用一个被工单和仓库命令共同引用的计时或门禁脚本，并把命令写入 Comments），或降级为判据并说明这是环境相关测试预算，不作为验收证据；不要只靠一次性终端数字支撑必修偏离。 | 在 `/tmp` 副本从固定点交付运行工单 Comments 写明的仓库命令，确认输出可复跑且退出码 0；确认工单引用的数字来自仓库命令而非一次性粘贴；若保留 300 s，须有一条仓库命令在该预算内跑完覆盖 30 题的集成测试。 | 已修 | 工单偏离 1 已改为引用可复跑命令；WSL 原生盘 `pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts` exit=0，vitest 输出 `✓ 真实题库七条门禁全绿，G2 / G6 / G7 都在锁定工具链里执行 189287ms`、`Test Files 1 passed (1)`、`Tests 5 passed (5)`、`Duration 210.98s`（在 `TEST_TIMEOUT=300_000` 内）；同轮 `pnpm verify:curriculum` exit=0（7/0/0）、`pnpm test` exit=0（298 条，其中该用例 188414ms）；工单「怎么验证的」已写入该命令与关键输出 |

## 判据项

| ID | 轴 | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|---|
| J-01 | 标准 | `.scratch/first-release/issues/11-first-release-content.md:82`（偏离 1）与 `:84`（偏离 3） | 偏离 3 写「按 ADR 0008 给每章最多 1 道编译修正题」，但 `docs/adr/0008-two-judging-modes.md` 全文只规定两种判定方式的定义与 G3 双向匹配，**没有任何「每章至多 1 道」的配额规则**——把实现者自定的分布规则归因到 ADR，属于引用标准原文不准确 | 把措辞改为「实现者自定的分布（每章至多 1 道 compile，共 5 道），ADR 0008 只定义判定方式本身」 | 已修 | 负责人 2026-12-16 批「已修」。工单偏离 3 改为「判定方式的比例（实现者自定）」，明确「ADR 0008 只定义两种判定方式本身，没有规定配额」。 |
| J-02 | 标准 | `.scratch/first-release/issues/11-first-release-content.md:133`（`missingStartingTodo=0 missingMain=0`） | 工单「内容清单」引用的这两行不在上面「怎么验证的」加载器命令的输出里（该命令输出到 `maxHints` 为止）；code-review-loop.md 证据规则：「可复跑的才算证据……不是一次性的终端粘贴」——两条声明无对应可复跑命令 | 要么把这两个计数加进加载器命令，要么从内容清单里删掉这两行 | 已修 | 负责人批「已修」。加进加载器命令后已在 WSL 复跑，输出 `missingStartingTodo=0 missingMain=0`，与内容清单一致。 |
| J-03 | 标准 | `curriculum/zh/chapters/structs-enums/structs-enums-02.md:10` | Goal 写「`match` 必须覆盖所有枚举值」，但该约束只适用于 `next`；起始代码的 `can_go` 没有 `match`，参考解也用 `matches!`。GLOSSARY 对 **Goal** 的要求是「必须说清做什么，以及边界情况」，现措辞让学员误以为 `can_go` 也必须写 `match` | 把 Goal 改成「`next` 的 `match` 必须覆盖所有枚举值；`can_go` 用任何写法判断绿灯即可」 | 已修 | 负责人批「已修」。`structs-enums-02.md` 的 Goal 现为「`next` 的 `match` 必须覆盖所有枚举值；`can_go` 用任何写法判断绿灯即可」；`pnpm verify:curriculum` 复跑 7/0/0。 |
| J-01 | 规格 | `curriculum/zh/chapters/traits-generics/traits-generics-01.md:10`；`curriculum/zh/chapters/ownership/ownership-05.md:10`；`curriculum/zh/chapters/results/results-01.md:10-11` | `GLOSSARY.md:16` 要求 Goal「不超过 200 字。它必须说清做什么，以及边界情况」；`docs/spec.md:158` 说明 Goal「承担讲解职责」。这些 Goal 用作业说明，但它是否足以覆盖「全部讲解职责」需判断。 | 可保留；若人认为讲解不足，可在 200 字内补一句更明确的边界/概念说明。 | 已修 | 负责人批「已修」。三题 Goal 已补概念/边界说明，长度 167 / 144 / 153 字（≤200）；复跑加载器输出 `maxGoal=187 goalsOver200=0`。 |
| J-02 | 规格 | `curriculum/zh/chapters/basics/basics-03.md:21-24,63-65`；`traits-generics/traits-generics-01.md:21-27,70-78` 等 | `docs/spec.md:162` 要求 Hint 0–3 条且「不出现可直接抄的完整答案」。多条 Hint 把错误原因与修法写得很具体，是否越过「方向」边界是内容质量判断。 | 可保留；若追求更纯的提示，把具体 bound/类型名改成更泛化的方向描述。 | 接受（不修） | 负责人 2026-12-16 批示接受：现有 Hint 只给方向、不出现可整段照抄的完整实现，保留原文。 |
| J-03 | 规格 | `.scratch/first-release/issues/11-first-release-content.md:11-16,82,87-119` | `docs/agents/code-review-loop.md:136,138` 要求证据可复跑、数字不进验收清单。工单验收清单把实现输出数字（如 `maxGoal=143`、`labels=68`、`199.3 s`）写进「怎么验证的」，虽未写进验收条件本身，但接近「数字不进验收清单」的边界。 | 可把关键数字移到 Comments（现已在 Comments），验收清单只保留命令与判据。 | 接受（不修） | 负责人 2026-12-16 批示接受：每条验收要求附「命令 + 关键输出」，保留这些关键输出数字；耗时等实现自述只在 Comments。 |
| J-04 | 规格 | `.scratch/first-release/issues/11-first-release-content.md:80-85` | `docs/agents/code-review-loop.md:113` 要求「工单 `## Comments` 点名了**偏离规格/字面的地方**及理由」。偏离 2–4 已点名，但偏离 4「没有改 README」属于避免跨工单范围的说明，不一定是规格偏离。 | 可保留为说明，或改名为「范围边界」以免扩大「偏离规格」的含义。 | 已修 | 负责人批「已修」。「没有改 README」已移到单独的「范围边界（不是偏离）」小节，偏离列表只留 1–3。 |
| J-05 | 规格 | `curriculum/zh/chapters/traits-generics/traits-generics-02.md:8-10,58-72`；`structs-enums/structs-enums-02.md:8-10,43-54` | 工单要求「每章特有失败模式而非换数字重复」。同一章内 `traits-generics-01`/`04` 都考 trait bound，`traits-generics-02`/`structs-enums-02` 的测试都考精确字符串/枚举匹配；是否构成重复需判断。 | 可保留；每章仍有多种不同概念，但若人希望强化「特有」，可把相似题改成不同 trait/匹配模式。 | 已修 | 负责人批「已修」。`traits-generics-02` 重写为 trait 对象（`&dyn Named` 动态分发）的「点名」，`traits-generics-04` 重写为 trait 默认方法（`Greeter::greet` 默认调用 `name`）的「默认问候」，不再与 `traits-generics-01` 的 trait bound 重复；两题各 2 条 Hidden Test/Test Label（总数仍 68）；`pnpm verify:curriculum` 复跑 7/0/0，`pnpm test` exit=0（298 条）。 |
| J-04 | 标准 | `apps/server/src/curriculum/gates.integration.test.ts:26-28`；工单偏离 1 | 第 2 轮判据级观察：真实题库主门禁用例耗时波动大（标准轴第 2 轮复跑 236424 ms、整文件 261.12 s；工单与规格轴复审记录 188–210 s），距 `300000` ms 上限约 21% 余量；串行 runc 判定受机器负载影响。 | 本次不处理；题库再扩容时重新评估该常量 | 接受（不修） | 负责人 2026-12-16 批示「接受（不修）」：保留 `TEST_TIMEOUT = 300_000`，作为观察记录。 |

## 已核对成立（第 1 轮时点；下一轮不要重做）

**标准轴（reviewer-standards-11-r1）**

- 固定点一致：WSL 侧 `/home/panda/code-learn` 的 `git log -1` 是 `d01539552e46b540f194174841113a93a692091c`，工作树状态与 Windows 侧一致 —— 亲自核对。
- `pnpm verify:curriculum` 退出 0，输出 `✓ G1`…`✓ G7` 与「结果：7 条通过，0 条失败，0 条未执行」—— 亲自复跑（工单 Comments 与此一致）。
- 加载器命令复现：`chapters=6 exercises=30`、六章节各按序 5 题、`tests=25 compile=5 labels=68 nonChineseLabels=0`、`maxGoal=143 goalsOver200=0 withHints=30 maxHints=2`，与工单逐字一致 —— 亲自复跑。
- `index.yaml` diff 相对固定点只是把 exercises 数组补到每章 5 题 + 新增 4 章，章顺序与数组顺序符合 spec §3.2「数组顺序即学习顺序」—— 亲自核对 diff。
- 27 个新增文件都含 `fn main()`（starting + solution 各一次，计数 = 2），`// TODO` 存在，`judge` 声明与 tests/labels 有无一一对应（G3/G4/G5/G6 由门禁背书）—— 亲自 grep + 门禁。
- 全部 68 条 Test Label 为中文（`nonChineseLabels=0`），符合「每条测试都有中文 Test Label」—— 亲自复跑。
- Goal 最长 143 字 < 200 字上限（spec §3.4）—— 亲自复跑。
- 5 道 compile 题（每章恰好 1 道：basics-05、structs-enums-05、results-05、traits-generics-05、iterators-05）无 `--tests--`/`--labels--`，符合 ADR 0008 的「判定者就是编译器」—— 亲自读文件。
- 各章失败模式与工单「章特有失败模式」清单逐题对得上（basics-03 可变绑定、ownership-02 move 借用、structs-enums-05 移出共享借用、results-05 `?` 返回类型、traits-generics-05 Display bound、iterators-05 move 夺走所有权等）—— 亲自逐文件对照。
- `gates.integration.test.ts` 相对固定点只有一处 diff：`TEST_TIMEOUT 120_000 → 300_000` 加一行注释，无门禁逻辑改动 —— 亲自 `git diff`。
- 新文件落点全部在 `curriculum/zh/chapters/<chapter>/`，无孤儿目录，符合 docs/file-layout.md「题库」落点行 —— 亲自核对 `git status`。
- 工单偏离均有在 `## Comments` 点名（标题措辞、compile 比例、TEST_TIMEOUT、不动 README），符合 file-layout「偏离写进 Comments」—— 亲自读工单。

**规格轴（reviewer-spec-11-r1）**

- 【审查者亲自核对】固定点解析为 `d01539552e46b540f194174841113a93a692091c`，HEAD 与固定点一致；本张范围共 3 个 tracked 改动（工单、`index.yaml`、测试超时）与 27 个新增 Exercise 文件。
- 【审查者亲自核对】在 WSL `/tmp/review-spec-11-r1/repo` 副本运行 `pnpm verify:curriculum`，退出码 0，输出 `✓ G1` 至 `✓ G7` 与 `结果：7 条通过，0 条失败，0 条未执行`。
- 【审查者亲自核对】加载器命令输出 `chapters=6 exercises=30`、`tests=25 compile=5 labels=68 nonChineseLabels=0`、`maxGoal=143 goalsOver200=0 withHints=30 maxHints=2`、`missingStartingTodo=0 missingMain=0`，逐章每章 5 题、顺序与 `index.yaml` 一致。
- 【审查者亲自核对】`pnpm --filter @code-learn/server exec vitest run src/curriculum/loader.test.ts`：26 tests 全通过；`pnpm test`：executor 116 + server 133 + web 49 = 298 tests 全通过。
- 【审查者亲自核对】`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts --testTimeout=600000`：5 tests 全通过；其中真实题库门禁测试约 208.9 s，整个文件约 231 s。实现者的 `TEST_TIMEOUT=300 s` 默认值未按此命令原样复核，因此仅确认测试内容正确，不确认默认超时足够。
- 【审查者亲自核对】在锁定 Rust 1.83 镜像中逐题直接编译/测试 30 题：30 个 Reference Solution 全部 `passed`，30 个 Starting Code 均非 `passed`（12 个 `test_failed`，18 个 `compile_error`）。这 Supporting check 与 `verify:curriculum` 的 G2/G6 结果一致。
- 【审查者亲自核对】25 道 tests 型的 68 条 Test Label 均为中文并与 `#[test]` 函数名双向匹配；compile 型 5 题均无 `--tests--`/`--labels--`，符合 `docs/spec.md:157,161,175` 与 ADR 0008。
- 【审查者亲自核对】工单 Comments 已点名 4 处偏离/范围边界；第 2、3 项理由成立（章节标题措辞、每章至多 1 道 compile 题），第 1 项如上列为必修，第 4 项作为范围说明列为判据。
- 【实现者声称，审查者未独立核对】调大超时前单独跑集成测试 112.2 s、全量 `pnpm test` 199.3 s、以及 `pnpm lint && pnpm typecheck && pnpm build` 全绿；我只亲自复核了课程与测试相关命令，未跑 lint/typecheck/build，也未复跑实现者当时的 112.2/199.3 s 环境。

**规格轴突变实验（均在 `/tmp` 副本，已恢复）**

- 把 Goal 改成含无意义 marker，七门禁仍全绿，说明门禁不检查讲解内容质量；据此把 Goal 讲解充分性留为判据 J-01，而不是声称门禁证明讲解充分。
- 把 `ownership-02` 起始码改成已解实现，门禁未变红；因该突变仍保留 TODO 且未复制完整 Reference Solution token 序列，G6 的 token 检查不能替代真实判定，但仓库 `verify:curriculum` 中 G6 的真实判定已跑且全绿。此实验只作门禁口径说明，不计为新必修项。

## 复核清单（第 1 轮后给第 2 轮）

- [ ] R-01：按工单 Comments 写明的**仓库内可复跑命令**确认超时变更的理由（在该预算内跑完覆盖 30 题的集成测试、退出码 0、输出贴入工单）；确认工单引用的数字来自命令输出而不是一次性粘贴。
- [ ] 核对全部判据项已在报告中有处置（`接受（理由）` / `已修` / `转 <工单号>`）；人批「已修」的项复核证据成立，其余项只确认处置已回填，不重新裁决。
- [ ] 回归：`pnpm verify:curriculum`（七条门禁）、`pnpm test`（298 条）、`pnpm lint`、`pnpm typecheck`、`pnpm build`；改过的文件直接引用方：工单 Comments 的命令、`apps/server/src/curriculum/gates.integration.test.ts`。
- [ ] 不重做全量内容审查；只做上一轮发现的逐条闭环与回归面。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | reviewer-standards-11-r1（workbuddy-own/glm-5.3-flash） / reviewer-spec-11-r1（workbuddy-own/hy4flash） | 1（规格 R-01） | 8（标准 3 + 规格 5） | 不通过 |
| 2 | 2026-12-16 | reviewer-standards-11-r2（workbuddy-own/glm-5.3-flash） / reviewer-spec-11-r2（workbuddy-own/hy4flash） | 0 | 1（标准新观察 J-04，人批接受不修） | 通过：必修清零，交付判据满足 |

## 第 2 轮复审（2026-12-16）

复审者: 标准轴 `reviewer-standards-11-r2`（workbuddy-own/glm-5.3-flash）；规格轴 `reviewer-spec-11-r2`（workbuddy-own/hy4flash）。两轴均为全新独立上下文、只读子代理，未复用第 1 轮或修复者上下文。
固定点: `d01539552e46b540f194174841113a93a692091c`（HEAD；交付为未提交工作树）
审查范围: 只做逐条闭环与回归面，范围同第 1 轮（见上）。

### 逐条闭环

**标准轴（reviewer-standards-11-r2）**

- **规格 R-01（已修）成立**：工单偏离 1 已引用仓库命令，一次性 112.2 s / 199.3 s 已从偏离理由移除。标准轴亲自复跑 `pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts`（默认 `TEST_TIMEOUT=300_000`，未加 `--testTimeout`）：exit=0、`Tests 5 passed (5)`、主用例 `真实题库七条门禁全绿… 236424ms`、整文件 `Duration 261.12s`，在 300 s 预算内跑完覆盖 30 题的集成测试。
- **标准 J-01（已修）成立**：偏离 3 已改为「判定方式的比例（实现者自定）」，明确 ADR 0008 只定义两种判定方式本身、没有配额。
- **标准 J-02（已修）成立**：加载器命令已含 `missingStartingTodo` / `missingMain`；复跑输出 `missingStartingTodo=0 missingMain=0`，与工单内容清单逐字一致（其余行也逐字一致：`chapters=6 exercises=30`、`tests=25 compile=5 labels=68 nonChineseLabels=0`、`maxGoal=187 goalsOver200=0 withHints=30 maxHints=2`）。
- **标准 J-03（已修）成立**：`structs-enums-02.md:10` 的 Goal 现为「`next` 的 `match` 必须覆盖所有枚举值；`can_go` 用任何写法判断绿灯即可」，Hint 也与新措辞一致。
- **规格 J-01（已修）成立**：三题 Goal 已补概念/边界说明且 ≤200 字（复跑加载器 `maxGoal=187 goalsOver200=0`）；亲自读过 `traits-generics-01.md:10`、`ownership-05.md:10`、`results-01.md:10`。
- **规格 J-02 / J-03（接受不修）**：报告已回填负责人批示记录，未重新裁决。
- **规格 J-04（已修）成立**：工单偏离列表只留 1–3，「没有改 README」在独立「范围边界（不是偏离）」小节。
- **规格 J-05（已修）成立**：`traits-generics-02.md` 已重写为 `&dyn Named` trait 对象（2 条测试 + 2 条中文 Label），`traits-generics-04.md` 已重写为 `Greeter::greet` 默认方法调用必需方法 `name`（2 条测试 + 2 条中文 Label）；与 `traits-generics-01` 的 trait bound 考点不再重复；总 Label 数仍 68。

标准轴回归面（亲自复跑）：`pnpm verify:curriculum` exit=0，`✓ G1`…`✓ G7`、「结果：7 条通过，0 条失败，0 条未执行」；`pnpm --filter @code-learn/server exec vitest run src/curriculum/loader.test.ts` 26 passed；`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts`（默认 300 s 预算）exit=0、5 passed、主用例 236424ms、整文件 261.12s；loader + gates 两文件 31 passed；加载器统计命令输出与工单内容清单逐字一致。标准轴未复跑全量 `pnpm test`（实现者已贴 298 条通过，本轮跑了直接相关的 loader + gates 共 31 条）。

**规格轴（reviewer-spec-11-r2）**

- **规格 R-01（已修）复核成立**：按工单原样命令复跑 `pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts`，exit 0；`Test Files 1 passed (1)`、`Tests 5 passed (5)`、`Duration 210.37s`、真实题库门禁用例 `188006ms`（低于 `TEST_TIMEOUT=300_000`）；diff 仍只有 `120_000 → 300_000` 加一行注释；112.2 s / 199.3 s 不在工单中作为理由残留，只在第 1 轮修复说明里以「不再使用」出现。R-01 关闭。
- **规格 J-01（已修）复核成立**：三题 Goal 实测字符数 `traits-generics-01=167`、`ownership-05=144`、`results-01=153`，均 ≤200；内容补了 `PartialOrd`/`Copy`、`String` 只读/新建、`Result` 两分支等概念与边界；全库 `maxGoal=187 goalsOver200=0`。
- **规格 J-04（已修）复核成立**：工单第 86–88 行已有独立「范围边界（不是偏离）」小节，「没有改 README」已移出偏离列表，偏离只余 1–3。
- **规格 J-05（已修）复核成立**：`traits-generics-02` 为「点名」（Goal/签名/测试均为 `&dyn Named` 动态分发）；`traits-generics-04` 为「默认问候」（默认 `Greeter::greet` 调用 `name`，`Person`/`Robot` 只实现 `name`）；两题各 2 个 `#[test]`、2 条中文 Test Label，全库仍为 `labels=68`。
- **规格 J-02 / J-03（人批接受，不修）**：处置已回填为「接受（不修）」，保留 Hint 措辞与验收清单关键输出数字，未重新裁决。
- **标准 J-01 / J-02 / J-03（已修）**：规格面无回退，分别与 ADR 0008、加载器命令输出、`structs-enums-02` Goal 一致。

规格轴回归面（亲自复跑）：`pnpm verify:curriculum` exit 0（G1–G7）；加载器命令原样复跑与工单一致（`chapters=6 exercises=30`、六章各 5 题按 `index.yaml` 顺序、`tests=25 compile=5 labels=68 nonChineseLabels=0`、`maxGoal=187 goalsOver200=0 withHints=30 maxHints=2`、`missingStartingTodo=0 missingMain=0`）；直接引用方单测 `apps/server/src/curriculum/{loader,gates,routes,verify}` 相关 `47 passed`；`apps/web/src/progress.test.ts` 3 passed；额外复跑 `pnpm test` exit 0（executor 116 + server 133 + web 49 = 298 passed），`pnpm lint && pnpm typecheck && pnpm build` 均 exit 0（build 仅有既有 Vite chunk >500 kB 警告）。临时副本已清理，工作树未被复审修改。

### 第 2 轮新发现与处置

**标准轴**：无必修。一条判据级观察：本机复跑的主门禁用例 236 s，距 300 s 上限余量约 21%，与工单记录的 189 s / 188 s 波动明显（串行 runc 判定受机器负载影响）；`TEST_TIMEOUT=300_000` 目前够用，建议后续题库再扩容时重新评估，不在本张处理。

**规格轴**：必修无、判据无。

该观察记为 **标准 J-04**（见「判据项」表），负责人 2026-12-16 批示 **接受（不修）**：保留 `TEST_TIMEOUT = 300_000`，作为观察记录；题库再扩容时重新评估。

### 交付判据

1. 必修项全部关闭：R-01 已修且第 2 轮两轴复核成立。
2. 判据项全部有处置：8 项第 1 轮判据均已修/接受，第 2 轮新增 J-04 人批接受（不修）。
3. 人能复跑自证：`pnpm verify:curriculum`、`pnpm test`、`pnpm lint`、`pnpm typecheck`、`pnpm build`、集成测试命令与加载器命令都在工单 `## Comments` 中，跑过、退出码 0、输出已贴。
4. 工单 `## Comments` 点名了偏离规格/字面的地方及理由（偏离 1–3 + 范围边界）。
5. `Status: ready-for-human`（由实现者按第 2 轮复核结论代填）。
