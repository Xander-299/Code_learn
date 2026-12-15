# 02c: 行协议与宿主驱动

**What to build:** 第一次真的把代码送进沙箱：宿主侧一次调用（源码字符串进），容器里的 worker 收一行 `run`、干活、回一行 `result`。能编译的代码回 `passed`，语法错误回 `compile_error` 且诊断带行号。协议是 JSON Lines，一问一答按 `runId` 配对，worker 启动先报一行 `ready` 带工具链版本。这一张只做「编译」这一段，运行阶段留给 02d。

**规格：** [executor-contract/spec.md](../../executor-contract/spec.md) —— 「协议」一节。

**Blocked by:** 02b

**Status:** ready-for-human

- [x] 宿主侧一次调用把源码喂进容器，拿回一行 `result`：状态、工具链版本、编译耗时、诊断、stdout/stderr —— `src/driver.ts` 的 `runInSandbox()` 是那次调用，返回的就是契约响应行还原出来的**Feedback**；`pnpm --filter @code-learn/executor demo sandbox ../../fixtures/executor/cases/compile-error/main.rs` 把它的输出原样打出来，七个字段逐个可看（输出贴在 `## Comments`）
- [x] worker 启动先发 `ready`；请求与响应按 `runId` 配对，串行一问一答 —— `src/driver.test.ts` 的「worker 启动先报 ready…」：`openWorkerSession()` 的握手只认第一行 `ready`（其它行一律抛错），同一个会话里连续两次 `run` 分别回 `pair-a` 与 `pair-b`；`src/protocol.test.ts` 的「runId 对不上就不认」单独覆盖配对判据（红测见 `## Comments`）
- [x] 能编译的代码 → `passed`；语法错误 → `compile_error`，诊断带行列与原文 —— `src/driver.test.ts` 两条用例，都对着真容器：`fn main() { println!… }` → `passed`；第 2 行写成 `let total = 1 +;` 的源码 → `compile_error`，`level: error`、`rendered` 含 `src/main.rs:2:20`、`spans` 里有一处 `lineStart 2 / columnStart 20`
- [x] 请求里 `tests` 为 `null` 是合法输入（没有测试的 Run）—— 上面那条 `passed` 用例显式传的就是 `tests: null`；`src/protocol.test.ts` 另有一条断言这种请求能被读出来（不是漏字段）
- [x] 容器以无网络、cap 全丢启动；其余上限与加固见 02e —— `src/driver.test.ts` 的「容器以无网络、cap 全丢、runc 启动」用 `docker inspect` 断言 `HostConfig.NetworkMode=none`、`CapDrop` 含 `ALL`、`Runtime=runc`；行为层面的证明（`CapEff` 全零、没有 network namespace）与其余上限按工单约定留给 02e
- [x] 协议缝测试对着真容器跑通；它在 GitHub 托管的 CI 里起不来，跳过时写明原因，不要让它静默通过 —— 见 `src/driver.test.ts` 顶部的 `probeSandbox()`：docker daemon 不在、或工具链镜像不在，整组用例 `describe.skip`，并向 stderr 打印一行原因（本机实跑全绿；用不存在的镜像 tag 复现跳过，两条证据都在 `## Comments`）

## Comments

### 2026-12-15 交付（实现者记录）

**做了什么**

