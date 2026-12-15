# 02b: 解析缝——录制输出变成 Feedback

**What to build:** 一个新的执行器 workspace 包，里面是一组纯函数：把 `cargo --message-format=json` 的 JSON 流变成 **Diagnostic** 列表（结构化字段加编译器原文），把 libtest 的文本输出变成逐条 **Hidden Test** 结果，再合成一份 **Feedback**。测试吃的是 02a 录下来的真输出，所以它在没有容器的 CI 里也跑得动——这是本项目唯一能在 CI 里守住「解析不出错」的地方，而解析逻辑恰恰是 bug 聚集地。

**规格：** [executor-contract/spec.md](../../executor-contract/spec.md) —— 「测试结果的解析」一节、Testing Decisions 的「解析缝」一条。

**Blocked by:** 02a

**Status:** ready-for-human

- [x] 编译失败的样例 → `compile_error`，**Diagnostic** 带级别、错误码、行列与编译器原文 —— 真录样例里那条诊断四项都齐：`level: error` / `code: E0308` / 两个 span（主 `6:5–6:16`、次 `5:16–5:19`）/ `rendered` 含 `error[E0308]: mismatched types` 与 ` --> src/main.rs:6:5`，`diagnostics` 长度断言为 1。**无行列的诊断不丢**（链接失败那类，见偏离清单第 8 条）：单独一条用例用 `linking with cc failed`（`code: null`、`spans: []`）断言它仍然进 `diagnostics`
- [x] 全绿样例 → `passed`，逐条测试带名字与通过状态 —— `src/parseLibtest.test.ts` 断言两条 `__hidden_tests::*` 的名字与 `status: 'passed'`；`demo run` 打出的 Feedback 里 `tests` 也是这两条
- [x] 失败样例 → `test_failed`，能指出是哪一条，并带 panic 文本 —— 断言失败那条是 `__hidden_tests::doubles_negative_numbers`，`panic` 含 `panicked at src/main.rs:29:9`、`` assertion `left == right` failed ``、`left: 6`，且**通过的那条没有 panic**
- [x] 解析不了的输出（格式损坏、进程被信号杀死）→ `test_error`，绝不猜成 `test_failed` —— 运行侧三份输入（`tests-killed` 缺汇总行、`tests-corrupt` 半行、`signalCode: SIGKILL`）各断言 `status === 'test_error'` 且 `tests` 为空；编译侧 `compile-truncated`（半截 JSON）与 `signalCode: SIGKILL` 各一条断言 `status === 'test_error'` 且 `diagnostics` 为空（编译阶段没有 `tests` 字段）
- [x] 响应契约里 `truncated` 有位置，且不因走的是哪条解析路径而丢失 —— `src/buildFeedback.test.ts` 两条：两段标记合并成 `{stdout: true, stderr: true}`；以及 `test_error` 路径上 `{stdout: true, stderr: false}` 原样带出
- [x] 一条命令能把某个样例文件变成 Feedback JSON 打印出来（这就是这张工单的演示）—— `pnpm --filter @code-learn/executor demo compile|run <样例>`，两条命令的输出贴在下面（第 1 条把 `compile-error` 变成 `"status": "compile_error"`，第 2 条把 `tests-failed` 变成 `"status": "test_failed"` 并带 panic）
- [x] 全部测试不依赖容器与真编译器，CI 可跑；样例与工具链版本对应 —— `packages/executor` 里没有任何 `child_process` / `spawn`（`grep -rn 'child_process\|spawn'` 零命中，只有 `docker` 这个词出现在 `capture.ts` 的一句注释里，说的是「解析器不认识 docker」），测试只读 `fixtures/executor/` 下的文件，因此在没有容器的 CI 里也跑得动；样例的工具链版本记在 `fixtures/executor/README.md`（`rustc 1.83.0` / `cargo 1.83.0` / node `v26.15.0`），与 ADR 0005 那个 stable 一致。跑出来的条数与耗时见 `## Comments`
- [x] 术语一律用 **Feedback** / **Diagnostic** / **Hidden Test**，不引入同义词 —— 代码、注释与包 README 里查过一遍：没有「评分 / 报错 / 错误信息 / 测试用例 / 题目」；`结果` 只作「判定」的普通名词，不指 **Feedback** 本身

## Comments

### 2026-12-15 交付（实现者记录）

**做了什么**

