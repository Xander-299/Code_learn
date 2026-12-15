# 02d: 隐藏测试注入与两段式判定

**What to build:** 请求里给一组 **Hidden Test** 时，把它们包进一个独立模块、追加到学员源码末尾之后注入，学员的行号因此完全不变。编译与运行分成两次调用：编译失败就停在 `compile_error`，不进入运行；编译成功才跑测试，且只跑注入的那个模块，学员自己写的 `#[test]` 不参与判定。结果逐条回来，编译与运行的耗时分开报。

**规格：** [executor-contract/spec.md](../../executor-contract/spec.md) —— 「编译与运行必须分两次调用」「注入与过滤」两节。

**Blocked by:** 02c

**Status:** ready-for-human

- [x] 请求带测试时，测试被追加在源码末尾之后；学员代码里的编译错误行号不变 —— 注入函数对**注入后的整段文本**断言「前 N 行与源码逐行相同」，见 `src/hiddenTests.test.ts` 的「测试模块追加在末尾，学员的每一行原位不动」；再拿真编译器证一次：协议缝用例「带测试 + 第 2 行语法错误 → compile_error：学员的行号不变，且不进入运行阶段」断言诊断的 `rendered` 含 `src/main.rs:2:20`、`spans` 里有 `lineStart 2 / columnStart 20`。跑法见 `## Comments`。
- [x] 编译失败不进入运行阶段：响应里没有运行耗时，也没有测试结果 —— 同一条协议缝用例断言 `runMs === null`、`tests` 是空数组、`stdout` 为空串，而 `compileMs > 0`；`src/worker.ts:130` 的判据是「编译不是 `ok`、或请求里没有测试，就不进运行阶段」。
- [x] 注入的测试全绿 → `passed`，逐条带名字与通过状态 —— 协议缝用例「请求带测试、全绿 → passed：逐条带测试函数名与通过状态，编译与运行耗时分开」断言 `status: passed`、两条的名字是 `doubles_negative` / `doubles_two`（测试函数名，不带模块前缀）、每条 `status: passed`。
- [x] 其中一条断言失败 → `test_failed`，能指出是哪一条并带 panic 文本 —— 协议缝用例「注入的测试里有一条断言失败 → test_failed：指得出是哪一条，并带 panic 文本」断言失败那条的 `name` 是 `doubles_negative_numbers`、`panic` 含 `assertion \`left == right\` failed` 与 `left: -6`，通过那条没有 `panic`。
- [x] 学员自己写的必失败 `#[test]` 不影响判定 —— 协议缝用例「学员自己写的必失败 #[test] 不参与判定：只跑注入的那个模块」把一条必失败的 `#[test]` 写进学员源码末尾，断言 `status: passed` 且 `tests` 里只有注入的那两条。
- [x] 响应里编译与运行的耗时分开 —— 上面两条跑过测试的真容器用例都断言 `compileMs > 0` 且 `runMs > 0`；编译失败那条断言 `runMs` 为 `null`，因为 `buildFeedback` 只在编译成功时填它。
- [x] 协议缝测试覆盖以上各条，对着真容器跑 —— `src/driver.test.ts` 的「协议缝：真容器 + 真编译器」里，「worker 启动先报 ready…」与「容器以无网络、cap 全丢、runc 启动」两条用 `openWorkerSession()`，其余用例都用 `runInSandbox()`；两条路径都起**真容器**、跑真 `cargo`。docker daemon 或工具链镜像不在时整组跳过并打印原因（沿用 02c 的 `probeSandbox()`）。条数、耗时与红测见 `## Comments`。

## Comments

### 2026-12-15 交付（实现者记录）

**做了什么**

- **`src/hiddenTests.ts`（新）**：注入与收回两件事，都是纯函数（CI 可跑）。
  - `injectHiddenTests(source, tests)`：把测试包进 `mod <模块> { use super::*; … }`、**追加到学员源码末尾之后**（ADR 0006）。学员最后一行没有换行时会补一个空行，别让模块粘在他那行后面；测试代码**原样**进去，不重新缩进（多行字符串里的缩进是内容的一部分）。模块名按 `^[A-Za-z_][A-Za-z0-9_]*$` 校验，不是可用的标识符就返回人读的原因——那时编译会失败，而错会指到学员代码之外的行上，不该算成 `compile_error`。
  - `readHiddenTestResults(outcome, module)`：把 libtest 的 `<模块>::<函数>` 收回成**测试函数名**，并核对「跑的全是注入的那些」：一条都没跑、或混进一条不属于该模块的测试，都返回原因（由 worker 落 `test_error`）。