- **`src/protocol.ts`（新）**：行协议的线上形状与编解码——`RunRequest` / `ReadyMessage` / `ResultMessage`、`encodeLine()`、`readRequest()` / `readReady()` / `readResult()`、按行切流的 `LineSplitter` 与 `linesOf()`。宿主与容器共用它，所以「一行消息长什么样」只有一处。它只做**结构**校验：哪条算**Diagnostic** 仍由 `parseCompile.ts` 判。
- **`src/worker.ts`（新）**：容器里的那个进程。启动先跑 `rustc --version`、把原文当 `ready` 发出去；然后逐行收 `run`：写 `Cargo.toml` 与 `src/main.rs`（crate 形状与 `fixtures/executor/record.sh` 一致，ADR 0006）、跑 `cargo test --no-run --message-format=json`、把捕获交给 02b 的 `parseCompileOutput`、再交给 `buildFeedback` 合成，最后回一行 `result`。
- **`src/driver.ts`（新）**：宿主侧。`docker create`（`--rm -i --network=none --cap-drop=ALL --runtime=runc`）→ `docker cp dist/. 容器:/tmp/executor` → `docker start -a -i` 把容器的 stdin/stdout 接成行协议 → 等 `ready` → 按顺序问。`runInSandbox()` 是「一次调用」的形态，`openWorkerSession()` 是拆开形态（`ready` 已到，可连问多次）。
- **`src/cli.ts`**：加 `sandbox <Rust 源文件>` 子命令，让协议缝有一条能手工跑的命令（就是 `## Comments` 里贴的那条）。
- **`src/protocol.test.ts`（新，CI 可跑）**：编解码与按行切流的纯函数用例——半行、跨块、`\r`、`runId` 不符、未收录的 `status`、缺行列的 span。
- **`src/driver.test.ts`（新，协议缝，Docker 门控）**：五条用例，见验收清单。
- **`packages/executor/README.md`**：补「协议缝：容器里的 worker 与宿主驱动」一节（协议形状、`docker cp` 的理由、本张三处留白、CI 跳过的条件与原因）、命令一节补 `pnpm build` 与 `demo sandbox`、表格补三个新文件。
- **`infra/executor-image/README.md`**：02a 把「worker 怎么进容器」留给了本张，答案写进「这个镜像里故意没有的东西」那一节（镜像仍然不 `COPY`，`docker cp` 送 `dist/`）。
- **`src/worker.ts` 的 crate 位置是 `/work/crate`**：`/work` 在镜像里属于 `runner`（02a），02e 换只读根文件系统时 `/work` 与 `/tmp` 是可写的那两个。

**怎么验证的**（全部在 WSL 原生盘的 `/home/panda/code-learn` 里跑，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）

```sh
pnpm --filter @code-learn/executor test ; echo "exit=$?"
```

```
 ✓ src/parseCompile.test.ts (11 tests) 11ms
 ✓ src/parseLibtest.test.ts (13 tests) 18ms
 ✓ src/buildFeedback.test.ts (7 tests) 12ms
 ✓ src/protocol.test.ts (12 tests) 12ms
 ✓ src/driver.test.ts (5 tests) 7013ms
   ✓ 协议缝：真沙箱 + 真编译器 (5)
     ✓ 能编译的代码 → passed（tests 为 null 是合法输入） 1101ms
     ✓ 语法错误 → compile_error，诊断带行列与编译器原文 1017ms
     ✓ worker 启动先报 ready；同一个会话里两次 run 串行、按 runId 配对 1461ms
     ✓ 容器以无网络、cap 全丢、runc 启动 1133ms
     ✓ 请求带 tests → test_error（本张只做编译；02d 会换掉这条） 1023ms
 Test Files  5 passed (5)
      Tests  48 passed (48)
exit=0
```

（这是第 1 轮修订前的记录：用例组名「真沙箱」已按 R-01 改为「真容器」，`protocol.test.ts` 已按 R-02 多一条用例，测试数 48 → 49；本轮重跑的输出见文末「第 1 轮修订」。）

```sh
pnpm lint ; echo "exit=$?"        # eslint .
pnpm typecheck ; echo "exit=$?"   # 三个包
pnpm test ; echo "exit=$?"        # executor 48 + server 2 + web 9
pnpm build ; echo "exit=$?"
```

四条均 `exit=0`；`pnpm test` 合计 **59 条通过**（executor 48 / server 2 / web 9），另外两个包的数字与 02b 收工时一致。

演示（这张工单要求的「一次调用」，源码进容器、真编译器编一次）：

```sh
pnpm --filter @code-learn/executor demo sandbox ../../fixtures/executor/cases/compile-error/main.rs ; echo "exit=$?"
```

```
{
  "runId": "e397e7aa-5198-49fd-965c-1d30543cc2ba",
  "status": "compile_error",
  "compileMs": 127,
  "runMs": null,
  "toolchain": "rustc 1.83.0 (90b35a623 2024-11-26)",
  "diagnostics": [
    { "level": "error", "code": "E0308", "message": "mismatched types",
      "rendered": "error[E0308]: mismatched types\n --> src/main.rs:6:5\n …",
      "spans": [ { "lineStart": 6, "columnStart": 5, "lineEnd": 6, "columnEnd": 16 },
                 { "lineStart": 5, "columnStart": 16, "lineEnd": 5, "columnEnd": 19 } ] }
  ],
  "stdout": "", "stderr": "", "tests": [],
  "truncated": { "stdout": false, "stderr": false }
}
exit=0
```

