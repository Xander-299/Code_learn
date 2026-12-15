# 09: 门禁与违规夹具

**What to build:** 一条命令跑完全部七条门禁，并且**能证明每条都能变红**。题库腐烂是这一类产品的慢性病——改了测试忘记改参考解、某题从第一天就无解、标签与测试漂移——这些错误只在学员面前暴露，代价是信任。

一条永远绿的检查等于没有检查，所以这张工单的验收核心是「每条都能被故意违反后抓到」。

**Blocked by:** 05, 06

**Status:** ready-for-human

- [x] 一条命令跑完七条门禁：索引与磁盘双向一致；参考解通过自己的判定；判定声明与内容双向匹配；每个测试都有 **Test Label** 且反向也成立；**Hint** 非空；**Starting Code** 处于未解状态；参考解通过 lint 与格式化 —— 怎么验证：`pnpm verify:curriculum` 退出码 0，输出 `✓ G1` 至 `✓ G7` 与 `结果：7 条通过，0 条失败，0 条未执行`；入口是根 `package.json` 的 `verify:curriculum`，实现见 `apps/server/src/curriculum/{gates,gateRunner,verify,verify-cli}.ts`。
- [x] 在锁定版本的镜像内执行「参考解通过自己的判定」这一条，而不是在开发机上手跑 —— 怎么验证：`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts` 的「真实题库七条门禁全绿，G2 / G6 / G7 都在锁定工具链里执行」通过；`SandboxGateRunner` 默认使用 `code-learn/executor:rust1.83.0-node26.15.0` 与 `runc`，并断言实际工具链是 `rustc 1.83.0`（完整输出带 commit 与日期）；同一测试也覆盖镜像内的 `cargo fmt --check` 与 `cargo clippy -- -D warnings`。
- [x] 一份**故意违规**的最小语料，每条门禁都有对应的违规样本，并断言它确实变红 —— 怎么验证：`fixtures/curriculum-gates/cases.json` 逐条列出 G1–G7 的违规样本与期望失败项；`pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts` 输出 `Test Files 2 passed (2)`、`Tests 21 passed (21)`，其中静态 G1/G3/G4/G5 在 `gates.test.ts` 断言变红，G2/G6/G7 在 `gates.integration.test.ts` 的真实锁定镜像里断言变红。
- [x] 门禁接进 CI，违规时提交被拒 —— 怎么验证：`.github/workflows/ci.yml` 在测试前构建锁定镜像，并在 `Build` 后以 `Verify curriculum gates` 步骤执行 `pnpm verify:curriculum`；同一命令对 `fixtures/curriculum-gates/g2-reference-fails` 执行时退出码 1（`pnpm --filter @code-learn/server verify:curriculum -- --root ../../fixtures/curriculum-gates/g2-reference-fails`），因此该 CI 步骤会让提交失败。
- [x] 门禁输出的错误信息指出**具体是哪一道题、哪一条** —— 怎么验证：`pnpm --filter @code-learn/server verify:curriculum -- --root ../../fixtures/curriculum-gates/g4-label-mismatch` 退出码 1，输出 `Exercise missing-label / Test Label handles_negative：#[test] handles_negative 缺少对应的 Test Label` 与 `Exercise orphan-label / Test Label subtracts_two_numbers：Test Label 指向不存在的 #[test]：subtracts_two_numbers`；对 `g2-reference-fails` 输出 `Exercise sample-01 / Reference Solution：未通过自己的判定：status=test_failed（失败的 Hidden Test：adds_two_numbers）`。

## Comments

### 2026-12-16 交付（实现者记录）

**做了什么**