- **`src/worker.ts`**：注入 → 写 crate → 编译（`cargo test --no-run --message-format=json`，诊断只从这一次取）→ **编译成功且请求带测试才**第二次调 `cargo test --offline -- --test-threads=1 <模块>`（判据在 `src/worker.ts:130`，运行阶段在 `:168` 起的 `runHiddenTests`）。运行阶段的结果交给 `parseRunOutput`，再由 `readHiddenTestResults` 收回名字。运行阶段的 `stdout` / `stderr` 按「学员程序自己的输出」判，是空串（见偏离第 4 条）。`NOT_TRUNCATED` 常量（原 `EMPTY_TRUNCATION`，2026-12-15 判据项处置改名）收掉了两段各自手写的 `{stdout:false,stderr:false}`。
- **`src/hiddenTests.test.ts`（新，CI 可跑）**：追加在末尾、学员末行无换行、`use super::*` 与测试代码原样、模块名不是标识符、去前缀、一条都没跑、混进别人的测试、名字只剩前缀。
- **`src/driver.test.ts`**：换掉 02c 的占位用例「请求带 tests → `test_error`（本张只做编译）」，新增四条对真容器的用例（全绿 / 一条失败 / 学员自己的必失败测试 / 编译失败不进运行阶段）与一条「模块里没有 `#[test]`」。新用例复用一份 `DOUBLER`：`double` **不 pub**，注入的测试能调用它（ADR 0006 的第二条在真编译器里再证一次）。
- **`src/driver.ts`、`src/protocol.ts`**：注释跟着改——`tests` 不再回 `test_error`；`SandboxRunRequest.tests` 与 `HiddenTests` 现在写清楚注入发生在 worker、`null` 表示只编译。
- **`packages/executor/README.md`**：新增「编译与运行：两次调用」一节（两次命令、注入只往后追加、名字收回到测试函数名、运行阶段 stdout 为空串的理由），表格加 `src/hiddenTests.ts`，留白清单改成 02e/02f 剩下的两件。

**怎么验证的**（全部在 WSL 原生盘的 `/home/panda/code-learn` 里跑，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）

```sh
pnpm --filter @code-learn/executor test ; echo "exit=$?"
```

```
 ✓ src/hiddenTests.test.ts (8 tests) 9ms
 ✓ src/parseLibtest.test.ts (13 tests) 17ms
 ✓ src/protocol.test.ts (13 tests) 14ms
 ✓ src/buildFeedback.test.ts (7 tests) 14ms
 ✓ src/parseCompile.test.ts (11 tests) 14ms
 ✓ src/driver.test.ts (9 tests) 11801ms
   ✓ 协议缝：真容器 + 真编译器 (9)
     ✓ 能编译的代码 → passed（tests 为 null 是合法输入） 1226ms
     ✓ 语法错误 → compile_error，诊断带行列与编译器原文 1118ms
     ✓ worker 启动先报 ready；同一个会话里两次 run 串行、按 runId 配对 1325ms
     ✓ 容器以无网络、cap 全丢、runc 启动 1234ms
     ✓ 请求带测试、全绿 → passed：逐条带测试函数名与通过状态，编译与运行耗时分开 1249ms
     ✓ 注入的测试里有一条断言失败 → test_failed：指得出是哪一条，并带 panic 文本 1244ms
     ✓ 学员自己写的必失败 #[test] 不参与判定：只跑注入的那个模块 1290ms
     ✓ 带测试 + 第 2 行语法错误 → compile_error：学员的行号不变，且不进入运行阶段 1100ms
     ✓ 注入的模块里一条 #[test] 都没有 → test_error，不是「全绿」（没有判定就不能说通过） 1229ms
 Test Files  6 passed (6)
      Tests  61 passed (61)
exit=0
```

```sh
pnpm lint ; echo "exit=$?"        # eslint .
pnpm typecheck ; echo "exit=$?"   # 三个包
pnpm build ; echo "exit=$?"       # 三个包（协议缝用编好的 dist/）
pnpm test ; echo "exit=$?"        # executor 61 + server 2 + web 9
```

四条均 `exit=0`；`pnpm test` 合计 **72 条通过**（executor 61 / server 2 / web 9），另两个包的数字与 02c 收工时一致。