诊断指向 `src/main.rs:6:5`，就是学员代码里那一行——样例文件末尾追加的 `mod __hidden_tests` 没有把行号推走（ADR 0006 那条保证第一次在真容器里被看到）。

跳过时写明原因（用不存在的镜像 tag 复现 GitHub 托管 runner 的情形）：

```sh
EXECUTOR_IMAGE=code-learn/executor:no-such-tag ./node_modules/.bin/vitest run src/driver.test.ts
```

```
stderr | src/driver.test.ts
[协议缝] 跳过：镜像 code-learn/executor:no-such-tag 不存在：GitHub 托管的 runner 不构建这个 1.3 GB 的镜像（构建见 sh docs/setup/smoke-rust.sh）

 ↓ src/driver.test.ts (5 tests | 5 skipped)
 Test Files  1 skipped (1)
      Tests  5 skipped (5)
exit=0
```

（这是 J-08 修订前的跳过文案：「构建见 sh docs/setup/smoke-rust.sh」。现在 `src/driver.test.ts` 的跳过原因写的是「构建命令见 docs/setup/smoke-rust.sh：sh docs/setup/smoke-rust.sh」；用例数不变。）

**断言能红**（不是恒真；三条都在 WSL 副本上改一行、跑完 `scripts/sync-to-wsl.sh` 还原、`git status` 确认工作树回到交付状态）：

```sh
sed -i "s/--network=none/--network=bridge/" src/driver.ts
# ✓ 容器以无网络…   → 1 failed / 4 passed：Received "bridge"，Expected "none"

sed -i "s/return { status: 'compile_error', diagnostics, errorReason: null }/return { status: 'ok', diagnostics, errorReason: null }/" src/parseCompile.ts
# ✓ 语法错误 → compile_error…    → 1 failed / 4 passed：expect(feedback.status).toBe('compile_error')

sed -i "s/runId !== expectedRunId/false/" src/protocol.ts
# ✓ runId 对不上就不认      → 1 failed / 11 passed
```

**`dist/` 不在时也能跑**：删掉 `packages/executor/dist` 后直接跑协议缝，`beforeAll` 的 `tsc -p tsconfig.build.json` 会把它重新编出来（实测 5 passed，跑完 `dist/worker.js` 就在那里）。这样做是为了不让「上一次留下的旧 worker」冒充这次的实现——容器里没有 `tsc`，跑进容器的是编好的 JS。

**跑完不留容器**：`docker ps -a | grep -c code-learn` 为 `0`（`--rm` 加上 `close()` 里的 `docker rm -f`）。

**偏离规格 / 字面的地方（点名）**

1. **`toolchain` 给的是 `rustc --version` 的原文**（`rustc 1.83.0 (90b35a623 2024-11-26)`），规格的响应示例写的是 `rustc 1.83.0`。取原文是为了让版本漂移一眼可见；用例用 `^rustc 1\.83\.0` 前缀断言，不过度钉死 hash。
2. **请求带 `tests` 时回 `test_error`**，而不是悄悄忽略它。本张只做编译这一段，带了测试还回 `passed` 就是在撒谎；`src/driver.test.ts` 有一条专门用例把这个占位行为钉住，**02d 落地注入时换掉它**。
3. **`limits` 收进协议、原样传给 worker，但不施加**；`truncated` 恒为 `false`。所以 `timeout` 状态本张还不会出现（规格「资源上限」与「沙箱加固」是 02e）。
4. **worker 用 `docker cp` 进容器，不 `COPY` 进镜像**（02a 在 Comments 里把这条决定留给了本张）。理由是 worker 改一次不必重建那个 1.3 GB 的镜像；ADR 0009 禁止的是把宿主目录**挂进** **Execution Sandbox**，`cp` 是单向复制，容器里看不到宿主任何路径。
5. **进容器的是整个 `dist/`**，不是脚手写的文件清单。清单会随 import 变化悄悄失效，而整个目录只有几十 KB。
6. **容器按一次调用起**（约 1.2 s 一次），不是规格「每标识一个 worker」。worker 常驻、跨 Run 复用与空闲回收是 02f；`openWorkerSession()` 已经把会话这一层留出来了，02f 接得上。
7. **编译阶段的 `stdout` / `stderr` 都是空串**：本张没有跑学员程序，也没把 cargo 的进度行塞进去（那不是学员程序的标准输出）。运行阶段的输出是 02d。
8. **失败测试的文本字段叫 `panic`**，契约示例行里叫 `message`——沿用 02b 已定的取舍（`feedback.ts` 头注与 02b 偏离第 7 条），响应行就是同一份 **Feedback** 加一个 `type`。
9. **新增 `src/protocol.test.ts`**：编解码是纯函数，放在 CI 里跑，理由与解析缝相同（协议缝要容器与 1.3 GB 镜像，进不了 CI；而「一行消息怎么读」正是容易写错的地方）。
10. **驱动层把协议错误也落成 `test_error`**（半行、`runId` 不符、容器中途退出），原因只进日志——响应行按契约不许多带字段（02b 偏离第 3 条同一套做法）。
11. **`packages/executor/README.md` 与 `infra/executor-image/README.md` 跟着改了**：前者是包入口（新文件、新命令、跳过的条件），后者是 02a 留给本张那条决定的落点。
12. **worker 的 `execFile` `maxBuffer` 是 8 MiB 的自保上限，不是规格的 256 KiB 执行截断**：单次 `cargo` 调用的输出超过它，整条判定落 `test_error`（`src/worker.ts` 的 `MAX_OUTPUT_BYTES` 与上方注释）。规格「资源上限」的 256 KiB 输出截断与 `truncated` 标记仍是 02e 的事；两者数量级不同，别把 8 MiB 当成已实现的截断。