- **新建 `packages/executor`**（包名 `@code-learn/executor`，`packages/` 是这张工单第一次建的）：只放纯函数，不放容器、不放 worker——那是 02c 的事。包内分层写在 `packages/executor/README.md`：`capture.ts`（一次调用的原始捕获）、`parseCompile.ts`、`parseLibtest.ts`、`buildFeedback.ts`、`cli.ts`。
- **数据形状**（`src/feedback.ts`）：`Feedback` / `Diagnostic`（`level`、`code`、`message`、`rendered`、`spans[{lineStart,columnStart,lineEnd,columnEnd}]`）/ `TestResult`（`name`、`status`、`panic?`）/ `Truncation` / `RunStatus` 五个取值。字段以**执行器契约的响应行**为准；与 `docs/spec.md` §5.2 的差异见下面偏离清单第 7 条。
- **编译判定**（`src/parseCompile.ts`）读 `cargo --message-format=json` 的 JSON Lines：诊断与 `build-finished` 都从流里取，判据是 cargo 自己说的 `success`，不是退出码，也不是「有没有 error 字样」。两者矛盾、或缺 `build-finished`、或半行、或出现未收录的事件种类/诊断级别，一律 `test_error`。
- **运行判定**（`src/parseLibtest.ts`）读 libtest 文本：`running N tests`、逐条 `test <名字> ... ok|FAILED`、失败名单、`---- <名字> stdout ----` 段（panic 文本只挂在失败那条上）、`test result:` 汇总行。**按骨架读，不按「遇到某一行就停」读**：汇总行在最后、失败名单紧贴汇总行、段标题只在名单之外——因为失败测试的捕获输出会原样印在它自己的段里，学员 `println!` 打出一行 `failures:` 完全可能，按行内容猜边界会把他的断言失败判成平台出错。骨架之后的校验照旧互相核对（数目、汇总、名单、段标题、退出码），任何一处对不上都是 `test_error`。
- **合成**（`src/buildFeedback.ts`）：编译失败就不采信运行阶段的数据（`runMs` 为 null、`tests` 与 `stdout` 为空）；运行阶段自己出错时状态是 `test_error`；截断标记从**被用到的**那一段合并。
- **演示**（`src/cli.ts` + `pnpm demo`）：把一份样例输出变成 Feedback JSON。
- **夹具**（`fixtures/executor/`）：新增一份**真录**的成功编译样例 `tests-all-green.cargo-test-no-run.jsonl`（同一组源码的编译阶段，含 `compiler-artifact` + `build-finished success:true`），以及三份由真输出派生的 `test_error` 形状：`tests-killed.cargo-test.txt`（`head -3`，砍掉汇总行）、`tests-corrupt.cargo-test.txt`（`awk` 去掉第 4 行行尾的 ` ok`）、`compile-truncated.cargo-test-no-run.jsonl`（真第 1 行 + 第 2 行 `cut -c1-66`）。三条派生命令写进了 `record.sh` 的第 5 段，所以「怎么弄坏的」可复跑而不是手抄；README 里补了四份样例的表、派生一节的来源与期望，并把「这里故意没有 test_error 样例」那条改指向它们。
- **工作区接线**：`pnpm-workspace.yaml` 加 `packages/*`；`eslint.config.js` 把 node 全局那段从 `apps/**` 扩到 `packages/**/*.ts`；`docs/file-layout.md` 里「当前还没有 `packages/`」改成现状；`README.md` 的工作区结构补上这个包；`pnpm-lock.yaml` 加 importer（在 WSL 里 `pnpm install` 后同步回 Windows 侧）。

**怎么验证的**（全部在 WSL 原生盘的 `/home/panda/code-learn` 里跑，先 `scripts/sync-to-wsl.sh`）

```sh
pnpm --filter @code-learn/executor test ; echo "exit=$?"
```

```
 ✓ src/parseCompile.test.ts (11 tests) 9ms
 ✓ src/parseLibtest.test.ts (13 tests) 11ms
 ✓ src/buildFeedback.test.ts (7 tests) 8ms
 Test Files  3 passed (3)
      Tests  31 passed (31)
   Duration  198ms
exit=0
```

```sh
pnpm lint ; echo "exit=$?"        # eslint .
pnpm typecheck ; echo "exit=$?"   # 三个包
pnpm test ; echo "exit=$?"        # executor 31 + server 2 + web 9
pnpm build ; echo "exit=$?"
```

四条均 `exit=0`；`pnpm test` 合计 **42 条通过**（executor 31 / server 2 / web 9），另外两个包的数字与 02a 收工时一致，说明这张没连带破坏别处。

```sh
sh fixtures/executor/record.sh ; echo "exit=$?"
```