一份带测试的 **Feedback** 长什么样（下面这份是**一次性**输出，用来把形状说清楚；**可复跑的是上面那条 `pnpm test`**，它不是证据）：

```
{
  "runId": "demo-02d",
  "status": "test_failed",
  "compileMs": 226,
  "runMs": 35,
  "toolchain": "rustc 1.83.0 (90b35a623 2024-11-26)",
  "diagnostics": [],
  "stdout": "", "stderr": "",
  "tests": [
    { "name": "doubles_negative_numbers", "status": "failed",
      "panic": "thread '__hidden_tests::doubles_negative_numbers' panicked at src/main.rs:19:5:\nassertion `left == right` failed\n  left: -6\n right: 6\n…" },
    { "name": "doubles_small_numbers", "status": "passed" }
  ],
  "truncated": { "stdout": false, "stderr": false }
}
```

**断言能红**（不是恒真；每条都在 WSL 副本上改一处、跑完用 `scripts/sync-to-wsl.sh` 还原、`git status` 确认工作树回到交付状态）

```sh
# A. 不收回模块前缀（`const name = test.name.slice(prefix.length)` → `const name = test.name`）
vitest run src/hiddenTests.test.ts
#   → 8 条里 2 failed：expected [ { name: '__hidden_tests::doubles_two' … } ] to deeply equal [ { name: 'doubles_two' … } ]

# B. 注入放到源码之前（把 `${source}${separator}${block}` 换成 `${block}${separator}${source}`）
vitest run src/hiddenTests.test.ts
#   → 8 条里 2 failed：expected [ 'mod __hidden_tests {', … ] to deeply equal [ 'fn main() {', … ]

# C. 去掉运行阶段的过滤器（`['test','--offline','--','--test-threads=1', module]` 不带 module）
vitest run src/driver.test.ts -t '不参与判定'
#   → 1 failed：expected 'test_error' to be 'passed'（学员那条必失败测试混了进来，守卫把它判成 test_error）

# D. 运行耗时不报（`ms: run.ms` → `ms: null`）
vitest run src/driver.test.ts -t '全绿'
#   → 1 failed：Error: 跑过测试却没有运行耗时

# E. 去掉「一条都没跑」的守卫（删 readHiddenTestResults 开头那三行）
vitest run src/hiddenTests.test.ts                       # → 1 failed：expected [] to include '注入的测试一条都没跑'
vitest run src/driver.test.ts -t '都没有'                 # → 1 failed：expected 'passed' to be 'test_error'
```

E 的第二条正好复现了 02b 审查留给本张的那个洞：去掉守卫，`running 0 tests` 就会被当成「全绿」。

**偏离规格 / 字面的地方（点名）**

1. **`tests[].name` 给的是测试函数名**（`doubles_two`），不是 libtest 那个带模块前缀的全名（`__hidden_tests::doubles_two`）。依据是契约的响应示例（请求里 `fn a()` 对应响应里的 `"name":"a"`）与 GLOSSARY 的 **Test Label**「按测试函数名与测试对应」。层差留在同一处：`parseLibtest`（02b）继续只认 libtest 原文、测试也继续按全名断言，**收回发生在 `hiddenTests.ts`**。
2. **注入的模块里一条 `#[test]` 都没有 → `test_error`，不是 `passed`**。02b 的「发现但没动」把 `running 0 tests → passed` 留给 02d/07；没有判定就不能说全绿，而且这是内容作者/平台的错，不是学员的。
3. **混进一条不属于注入模块的测试 → `test_error`**。libtest 的过滤器是**子串匹配**：学员写一条名字里含模块名的 `#[test]` 也会被跑进来，那时判定里会混进一条不是我们写的测试。宁可说自己判不了，也不替学员判别人的测试。反过来，注入模块里的每条测试全名都含模块前缀，过滤器不会漏掉它们；子串匹配只可能多跑。
4. **运行阶段的 `stdout` / `stderr` 恒为空串**（02b 留给 02d/07 的第二处归属）。跑测试时学员的 `main` 不执行；libtest 的判定文本与 cargo 的进度行都不是学员程序说的话，失败测试被捕获的输出已经在它那条的 `panic` 里——`docs/spec.md` §5.2 的响应例子同样把测试判定的 `stdout` 写成空串。学员程序的输出只有在将来「跑程序」的那条路径上才有内容，呈现是 07。
5. **`tests` 为 `null` 时仍然不进运行阶段**（沿用 02c 的行为）。协议里没有可过滤的模块，而「不带过滤器跑一次」会让学员自己写的 `#[test]` 参与判定，与「注入与过滤」相反。所以那种请求只有编译段的耗时。
6. **模块名按 Rust 标识符校验**，不合格落 `test_error` 而不是 `compile_error`：模块名由平台给，不是学员写的。Rust **关键字**没有拦（`mod`、`fn` 之类名字仍会走到编译期失败），见下面「发现但没动的」。
7. **`limits` 仍不施加、`truncated` 恒为 `false`**（02e）。`timeout` 状态本张仍然不会出现。
8. **`parseLibtest` / `parseCompile` 一行未改**，`buildFeedback` 也未改：本张只接上第二段调用。新增 `src/hiddenTests.test.ts` 的理由与 02b/02c 相同——协议缝要容器与 1.3 GB 镜像、进不了 CI，而「拼源码」与「收名字」正是容易写错的地方。
9. **`NOT_TRUNCATED`（原 `EMPTY_TRUNCATION`）是 worker 内的常量**，不是新协议字段；响应行仍是契约那十个字段。
10. **worker 的 `execFile` `maxBuffer` 是 8 MiB 的自保上限，不是规格的 256 KiB 执行截断**（沿用 02c 偏离第 12 条）：单次 `cargo` 调用输出超过它就落 `test_error`（`src/worker.ts` 的 `MAX_OUTPUT_BYTES`）。规格「资源上限」的 256 KiB 截断与 `truncated` 标记仍是 02e。