- 门禁实现：`apps/server/src/curriculum/gates.ts` 实现静态门禁 G1/G3/G4/G5 与执行类门禁 G2/G6/G7 的判定；静态门禁读原始 Markdown/YAML，能逐条收集问题而不是在 loader 的第一条错误处停住。`gateRunner.ts` 复用 `WorkerPool` 在锁定镜像里执行 G2/G6 的判定，G7 在同一镜像的加固容器里执行 `cargo fmt --check` 与 `cargo clippy -- -D warnings`，并检查实际 `rustc` 版本。`verify.ts` / `verify-cli.ts` 负责七条门禁的编排、输出与退出码；根 `package.json` 增加 `pnpm verify:curriculum`。
- 违规语料：`fixtures/curriculum-gates/` 含 7 个门禁各一份最小违规题库根目录、`cases.json` 期望失败清单与 `README.md`；G1/G3/G4/G6/G7 同时覆盖双向或两个子条件。
- 自动化验证：`apps/server/src/curriculum/gates.test.ts` 覆盖静态违规语料、G2/G6/G7 判定逻辑、输出与汇总；`gates.integration.test.ts` 在真实锁定镜像 + `runc` 里跑真实题库全绿与 G2/G6/G7 违规语料变红。
- 镜像：`infra/executor-image/Dockerfile` 在既有的 `rust:1.83-slim-bookworm` 工具链里安装 `clippy` 与 `rustfmt` 组件；`infra/executor-image/README.md` 记录这两个组件。镜像 tag 仍是 `code-learn/executor:rust1.83.0-node26.15.0`。
- CI：`.github/workflows/ci.yml` 增加锁定镜像构建步骤，并在 `Build` 后执行 `pnpm verify:curriculum`；镜像在 `Test` 前构建，因此真实沙箱测试在 GitHub 托管 runner 上不再因缺镜像跳过。
- 文档：`README.md` 记录 `pnpm verify:curriculum` 与当前状态；`docs/spec.md` §4 / §9 的「六条」改为「七条」，与同页 G1–G7 表、工单和 ADR 一致。

**偏离规格 / 字面的地方（点名）**

1. **`docs/spec.md` 的条数笔误**：§4 原文写「六条断言」却列出 G1–G7 七行，§9 M2 也写「六条门禁」；工单与 ADR 都要求七条。已把这两处文字改为「七条」，未改 G1–G7 的判据。
2. **G7 也放进锁定镜像执行**：规格只强制 G2 在锁定镜像内；G7 的 clippy/rustfmt 版本同样受 ADR 0005 约束，因此把两个组件装进既有工具链镜像，并用同一镜像执行 G7（同时继续检查实际 `rustc` 版本）。
3. **G6「Reference Solution 的正文不得出现在 Starting Code 里」**：把 Rust 源码切成忽略空白与注释、把标识符统一成占位的 token 序列，再检查完整 Reference Solution 正文是否作为连续子序列出现在 Starting Code 里（原样抄写、改空白/注释、改标识符名字都能抓到）；另外以真实判定结果要求 Starting Code 的状态必须是 `compile_error` 或 `test_failed`，`timeout` / `test_error` 不能证明未解，`passed` 直接变红。
4. **题库内容的两处现存违规由 G2 / G7 抓到并修正**：`curriculum/zh/chapters/ownership/ownership-01.md` 的 Hidden Test `returns_longest_word` 原来期望 `"world"`，与 Goal「长度相同时返回先出现的那个」及 Reference Solution 返回的 `"hello"` 矛盾；已改为期望 `"hello"`。同一题 Reference Solution 的 `longest_word` 链式调用不符合 rustfmt，已按 `cargo fmt` 的结果重排。这是为了让真实题库满足本张的 G2/G7；未改其他工单。
5. **G4 的名称对应规则**：从 `--tests--` 的 `#[test]` 后取函数名（允许属性、`pub`、`async`、`unsafe` 修饰），与 `--labels--` 的 YAML 键双向比对；按规格的「测试函数名」口径，不把模块路径作为标签键。

**怎么验证的（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 只用 `runc`）**

```sh
pnpm verify:curriculum
# exit=0
# ✓ G1 … ✓ G7
# 结果：7 条通过，0 条失败，0 条未执行
pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts
# exit=0；Test Files 2 passed (2)，Tests 21 passed (21)
# gates.integration.test.ts (5 tests)：真实题库全绿、完整 rustc 输出断言 + G2/G6/G7 三份违规语料变红
pnpm --filter @code-learn/server verify:curriculum -- --root ../../fixtures/curriculum-gates/g2-reference-fails
# exit=1；Exercise sample-01 / Reference Solution：未通过自己的判定：status=test_failed（失败的 Hidden Test：adds_two_numbers）
pnpm --filter @code-learn/server verify:curriculum -- --root ../../fixtures/curriculum-gates/g4-label-mismatch
# exit=1；Exercise missing-label / Test Label handles_negative：…缺少对应的 Test Label
#          Exercise orphan-label / Test Label subtracts_two_numbers：…指向不存在的 #[test]…
pnpm test
# exit=0；executor 116 + server 123 + web 42 = 281 条通过
pnpm lint ; pnpm typecheck ; pnpm build
# 三条均 exit=0
docker build -t code-learn/executor:rust1.83.0-node26.15.0 infra/executor-image
# exit=0；镜像内 rustup component add clippy rustfmt 成功
```