**发现但没动的（点名，留给后面）**

1. **没有预算就没有兜底**：worker 若卡住不回答，调用方会一直等（规格「编译阶段超过 30 秒 → timeout」是 02e）。协议缝用例靠 vitest 的 60 s 用例超时兜底；真超时的话可能留一个容器，因为 `--rm` 只在附着的那条 `docker start` 客户端退出后才生效。
2. **`docs/spec.md` §6 仍写「spawn 一个 gVisor 容器」**，与 ADR 0009 的 `local` 档（`runc`）不一致。02a 已点名，本张没动（改协议与执行器描述该由 02e/02f 或专门一张收口）。
3. **`running 0 tests → passed`**（02b 的「发现但没动」第 1 条）在协议缝里还看不到：本张请求里 `tests` 只能是 `null`，过滤器与「一条都没匹配上」是 02d 的事。
4. **镜像里 `CARGO_HOME` 可写**这条前提（02a 的 R-08）本张没碰：worker 只用标准库、无依赖，`cargo` 不需要往那里写。等 02e 上只读根文件系统时由它的自证回答。
5. **`docker cp` 没有做完整性校验**（例如比对 `sha256`）。容器是本地起的、`dist` 是刚编出来的，本张认为不值得加；如果 02e/02f 把它挪到更长的生命周期上，这条要重新看。
6. **`excerpt` 现在有四处**：两个解析器各一份（上限 120）、`protocol.ts` 一份（协议行，上限 120）、`driver.ts` 一份（docker 的 stderr，上限 300）。02b 的 J-03 把「抽公共模块」留给「真出现第三处时」——现在到了，但两个新处的用途与上限都不同，抽成一个要么带参数（那就不再是「同一份」），要么把 02b 的解析器一起改（不属于本张）。**留给审查判**：接受，或下一张一起抽。（2026-12-15 判据项处置：人批准现在抽，已收进 `src/text.ts`，`parseCompile` / `parseLibtest` 两份一并机械移动；见文末「判据项处置」。）
7. **同一 worker 会话第二次 `run` 不清理 crate 里的残留**：`writeCrate` 只覆盖 `Cargo.toml` 与 `src/main.rs`（`src/worker.ts`），别的文件会留到下一次。协议缝目前每个会话只做编译、且请求的 `tests` 只能是 `null`，单会话内还看不到影响；「每次 Run 的源码都是干净的」（规格 user story 15）与跨 Run 复用按工单映射属 02f，归 02d/02f 收口。

### 2026-12-15 第 1 轮修订（实现者记录）

按 `reviews/02c-line-protocol-and-host-driver.md` 只修两条必修，判据项未动。

**R-01（术语）**

- `src/driver.test.ts:10`、`:56`、`packages/executor/README.md:17`、`:74` 与验收清单两处的「真沙箱」改为「真容器」；用例组名现在是 `协议缝：真容器 + 真编译器`。
- `grep -rn '沙箱' packages/executor/src packages/executor/README.md` 只剩 `src/driver.ts:113` 的规格小节名引用（「沙箱加固」）。

**R-02（诊断 level 枚举）**