**发现但没动的（点名，留给后面）**

1. **注入的测试自己编译不过时，状态是 `compile_error`，诊断指到学员代码之外的行上**。对学员来说那看起来像「我的代码错了」。要把「注入模块自己的编译错误」与学员的分开，需要另一条判据（例如先单独编译学员源码，或用 Reference Solution 兜）。本张没做，也没在规格里找到该由谁定。
2. **模块名是 Rust 关键字**（`mod`、`fn`、`type`…）时，标识符校验放行，失败形式同上一条。
3. **运行阶段含一次「新鲜度检查」的编译**：第二次 `cargo test` 会先确认 crate 已编好（通常是一次热编译的量级），那段时间算进 `runMs`。规格没把它拆出来，本张也没拆。
4. **`tests: null` 时学员的 `println!` 没有出口**（偏离第 5 条的另一面）：将来若要让学员看到自己程序的输出，需要一条「跑程序」的调用，而那不在本张协议里。
5. **worker 仍按一次调用起容器**（约 1.2 s 一次），跨 Run 复用与空闲回收是 02f；`openWorkerSession()` 这一层接得上。
6. **02c 留下的几件没动**：`docker cp` 没有完整性校验、镜像里 `CARGO_HOME` 可写的自证、`docs/spec.md` §6 仍写「gVisor 容器」——都记在 02c 的工单里，本张不碰。
7. **02c 的 J-02（同一会话第二次 run 的残留）少了一条风险**：注入的测试就在 `src/main.rs` 里，而整份 `main.rs` 每次重写，所以「上一次的测试模块残留」不会发生；`target/` 的残留仍是 02f 的事，本张没改 `writeCrate` 的覆盖面。
8. **`docs/spec.md` §6.2 第 3 步原写单次 `cargo test __hidden_tests -- --test-threads=1`**，与执行器契约的「两次调用」冲突。已按 02d 审查 R-01 改成两次调用（先 `cargo test --no-run --message-format=json` 只编译、诊断取自它的 JSON 流；编译成功后再 `cargo test --offline -- --test-threads=1 __hidden_tests` 只跑注入模块）。§6 里「gVisor 容器」与 ADR 0009 的不一致仍是 02c 登记的另一条，本张没混进来。

### 2026-12-15 第 1 轮修订（实现者记录）

按 `reviews/02d-hidden-tests-and-two-phase.md` 只修两条必修，判据项未动。

**R-01（`docs/spec.md` 与两次调用冲突）**

- `docs/spec.md` §6.2 第 3 步改成两次调用的说法：先 `cargo test --no-run --message-format=json` 只做编译、诊断从 JSON 流取，编译成功后再 `cargo test --offline -- --test-threads=1 __hidden_tests` 只跑注入模块。
- 工单「发现但没动的」第 8 条同步改为已修订；§6 的「gVisor 容器」问题按 02c 登记，不混入。执行器代码未动。