```
=== 录制工具链 ===
rustc 1.83.0 (90b35a623 2024-11-26)
cargo 1.83.0 (5ffbef321 2024-10-29)
v26.15.0
=== 1. 编译失败 ===          ok：退出码 101，JSON 流里有 E0308，primary span 是 6:5
=== 2. 测试全绿 ===          ok：退出码 0，test result: ok
=== 3. 测试失败 ===          ok：退出码 101，test result: FAILED，且带 panic 段
=== 4. 编译成功（全绿那组源码的编译阶段） ===  ok：退出码 0，build-finished success:true，带 compiler-artifact
=== 5. 由真输出派生三份事故形状 ===          ok：tests-killed / tests-corrupt / compile-truncated
exit=0
```

**断言能红**（不是恒真）：在 WSL 副本里把 `parseLibtest.ts` 的 `status: test[2] === 'ok' ? 'passed' : 'failed'` 临时改成恒 `'passed'`，`pnpm test` 立刻 **6 failed / 25 passed**；改回后 31 passed。

**演示**（这张工单要求的「一条命令」）

```sh
pnpm --filter @code-learn/executor demo compile ../../fixtures/executor/compile-error.cargo-test-no-run.jsonl
```

```
{
  "runId": "demo",
  "status": "compile_error",
  "toolchain": "rustc 1.83.0",
  "compileMs": 0,
  "runMs": null,
  "diagnostics": [
    { "level": "error", "code": "E0308", "message": "mismatched types",
      "rendered": "error[E0308]: mismatched types\n --> src/main.rs:6:5\n …",
      "spans": [ { "lineStart": 6, "columnStart": 5, "lineEnd": 6, "columnEnd": 16 },
                 { "lineStart": 5, "columnStart": 16, "lineEnd": 5, "columnEnd": 19 } ] }
  ],
  "stdout": "", "stderr": "", "tests": [],
  "truncated": { "stdout": false, "stderr": false }
}
```

```sh
pnpm --filter @code-learn/executor demo run ../../fixtures/executor/tests-failed.cargo-test.txt
```

```
"status": "test_failed",
"tests": [
  { "name": "__hidden_tests::doubles_negative_numbers", "status": "failed",
    "panic": "thread '__hidden_tests::doubles_negative_numbers' panicked at src/main.rs:29:9:\nassertion `left == right` failed\n  left: 6\n right: -6\n…" },
  { "name": "__hidden_tests::doubles_small_numbers", "status": "passed" }
],
exit=0
```

**偏离规格 / 字面的地方（点名）**

1. **只建 `packages/executor` 一个包，worker 与行协议不进这个包。** 规格把「独立的 workspace 包」与「容器里的 worker」写成同一件事，但 02c 才第一次真把代码送进沙箱；本张只交纯函数，这样它在没有容器的地方也能跑，而这正是解析缝存在的理由。
2. **`failure-note` 事件不算一条 Diagnostic。** 它是 rustc 的收尾提示（「用 `rustc --explain E0308` 看更多」），说的是**这条错误本身**，不针对学员写的哪一行——判据是「是不是针对这段代码的诊断」，不是「有没有 span」（见第 8 条，无位置的诊断反而要留）。真录样例里那条 `failure-note` 因此被丢掉，`diagnostics` 长度断言为 1。
3. **`Feedback` 里没有「为什么判成 `test_error`」的字段。** 契约（`docs/spec.md` §5.2、`executor-contract/spec.md` 的响应行）都没有这个字段，所以原因只作为解析器的返回值 `errorReason` 交给驱动层，02c 负责写日志。代价是演示输出里看不到原因——**这是有意的**：不往契约里加字段。
4. **演示命令的 `compileMs` 是占位 `0`。** 样例只有输出，耗时没存档；写 `0` 并在 stderr 打一行说明，比编一个数字强。真实耗时是 02f 的交付物。
5. **`Feedback.stdout` 在测试阶段是 libtest 的原始文本。** `cargo test` 模式里学员的 `println!` 被 libtest 捕获，真正的学员输出只出现在 panic 段；解析层不替呈现层决定「该给学员看哪一段」，所以原样带出（见下面第 2 条）。
6. **`docs/file-layout.md` 与 `README.md` 跟着改了。** 新建顶层目录是规范要求的同步动作（`docs/file-layout.md`「新增顶层目录前先问」与「维护这一页」），不是顺手改别人的东西。
7. **执行器的 Feedback 与 `docs/spec.md` §5.2 那一层不是同一个东西，字段有三处差异。** (a) 分段耗时用 `compileMs` / `runMs`（执行器契约的响应行要的就是这两个），§5.2 的 `durationMs` 由 03 在 API 层合成；(b) `TestResult` 没有 `label`——**Test Label** 属于题库，06 才附得上；(c) 失败文本字段叫 `panic`（§5.2 的写法），执行器契约的示例行里叫 `message`，两份规格在这里互相冲突，取更明确的那个。本张**没有**改 `docs/spec.md`：协议没变，只是不把两个层次的字段混成一个，`feedback.ts` 的头注与包 README 都写明了这一点。
8. **`Diagnostic` 允许没有行列与错误码，这一条偏离了 GLOSSARY 的字面。** GLOSSARY 把 **Diagnostic** 定义为「指向代码中具体位置的错误或警告」，而链接失败、`aborting due to previous error` 这类诊断说的就是这段程序、只是没有位置可指。取舍是：**丢它会比留它更糟**——学员看不到失败原因，只看到「编译失败」。所以只丢掉 `failure-note`（「用 `rustc --explain` 看更多」那条收尾提示：它说的是这条错误本身，不针对学员写的哪一行），其余级别照留。判据因此是「是不是针对这段代码的诊断」，不是「有没有 span」。这条写进了 `packages/executor/README.md`，并有专门的用例（`linking with cc failed`：`code: null`、`spans: []` 仍然保留）。