- `src/protocol.ts` 的 `readDiagnostics` 按 `DIAGNOSTIC_LEVELS`（`error` / `warning` / `note` / `help`）校验 `level`，未收录时返回 `响应行的诊断 level 是未收录的 banana`，不再只凭 `typeof` + 断言放行。
- `src/protocol.test.ts` 新增「未收录的诊断 level 不认」。
- 红测：把 `!DIAGNOSTIC_LEVELS.includes(level as DiagnosticLevel)` 临时换成 `false`，`pnpm --filter @code-learn/executor exec vitest run src/protocol.test.ts` → `1 failed, 12 passed (13)`；还原后 `13 passed (13)`。

**回归**（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）

```sh
pnpm lint ; echo "exit=$?"
pnpm typecheck ; echo "exit=$?"
pnpm build ; echo "exit=$?"
pnpm test ; echo "exit=$?"
```

```
 ✓ src/protocol.test.ts (13 tests) 23ms
 ✓ src/parseLibtest.test.ts (13 tests) 21ms
 ✓ src/parseCompile.test.ts (11 tests) 15ms
 ✓ src/buildFeedback.test.ts (7 tests) 17ms
 ✓ src/driver.test.ts (5 tests) 7199ms
   ✓ 协议缝：真容器 + 真编译器 (5)
 Test Files  5 passed (5)
      Tests  49 passed (49)
```

四条均 `exit=0`；`pnpm test` 合计 **60 条通过**（executor 49 / server 2 / web 9）。协议缝 5 条对真容器全绿。

### 2026-12-15 判据项处置（实现者记录）

按 `reviews/02c-line-protocol-and-host-driver.md` 的「判据项处置批注」逐条落地，无新增必修。

| ID | 处置 | 状态 | 证据 |
|---|---|---|---|
| J-01 | 偏离清单新增第 12 条：worker 的 8 MiB `maxBuffer` 是自保，不是规格的 256 KiB 执行截断 | 已修 | 本文件偏离清单第 12 条在位；`grep -n 'MAX_OUTPUT_BYTES' packages/executor/src/worker.ts` → `:48` 常量、`:139` 传给 `execFile`（注释在其上） |
| J-02 | 「发现但没动的」新增第 7 条：同一会话第二次 `run` 不清理 crate 残留，归 02d/02f | 已修 | 本文件「发现但没动的」第 7 条在位；行为未改，`writeCrate` 仍只写 `Cargo.toml` 与 `src/main.rs` |
| J-03 | 请求行读不出来时回空 `runId` 的约定写成注释 | 接受 | `grep -n '空 runId' packages/executor/src/worker.ts` → `:80` 的约定注释；响应行加日志行为不变 |
| J-04 | `excerpt(text, limit)` 与 `messageOf` 收进 `src/text.ts`；`failureFeedback` 收进 `src/feedback.ts`；各调用方改用共享实现 | 已修 | `grep -rn 'function excerpt\|function messageOf\|function failureFeedback' packages/executor/src` → 只剩 `src/text.ts:7`、`:15`、`src/feedback.ts:69`；`pnpm test` executor 49 条全绿（协议缝 5 条真容器） |
| J-05 | `RUN_STATUSES` 仍导出、`readRequest` 的校验不动 | 接受 | 依据人批（协议是契约面）；`grep -n 'export const RUN_STATUSES' packages/executor/src/protocol.ts` → `:79` 仍在位 |
| J-06 | `DriverOptions` 的裸字符串不动 | 接受 | 依据人批（收 branded type 收益为负）；`DriverOptions` 未改 |
| J-07 | `isSpawnFailure(error)` 命名谓词，注释随函数走 | 已修 | `grep -n 'isSpawnFailure' packages/executor/src/worker.ts` → `:144`（调用）、`:166`（定义）；判定条件与原写法一字不差 |
| J-08 | 跳过文案改成「构建命令见 docs/setup/smoke-rust.sh：sh docs/setup/smoke-rust.sh」；旧证据加注 | 已修 | `grep -n '构建命令见' packages/executor/src/driver.test.ts` → `:46`；本文件跳过证据块下有加注；协议缝 5 条仍全绿 |

**回归**（WSL 原生盘，先 `scripts/sync-to-wsl.sh`）

```sh
pnpm lint ; echo "exit=$?"
pnpm typecheck ; echo "exit=$?"
pnpm build ; echo "exit=$?"
pnpm test ; echo "exit=$?"
```

四条均 `exit=0`；`pnpm test` 合计 **60 条通过**（executor 49 / server 2 / web 9）；协议缝 5 条对真容器全绿。