**R-02（验收第 7 条声称不实）**

- 该条改为「『worker 启动先报 ready…』与『容器以无网络、cap 全丢、runc 启动』两条用 `openWorkerSession()`，其余用例都用 `runInSandbox()`；两条路径都起真容器、跑真 cargo」，不再声称整组都以 `runInSandbox()`。

**回归**（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）

```sh
pnpm lint ; echo "exit=$?"
pnpm typecheck ; echo "exit=$?"
pnpm build ; echo "exit=$?"
pnpm test ; echo "exit=$?"
```

```
 ✓ src/hiddenTests.test.ts (8 tests) 11ms
 ✓ src/protocol.test.ts (13 tests) 17ms
 ✓ src/parseCompile.test.ts (11 tests) 20ms
 ✓ src/parseLibtest.test.ts (13 tests) 21ms
 ✓ src/buildFeedback.test.ts (7 tests) 25ms
 ✓ src/driver.test.ts (9 tests) 13337ms
   ✓ 协议缝：真容器 + 真编译器 (9)
 Test Files  6 passed (6)
      Tests  61 passed (61)
```

四条均 `exit=0`；`pnpm test` 合计 **72 条通过**（executor 61 / server 2 / web 9）。协议缝 9 条对真容器全绿。

### 2026-12-15 判据项处置（实现者记录）

按人批（2026-12-15：J-01–J-07 处理一下）逐条落地；七条都采纳了审查者建议，无新增必修。

| ID | 处置 | 状态 | 证据 |
|---|---|---|---|
| J-01 | worker 抽出局部常量 `compilePhase`，两处 `buildFeedback` 共用 | 已修 | `grep -n 'compilePhase' packages/executor/src/worker.ts` → `:127` 定义、`:137` 与 `:150` 两处使用 |
| J-02 | `readHiddenTestResults` 恒写 `{ ...test, name }`（两支等价） | 已修 | `grep -n 'results.push' packages/executor/src/hiddenTests.ts` → `:73`；`hiddenTests.test.ts` 8 条全绿（两种形状仍断言） |
| J-03 | README 删掉与「还没有的」逐条重复的留白 bullets，改为一句指路 | 已修 | `grep -n '还没有的\|留白' packages/executor/README.md` → `:50`（指路句）、`:89`（唯一清单）；02e/02f 只在一处写全 |
| J-04 | 「测试名」改称「libtest 全名」；包内零命中 | 已修 | `grep -rn '测试名' packages/executor` → 零命中；`hiddenTests.ts:49` 注释、`:72` 文案已改；测试断言文案 `只有模块前缀` 仍匹配 |
| J-05 | `EMPTY_TRUNCATION` 改名 `NOT_TRUNCATED` | 已修 | `grep -n 'NOT_TRUNCATED\|EMPTY_TRUNCATION' packages/executor/src/worker.ts` → 只剩 `NOT_TRUNCATED`（`:57` 定义、`:127`、`:159`） |
| J-06 | 去掉 `tests.code.trimEnd()`：测试代码逐字原样进入 | 已修 | `grep -n 'body = tests.code' packages/executor/src/hiddenTests.ts` → `:39`；`hiddenTests.test.ts` 的「测试代码原样进去」等 8 条全绿 |
| J-07 | 偏离清单补第 10 条（8 MiB 自保沿用 02c 第 12 条）；第 3 条补「注入测试全名都含模块前缀，过滤器不会漏」 | 已修 | 本文件偏离清单第 3 条与第 10 条在位 |

**回归**（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）

```sh
pnpm lint ; echo "exit=$?"
pnpm typecheck ; echo "exit=$?"
pnpm build ; echo "exit=$?"
pnpm test ; echo "exit=$?"
```

```
 ✓ src/hiddenTests.test.ts (8 tests) 11ms
 ✓ src/protocol.test.ts (13 tests) 17ms
 ✓ src/parseCompile.test.ts (11 tests) 20ms
 ✓ src/parseLibtest.test.ts (13 tests) 21ms
 ✓ src/buildFeedback.test.ts (7 tests) 25ms
 ✓ src/driver.test.ts (9 tests) 13865ms
   ✓ 协议缝：真容器 + 真编译器 (9)
 Test Files  6 passed (6)
      Tests  61 passed (61)
```

四条均 `exit=0`；`pnpm test` 合计 **72 条通过**（executor 61 / server 2 / web 9）。协议缝 9 条对真容器全绿。