关键输出：`gates.test.ts (16 tests)`、`gates.integration.test.ts (5 tests)`、`loader.test.ts (26 tests)`、`realExecutor.integration.test.ts (19 tests)` 全绿；真实容器里的 G7 检查报告 `rustc 1.83.0 (90b35a623 2024-11-26)`，`cargo fmt --check` 与 `cargo clippy -- -D warnings` 均能通过当前 Reference Solution，并在对应违规语料上分别变红。

### 2026-12-16 第 1 轮审查后修复（实现者记录）

审查报告：`.scratch/first-release/reviews/09-gates-and-violating-fixtures.md`。第 1 轮两轴必修 0 项、判据 10 项；人 2026-12-16 逐条批示：标准 J-02 / J-05 与规格 J-01 / J-02 / J-04 **已修**，其余 5 项**接受**。只改了人批「已修」的判据项，没有动其余项。

- **标准 J-02（已修）**：`.github/workflows/ci.yml` 写明镜像 tag 与 `DEFAULT_IMAGE` 的同步点，`infra/executor-image/README.md` 升级步骤补同步要求；`gates.test.ts` 新增「CI 构建的镜像 tag 与门禁默认使用的 DEFAULT_IMAGE 一致」。
- **标准 J-05（已修）**：`gates.test.ts` 与 `gates.integration.test.ts` 统一用 `REPO_ROOT` 构造真实题库与夹具路径。
- **规格 J-01（已修）**：`matchesToolchain` 只接受完整 `rustc 1.83.0 (commit date)` 输出，裸版本号失败；新增真沙箱测试「真沙箱报告的 rustc 是完整锁定输出（含 commit 与日期）」。
- **规格 J-02（已修）**：G6 改为 token 序列子串检测（忽略空白/注释、标识符统一占位），新增单元测试「改了空白、注释与标识符名字的整段抄写仍变红」与违规样本 `g6-starting-code-solved/chapters/basics/renamed-copy.md`。
- **规格 J-04（已修）**：G3 语料新增 `compile-with-labels.md`（只带 `--labels--` 的 `judge: compile`），`cases.json` 与语料 README 同步。
- **接受的 5 项**：标准 J-01（独立原始解析的已知重复）、J-03（门禁加固容器常量与 executor 重复）、J-04（语料 README 的简短复述）、J-06（`expectedToolchain` 注入点）；规格 J-03（G6 对 `timeout` / `test_error` 的更严判定，见偏离第 3 条）。

**修复后回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`；runtime 只用 `runc`）**

```sh
pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts
# exit=0；Test Files 2 passed (2)，Tests 21 passed (21)
pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm verify:curriculum
# 全部 exit=0；executor 116 + server 123 + web 42 = 281 条通过
# ✓ G1 … ✓ G7；结果：7 条通过，0 条失败，0 条未执行
```

### 2026-12-16 第 2 轮复审与收尾（实现者记录）

审查报告：`.scratch/first-release/reviews/09-gates-and-violating-fixtures.md`（第 2 轮：标准轴 reviewer-standards-r2 `workbuddy-own/hy4flash` 新发现 0 项；规格轴 reviewer-spec-r2 `workbuddy-own/glm-5.3-flash` 新发现判据 1 项）。

- 两轴均复核第 1 轮人批「已修」的 5 项证据成立（含突变验证能红），其余 5 项接受处置已回填；回归面全部通过：门禁测试 21 条、`pnpm verify:curriculum` 7/0/0、全量 281 条、lint / typecheck / build 均 exit 0；违规 CLI G2/G4 均 exit 1。
- 规格第 2 轮新增判据 **J-01（已处置）**：`renamed-copy` 违规样本是前缀抄写，中段/后缀情形由单元测试覆盖；人 2026-12-16 批示 **接受**（单测已覆盖中段，两份语料合起来覆盖完整），未再改代码。
- 至此两轴必修 0 项、全部判据有处置，交付判据满足；`Status` 改为 `ready-for-human`。