**发现但没动的（点名，留给后面）**

1. **`running 0 tests` 现在判成 `passed`（0 条通过）。** 02d 注入测试之后，「过滤器一条都没匹配上」意味着模块名错了，那时该判 `test_error`；这条决定属于 02d，本张不替它做，但留在这里免得被忘掉。
2. **`cargo test` 的 stdout 与「学员程序的标准输出」是两个东西。** §5.2 里 `stdout` 指的是后者；测试模式下前者是 libtest 的机器文本，原样塞给 07 的面板会渲染出一整段 harness 输出。谁去剥这层、剥到哪一步，是 02d 与 07 的交界，本张只保证不丢数据。
3. **`fixtures/executor/README.md` 里「四份样例」那张表没有加列。** 派生夹具单列一节，因为它们的来源是「事故形状」而不是「工具链形状」——混进同一张表会让人以为重录时也该一起重录。
4. **包内有两处重复**（审查报告 J-03，判据项，接受）：`excerpt` / `failed` 在两个解析器里逐字相同，`readFixture` / `capture` 在三个测试文件里各抄一份。只有两个调用点、各十来行，抽公共模块等于为一个还没出现的第三处提前抽象；02c 加驱动层时若真出现第三处再抽。

### 2026-12-16 第 5–6 轮复审与收尾（实现者记录）

补齐第 4 轮后未送审的闭环：派独立只读子代理 `reviewer-standards-02b5`（`workbuddy-own/glm-5.3-flash`）与 `reviewer-spec-02b5`（`workbuddy-own/hy4flash`）复审第 4 轮处置与回归面。两轴均确认 **J-09、N-04、N-05 复核成立**，必修 0 项；新发现两条判据，经人 2026-12-16 批示均为「已修」：

- **标准 J-01（已修）**：回归暴露 02c 协议缝的 `packages/executor/src/driver.test.ts` 编译超时用例依赖机器在 250 ms 内是否已吐出 Diagnostic；删掉时序依赖的 `diagnostics.length > 0` 断言，保留 `status=timeout`、`runMs=null`、`compileMs >= 250`、`elapsed < 15s`，注释指向 `parseCompile.test.ts` 的 `readCompileDiagnosticsPrefix` 确定性用例。
- **规格 J-01（已修）**：`docs/file-layout.md:80` 的 `fixtures/executor` 计数从「三份录制输出」改为「四份录制输出（另有三份派生事故形状）、对应输入与重录脚本」。

随后派新的独立只读子代理 `reviewer-standards-02b6`（`workbuddy-own/hy4flash`）与 `reviewer-spec-02b6`（`workbuddy-own/glm-5.3-flash`）做第 6 轮复核：两条修复证据均成立，**两轴均新发现 0 项、必修 0、判据 0**。审查报告：`.scratch/first-release/reviews/02b-parsing-seam.md`（第 5–6 轮）。

**最终回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`；runtime 只用 `runc`）**

```sh
pnpm --filter @code-learn/executor exec vitest run src/driver.test.ts -t '编译阶段超过预算'
# 连续 3 次均 1 passed | 23 skipped，exit=0
RUNTIME=runc sh fixtures/executor/record.sh
# exit=0；重录后 7 份夹具 cmp 全 SAME
pnpm lint && pnpm typecheck && pnpm test && pnpm build
# 全部 exit=0；executor 116 + server 123 + web 42 = 281 passed
```

至此两轴必修 0 项、全部判据有处置且已修复核成立，交付判据满足，`Status` 改为 `ready-for-human`。
