# 02a: 锁定版本的工具链镜像

**What to build:** 仓库里有一份能构建的镜像定义：钉死的 Rust 工具链加一个 Node 运行时，以非 root 用户运行，断网也能干活。构建出来的镜像里能编译并运行一个 Rust 程序，同一容器内连编两次都成功。后面每一张工单都踩在这层上——镜像不对，协议缝测的就是错的东西。

**规格：** [executor-contract/spec.md](../../executor-contract/spec.md) —— 「形态与边界」的工具链钉版本、Further Notes 的「环境前提」，以及「沙箱加固」里非 root 与断网两条。

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

- [x] 镜像能在 WSL 里构建成功；基础镜像与工具链版本钉死，不跟随最新 stable —— `sh docs/setup/smoke-rust.sh` 第 1 段先 `grep` 断言 `infra/executor-image/Dockerfile` 里是 `FROM rust:1.83…` 与 `COPY --from=node:26.15.0…`（写成 `latest` 就先失败），第 2 段 `docker build` 成功并打出 `镜像: [code-learn/executor:rust1.83.0-node26.15.0] 大小: 1314144299 字节`
- [x] 镜像内 `rustc --version` 是钉死的那个版本，`node --version` 可用 —— 第 3 段断言并打印 `rustc: rustc 1.83.0 (90b35a623 2024-11-26)`、`node: v26.15.0（node can run a script）`；版本不等就非零退出（还额外让 node 真跑了一段脚本，证明拷进去的可执行文件能用）
- [x] 容器以非 root 用户运行，构建目录对该用户可写 —— 第 4 段：`uid/用户/组: 10001 runner runner`、`/work: drwxr-xr-x 2 runner runner …，可写 ✓`；断言是容器内 `test -w /work` 加一次 `touch`/`rm`
- [x] 镜像内断网状态下能编译并运行一个 Rust 程序，输出正确 —— 第 5 段：冒烟容器一律 `--network=none`，断言 `程序输出: ok（网络: none）`
- [x] 同一容器内连编两次都成功（构建目录可写、可复用）—— 第 6 段在一次 `docker run` 里连编两次：`compile #1: 288 ms`、`compile #2: 388 ms`，随后 `./prog` 输出 `ok`；只要第二次失败脚本就非零退出
- [x] 一条命令自证以上各条，退出码 0；沿用 `docs/setup/smoke-rust.sh` 的验证方式，不另写一套 —— 就地扩写该脚本（同一套 `set -eu` + 分节 + `docker run`，每段带断言），`sh docs/setup/smoke-rust.sh` 收尾打印 `=== 自证通过（image=…, runtime=runc） ===`，`exit=0`
- [x] 顺手录下三份原始输出——编译失败、测试全绿、测试失败——存进仓库供 02b 当样例，每份注明录制命令与工具链版本 —— `fixtures/executor/`：`compile-error.cargo-test-no-run.jsonl`（退出码 101）、`tests-all-green.cargo-test.txt`（0）、`tests-failed.cargo-test.txt`（101）；录制命令、退出码、`rustc 1.83.0` / `cargo 1.83.0` / `node v26.15.0` 写在 `README.md`，重录用 `sh fixtures/executor/record.sh`

## Comments

### 2026-12-14 交付（实现者记录）

**做了什么**

- `infra/executor-image/Dockerfile`：镜像定义。`FROM rust:1.83-slim-bookworm`；Node 26.15.0 从 `node:26.15.0-bookworm-slim` 拷一个 `node` 可执行文件进来（不走 NodeSource 的 `setup_26.x`，那拿的是「当前最新的 26.x」，正是要避免的跟随）；非 root 用户 `runner`（uid/gid 10001）；`WORKDIR /work` 且属主是它。
- `infra/executor-image/README.md`：钉死的版本与理由、构建时观察到的 digest、升级步骤、镜像里故意没有的东西。
- `docs/setup/smoke-rust.sh`：从「四条 `docker run`」扩成「构建 + 六段断言」的唯一自证入口。
- `fixtures/executor/`：三份真 cargo/libtest 输出 + `record.sh`（重录并当场核对形状）+ `README.md`（录制命令、退出码、工具链版本），以及 `cases/*/main.rs` 三个输入（**Learner** 源码 + 追加在末尾的 `mod __hidden_tests`，ADR 0006 的注入形状）。
- `docs/setup/executor-prerequisites.md`：步骤 8 与自检表里 smoke 那一条改为指向这份镜像与新的 smoke 行为（第 1 轮时是第 9 条；第 2 轮 R-01 之后表里共 8 条，它是第 8 条）。

**怎么验证的**（全部在 WSL 原生盘的 `/home/panda/code-learn` 里跑，先 `scripts/sync-to-wsl.sh`）

```sh
sh docs/setup/smoke-rust.sh ; echo "exit=$?"
```

```
=== 2. 在 WSL 里构建镜像（context: infra/executor-image） ===
镜像: [code-learn/executor:rust1.83.0-node26.15.0] 大小: 1314144299 字节
=== 3. 工具链版本 ===
rustc: rustc 1.83.0 (90b35a623 2024-11-26)
node:  v26.15.0（node can run a script）
=== 4. 非 root 运行，构建目录 /work 对该用户可写 ===
uid/用户/组: 10001 runner runner
/work: drwxr-xr-x 2 runner runner 4096 Dec 13 20:10 /work，可写 ✓
=== 5. 断网状态下编译并运行一个 Rust 程序 ===
程序输出: ok（网络: none）
=== 6. 同一容器内连编两次（构建目录可写、可复用） ===
compile #1: 288 ms
compile #2: 388 ms
=== 自证通过（image=code-learn/executor:rust1.83.0-node26.15.0, runtime=runc） ===
exit=0
```

```sh
sh fixtures/executor/record.sh ; echo "exit=$?"
```

```
rustc 1.83.0 (90b35a623 2024-11-26)
cargo 1.83.0 (5ffbef321 2024-10-29)
v26.15.0
    compile-error -> compile-error.cargo-test-no-run.jsonl（退出码 101）
ok：非零退出，JSON 流里有 E0308
    tests-all-green -> tests-all-green.cargo-test.txt（退出码 0）
ok：test result: ok
    tests-failed -> tests-failed.cargo-test.txt（退出码 101）
ok：test result: FAILED，且带 panic 段
exit=0
```

三份文件连录两遍 `sha256sum` 完全一致（`d5450a6e…`、`5e52401f…`、`d1519541…`），说明样例可复现而不是一次性的偶然。

```sh
pnpm test
```

server 2 passed、web 9 passed。本次没碰 TypeScript，这条只用来证明没连带破坏别处。

**开工前问过、得到确认的三条**（规格没规定，按问答定下，避免下一个窗口重猜）

1. 镜像定义放 `infra/executor-image/`，不放 `apps/*`——执行器 workspace 包是 02b 才建的，提前占位会挡它的路。
2. 三份样例放 `fixtures/executor/`，02b 的解析缝测试直接引用。
3. 「沿用 `smoke-rust.sh`、不另写一套」按**就地扩写**落实。

**偏离规格 / 字面的地方（点名）**

1. **基础镜像按 tag 钉，不按 digest 钉。** `FROM rust:1.83-slim-bookworm` 与 `COPY --from=node:26.15.0-bookworm-slim`，构建时的 digest 记在 README。理由是 digest 钉法换一台机器或换镜像源可能直接拉不到，而版本漂移已被 smoke 的运行时断言（`rustc 1.83.0` / `v26.15.0`）兜住——比 digest 更能拦住真正要拦的那件事。
2. **`smoke-rust.sh` 变成「先构建、再断言」的脚本**，不再是纯 `docker run` 集合。工单第 6 条要求一条命令覆盖全部验收项，「镜像能在 WSL 里构建成功」也在其中，所以构建必须进这条命令。连带改了 `executor-prerequisites.md` 的两处引用（步骤 8、自检表里 smoke 那一条——第 1 轮时是第 9 条，R-01 之后是第 8 条）。
3. **三份样例存的是 stdout，不是 stdout+stderr 合并流。** libtest 的测试行与 panic 段在 stdout，cargo 的进度行在 stderr；规格里响应也把 `stdout` / `stderr` 当两个字段，所以样例只留解析器要读的那一路。这一点写进了 `fixtures/executor/README.md`。
4. **镜像里没有 worker 代码，也没有 `ENTRYPOINT` / `CMD`。** worker 是执行器包里的脚本（02c），`COPY` 进去会让镜像构建依赖 Node 包的产物，还提前替 02c 定了容器怎么起。
5. **没改 `CARGO_HOME`**，沿用 rust 基础镜像的 `/usr/local/cargo`。**它对这个镜像里的 `runner` 是可写的**（基础镜像给的是 `drwxrwxrwx root root`，本张没动它，`smoke` 第 7 段会打出「可写」）。不动它的依据不是「只读」，而是真正被保证的那条前提：**仅标准库 + `--offline`**——没有依赖要解析，cargo 不需要往那里写。02e 的只读根文件系统会让这个可写目录不再可写，届时这条前提由 02e 的自证回答。（R-08：原文写「对 `runner` 只读」，是错的，已按实测改正。）

**发现但没动的（点名，留给审阅，不属于本张）**

1. `docs/setup/executor-prerequisites.md` 里「工单 02 的耗时数字必须在非 WSL2 的 Linux 主机上重测」与 ADR 0009「`local` 档在本机直接测量即为真实数字」冲突；同一份文档的步骤 3/5 与自检 3/4/5/10 仍假定 `runsc` 已注册，也与 ADR 0009 不一致。**已改**：第 2 轮 R-01 把 gVisor 整体降级为 `hosted` 档（见本工单第 2 轮的修改记录）。
2. `.scratch/first-release/spec.md` 的 M1 仍写「镜像 + gVisor + worker 行协议打通」，与 ADR 0009 的 `local` / `hosted` 分档不一致。未改。
3. **给 02c 的一个前向风险**：ADR 0009 禁止把宿主目录挂进 **Execution Sandbox**，而 worker 脚本必须先进到容器里才能跑（stdin 已被行协议占用，没法用 `node -` 把脚本喂进去）。可走的路是镜像重建时 `COPY` 进去，或 `docker cp`。本镜像刻意不 `COPY` worker，正是为了把这个决定留给 02c。
4. smoke 第 6 段打印的 `compile #N` 是单文件 `rustc` 的耗时，**不是** 02f 要的那三个数字（冷 cargo 编译 / 热 cargo 编译 / 峰值内存），别拿它当容量结论。

### 2026-12-14 审查（第 1 轮，审查者记录）

结论：**不通过**——必修 6 项、判据 7 项。`Status:` 由 `ready-for-human` 改回 `changes-requested`。

报告：[`../reviews/02a-toolchain-image.md`](../reviews/02a-toolchain-image.md)。逐条有位置、修法、验收方式，末尾还有「已核对成立（下一轮不要重做）」——先看那一节，能省掉一半复核。流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

必修六条：

1. **R-01** `docs/setup/executor-prerequisites.md` 改完自相矛盾：`runc` 是默认，但 `:21`、步骤 3、自检 3/4/5/10 仍要求 `runsc`；`:233` 的「必须在非 WSL2 主机重测」与 ADR 0009 的 `local` 档冲突。
2. **R-02** `docs/setup/linux-host-checklist.md` 因本张改了 `smoke-rust.sh` 的契约而失效（`:152` 裸镜像、`:188` 旧期望、`:196`/`:208` 用裸镜像跑 `runsc`）。
3. **R-03** `smoke-rust.sh:44/49/51/57` 的失败路径静默退出，违背脚本头注释「指出是哪一条」。
4. **R-04** `smoke-rust.sh:12` 之后照样能在 `/mnt/d` 上构建，AGENTS.md 那条禁令没有可执行的判据。
5. **R-05** 自证里没有 cargo 两段式：cargo 在只读 `CARGO_HOME`、`--offline` 下能否跑只由 `record.sh` 覆盖，而 `record.sh` 不在自证里。
6. **R-06** `record.sh` 只断言「非零」与「含 E0308」，没断言 README 表里写的 `src/main.rs:6:5` 与退出码 `101`。

判据项里四条建议顺手修（J-01/J-02/J-04/J-07），三条建议接受不改（J-03/J-05/J-06）。处置由人定，**不要混进同一批 diff**。

本轮禁跑 Docker，所以镜像大小、基础镜像 digest、`288/388 ms` 都**未被核对**，请当作「声称」而不是「已验证」；R-05 落地后这部分由 smoke 自己兜住。

### 2026-12-14 第 1 轮审查后的修改（实现者记录）

只动必修 R-01–R-06；判据项 J-01–J-07 的处置仍留给人，一条没碰。逐条证据在报告 [`../reviews/02a-toolchain-image.md`](../reviews/02a-toolchain-image.md) 的「第 2 轮修复记录」。`Status:` 由 `claimed` 改为 `in-review`。

**改了什么**

- **R-01** `docs/setup/executor-prerequisites.md`：gVisor 整体降级为 `hosted` 档分支。步骤 3 变成「确认默认运行时是 `runc`（不装任何东西）」，原来的安装内容与步骤 5b 合并成一节（`5b-1` 安装 / `5b-2` 平台 / `5b-3` 注册并钉 `ptrace` / `5b-4` 撤销），保留「步骤 5b」这个被 ADR 0009 与 `AGENTS.md` 引用的名字；`:21` 结论改为「只差 Node/pnpm 与镜像」；自检表删掉旧 3/4/5/10、改成 8 条 `runc` 口径；测量结论改成规格原话「`local` 档在本机测出来的就是真实数字」；填表与撤销两处的 gVisor 内容一并 demote。
- **R-02** `docs/setup/linux-host-checklist.md`：选 (a)——明确标成 **`hosted` 档测量清单**（并写清本机 `local` 档不需要它）。镜像部分从「拉裸 `rust` 镜像」改成「预拉两个基础镜像、执行器镜像由仓库 Dockerfile 构建」；Step 6 改成 `RUNTIME=runsc sh docs/setup/smoke-rust.sh` 并按新 smoke 的段号列出期望；Step 7 的两次测量改用仓库镜像。
- **R-03** `smoke-rust.sh`：四处 `x=$(run …)` 都接 `|| fail "第 3/4 段：…"`，文案点明缺的是镜像、`rustc` 还是 `node`。
- **R-04** `smoke-rust.sh`：`docker build` 之前加 9p 判据（`case "$(pwd -P)" in /mnt/*) fail …`），头注释那句禁令因此可执行。
- **R-05** `smoke-rust.sh`：新增第 7 段，在**一次** `docker run --network=none` 里跑规格那两次 `cargo` 调用并断言两个退出码为 0、JSON 流里有 `"success":true`、文本里有 `running 0 tests`；原第 7 段顺延为第 8 段并标成「仅供参考，不是断言」。
- **R-06** `fixtures/executor/record.sh`：`record()` 置 `LAST_EXIT` 而非 `return`，三处判断改成 `-eq 101` / `-eq 0`；编译失败那份补 primary span 的行列断言。

**怎么验证的**（全部在 WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）

```sh
sh docs/setup/smoke-rust.sh ; echo "exit=$?"
```
```
=== 2. 在 WSL 原生盘上构建镜像（context: infra/executor-image） ===
镜像: [code-learn/executor:rust1.83.0-node26.15.0] 大小: 1314144299 字节
=== 3. 工具链版本 ===
rustc: rustc 1.83.0 (90b35a623 2024-11-26)
node:  v26.15.0（node can run a script）
=== 4. 非 root 运行，构建目录 /work 对该用户可写 ===
uid/用户/组: 10001 runner runner
/work: drwxr-xr-x 2 runner runner 4096 Dec 13 20:10 /work，可写 ✓
=== 5. 断网状态下编译并运行一个 Rust 程序 ===
程序输出: ok（网络: none）
=== 6. 同一容器内连编两次（构建目录可写、可复用） ===
compile #1: 335 ms
compile #2: 316 ms
ok
=== 7. 断网跑规格的那两次 cargo 调用（先 --no-run 编译，再 --offline 跑测试） ===
CARGO_HOME: /usr/local/cargo（可写）
compile exit: 0
run exit: 0
=== 8. 隔离现状（仅供参考，不是断言；上限与加固的证明是工单 02e） ===
no ip tool
CapEff:	0000000000000000
=== 自证通过（image=code-learn/executor:rust1.83.0-node26.15.0, runtime=runc） ===
exit=0
```

```sh
sh fixtures/executor/record.sh ; echo "exit=$?"
```
```
    compile-error -> compile-error.cargo-test-no-run.jsonl（退出码 101）
ok：退出码 101，JSON 流里有 E0308，primary span 是 6:5
    tests-all-green -> tests-all-green.cargo-test.txt（退出码 0）
ok：退出码 0，test result: ok
    tests-failed -> tests-failed.cargo-test.txt（退出码 101）
ok：退出码 101，test result: FAILED，且带 panic 段
exit=0
```

三条红测（证明新断言能红，不是恒真）：

```sh
RUNTIME=no-such-runtime sh docs/setup/smoke-rust.sh   # FAIL: 第 3 段：容器里取不到 rustc --version…  exit=1
sh /mnt/d/.../docs/setup/smoke-rust.sh                # FAIL: 第 2 段：在 9p 挂载（/mnt/d/…）上构建会慢约 26 倍…  exit=1
# 把 cases/compile-error/main.rs 的错行下移一行后：
sh fixtures/executor/record.sh                        # FAIL: 编译失败样例的 primary span 不在第 6 行…  exit=1
```

重录后三份样例 sha256 仍是 `d5450a6e…`、`5e52401f…`、`d1519541…`——与上一轮 Comments 所记一致，样例没漂移。`pnpm test`：apps/server 2 passed、apps/web 9 passed。

**本轮跑通了上一轮禁跑的 Docker，因此那些原属「声称」的数字**：镜像大小 `1314144299 字节` 与上一轮所记一致；构建日志里的两个基础镜像 digest 也与 `infra/executor-image/README.md` 所记一致（`rust@sha256:540c902e…`、`node@sha256:4a580776…`）。

**偏离报告修法的地方（点名）**

1. **R-06 的行号断言没有按字面写。** 报告写的是 `grep -q '"line_start":6'`，但 E0308 的 JSON 里有多个 span：把错行往下挪一行后，非 primary 那处仍是 `line_start:6`，该 grep 依然为真——按字面写出来的断言红不了，过不了它自己的验收。所以改成锚住 `"is_primary":true` 的那个 span 对象（行、列各一条），再加一条 rendered 里的 `src/main.rs:6:5`。
2. **R-03 的验收命令换了一个。** 报告给的 `IMG=nope sh docs/setup/smoke-rust.sh` 打不红：第 2 段会先把 `nope` 这个 tag 构建出来，脚本反而全绿（实测 `exit=0`）。改用 `RUNTIME=no-such-runtime` 覆盖来打红同一条失败路径。
3. **R-02 只核了静态面。** 本机按 ADR 0009 不注册 `runsc`，所以「在 hosted 主机上照着做能跑到退出码 0」在这里做不了；已核的是「清单里每一条命令、每个镜像名、每个段号都与 `smoke-rust.sh` 的实际行为一致」。
4. **段数计数同步（「六件事」→「八件事」）算 R-05 的引用方回归**，不是替 J-07 做处置。

**发现但没动的（本轮新加两行，见报告「第 2 轮新发现」）**

1. **N-01** `smoke-rust.sh` 第 5 段的 `out=$(run sh -c …)` 与 R-03 是同类缺陷（赋值里的非零退出被 `set -e` 吃掉，不打印段号），但不在 R-03 列举的四处内，按纪律没有就地改。
2. **N-02** `infra/executor-image/README.md` 与本工单偏离第 5 条都说 `CARGO_HOME`「对 `runner` 只读」，实测 `/usr/local/cargo` 是 `drwxrwxrwx root root`（`test -w` 为真，`smoke` 第 7 段打印「可写」）。要么改文案，要么在 `Dockerfile` 里真的设成只读——顺带说明 R-05 那句「只读 `CARGO_HOME` 下能否跑」的前提并未被真正验到。

### 2026-12-14 审查（第 2 轮，审查者记录）

结论：**仍不通过**，但只剩两条小改动。R-01～R-06 **全部关闭**，逐条复核见报告「第 2 轮复核」。`Status:` 仍为 `changes-requested`。

新增必修 2 项（都来自本轮复核，不是新范围）：

1. **R-07**（由你的 N-01 升格）`smoke-rust.sh` 第 5 段 `out=$(run …)` 与第 8 段 `run sh -c …` 仍是 R-03 那个静默失败——头注释承诺「指出是哪一条」，这两处失败时不打印段号。它与 R-03 是**同一个承诺**，所以不能只修四处留两处。
2. **R-08**（由你的 N-02 升格）`CARGO_HOME` 只读的说法在交付内自相矛盾：文案说只读，本张自己的 smoke 打印「可写」。把文案改成实测事实即可，**不必**改 Dockerfile；顺带说明「只读 `CARGO_HOME`」这个前提是我上一轮从偏离第 5 条采信来的，**在本报告里已作废**，R-05 的结论不受影响。

新增判据 1 项：**N-03** 工单正文 `:89`（「自检第 9 条」）与 `:96`（「步骤 3/5 与自检 3/4/5/10…未改」）已过时，`linux-host-checklist.md:196`「跑八段断言（第 8 段…不是断言）」句内矛盾。

**本轮环境限制**：审查窗口无法访问 WSL/Docker（`wsl.exe` 返回 `Wsl/E_ACCESSDENIED`），所以你的运行时证据仍按「实现者记录」采信；静态面我全部亲核过（`runsc` 的 13 处归属、自检表 8 条、样例 sha256 未变、四个文件全 LF、`apps/**` 零改动）。

**关于你的两处「偏离报告修法」**：两处都成立，且比原修法更强——`IMG=nope` 打不红、字面 `line_start` 断言红不了，都是我在写验收方式时没核到的，已在报告里更正。

### 2026-12-14 第 2 轮审查后的修改（实现者记录）

按第 2 轮的 R-07、R-08 与人给的 N-03 指令改完，只动这三项。逐条证据在报告 [`../reviews/02a-toolchain-image.md`](../reviews/02a-toolchain-image.md) 的「第 3 轮修复记录」。`Status:` 由 `claimed` 改回 `in-review`。

**改了什么**

- **R-07** `docs/setup/smoke-rust.sh`：第 5 段 `out=$(run …)` 接了 `|| fail "第 5 段：断网编译或运行失败（见上面的输出）"`；第 8 段从直接 `run sh -c …` 改成 `isolation=$(run …) || fail "第 8 段：隔离现状那一段取不到输出（容器起不来？见上面的输出）"` 再 `echo`。
- **R-08** `infra/executor-image/README.md` 与本工单偏离第 5 条：`CARGO_HOME` 改成实测事实——`/usr/local/cargo` 对镜像里的 `runner` 是**可写**的（基础镜像给的是 `drwxrwxrwx root root`，本张没动它）；不动它的依据是「仅标准库 + `--offline`」，02e 的只读根文件系统会让这个可写目录不再可写。**没有改 Dockerfile。**
- **N-03** 三处过时措辞：工单里「自检第 9 条」（两处）改成「第 2 轮 R-01 之后是第 8 条」；「…未改」改成已改并指向 R-01；`linux-host-checklist.md`「八段断言」改成「七段断言，第 8 段只打印隔离现状」。

**怎么验证的（红得起来才算）**

```sh
# 第 5 段：把 rustc main.rs -o prog 换成不存在的命令（仅改 WSL 副本）
sh: 9: rustc-no-such-command: not found
FAIL: 第 5 段：断网编译或运行失败（见上面的输出）      # exit=1
# 第 8 段：让那一次容器以 7 退出（把 `ip addr …` 换成 `exit 7 #`）
FAIL: 第 8 段：隔离现状那一段取不到输出（容器起不来？见上面的输出）   # exit=1
```

两次都只改 WSL 副本，测完 `scripts/sync-to-wsl.sh` 还原、`cmp` 确认与 Windows 副本一致。回归：`sh docs/setup/smoke-rust.sh` exit=0（八段全绿）、`sh fixtures/executor/record.sh` exit=0。

```sh
grep -n '只读' infra/executor-image/README.md   # 只剩 :52 的只读根文件系统、:57 的否定式
grep -n '自检第 9 条\|八段断言' .scratch/first-release/issues/02a-toolchain-image.md docs/setup/linux-host-checklist.md   # 无
```

### 2026-12-14 审查（第 3 轮，审查者记录）

结论：**必修清零**（R-01～R-08 全部关闭）。`Status:` 保持 `in-review`——不是还有缺陷要你改，而是还差两件人该做的事（见下）。

三项复核结果（逐条说明在报告「第 3 轮复核」）：

- **R-07 关闭**：第 5 段 `:89` 与第 8 段 `:164–168` 都接上了，引号/续行闭合，`set -u` 下 `isolation` 也是先赋值后引用。你答了「什么情况下会红」，而且只改 WSL 副本、测完 sync 还原并用 `cmp` 比对——这个做法比直接改仓库干净，记一笔。
- **R-08 关闭**：README 与工单都改成实测事实，依据换得对（真正保证的是「仅标准库 + `--offline`」），并且把「02e 之后这条前提改由 02e 回答」写清了。没有为了迁就文案去改 Dockerfile，这个判断是对的。
- **N-03 关闭**：三处都对齐了；残留的 `自检第 9 条`／`未改` 只在本报告与工单的历史引述里（`:97` 的「未改」指 `.scratch` 的 spec M1，仍属实）。

**还差两件事**（都不是实现者的活）：

1. **J-01～J-07 的处置记录**。按交付判据，每条判据要有一句处置（接受/已修/转出）。我的建议：J-01、J-02、J-06 **修**（各一两行）；J-03、J-04、J-05 **接受**；J-07 **已修**（本轮措辞对齐顺带完成）。人在报告那张表上确认或改写即可。
2. **人工复跑一次自证**。本审查窗口两轮都访问不了 WSL（`wsl.exe` 返回 `Wsl/E_ACCESSDENIED`，`bash -n` 也走同一个启动器），所以你的绿测与红测我始终只能按记录采信。请在一个能跑 WSL 的窗口里跑一遍：

```sh
sh docs/setup/smoke-rust.sh; echo "exit=$?"
sh fixtures/executor/record.sh; echo "exit=$?"
```

两条都 exit=0、且样例 sha256 仍是 `d5450a6e…`/`5e52401f…`/`d1519541…`，就可以翻 `ready-for-human`。

### 2026-12-14 审查（第 4 轮，审查者记录）——交付

结论：**通过**。`Status: ready-for-human`，等你合并。

**你报的「两条命令都是 exit=2」不是交付缺陷。** `exit=2` 是 `sh` 打不开文件时的退出码（`sh: 0: cannot open …: No such file`），两条都 2 基本只能是**当前目录不是仓库根**：脚本里那句 `cd "$(dirname "$0")/../.."` 在文件已经打开之后才执行，救不了调用时的相对路径。我在 WSL 原生盘 `/home/panda/code-learn` 里跑，两条都是 **exit=0**（输出见下）。下次这样跑最稳：

```sh
wsl -d Ubuntu -e sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh
wsl -d Ubuntu -e sh -lc 'cd /home/panda/code-learn && sh docs/setup/smoke-rust.sh; echo "exit=$?"'
```

**J 项处置（人已批，按审查者建议）**：J-03／J-04／J-05 判**接受**、J-07 判**已修**（R-05 的引用方回归顺带完成）、J-01／J-02／J-06 判**修**。三处修复已由一个独立实现者窗口落到 `docs/setup/smoke-rust.sh`：

- **J-01** `DOCKERFILE`/`EXPECT_RUSTC`/`EXPECT_NODE` 去掉 `:-` 覆盖（普通赋值），注释写明「能覆盖就等于跳过钉死版本断言」；`IMG`/`RUNTIME` 仍可覆盖。
- **J-02** `^FROM rust:[0-9]+\.[0-9]+` 收紧成 `^FROM rust:1\.83`，并加两条 tag 交叉断言（`rust<EXPECT_RUSTC>`、`node<EXPECT_NODE 去 v>`）。
- **J-06** 第 6 段标题改成「只证明同一容器内能连编；跨 Run 保留属工单 02f」。

**审查者亲测（WSL 原生盘，runtime=runc；先确认 WSL 副本与 Windows 工作树 sha256 逐字节一致）**

```sh
sh docs/setup/smoke-rust.sh; echo "smoke exit=$?"
# 八段全绿；镜像 1314144299 字节；rustc 1.83.0 / v26.15.0；uid 10001 runner；断网 ok；
# compile #1: 103 ms / #2: 101 ms；CARGO_HOME 可写；compile exit: 0 / run exit: 0；CapEff 全 0
# smoke exit=0

sh fixtures/executor/record.sh; echo "record exit=$?"
# 退出码 101 / 0 / 101；primary span 6:5；panic 段齐全
# record exit=0

# 重录后样例未漂移：d5450a6e…、5e52401f…、d1519541…
# 新断言能红（不是恒真）：
IMG=foo:bar sh docs/setup/smoke-rust.sh                  # FAIL: 第 1 段：…不是钉死的 1.83.0：foo:bar                         exit=1
IMG=…:rust1.84.0-node26.15.0 sh docs/setup/smoke-rust.sh # FAIL: 第 1 段：…不是钉死的 1.83.0：…rust1.84.0…                   exit=1
```

两段 `compile #N` 这次是 103/101 ms（此前记录是 335/288 ms）：同一镜像同一脚本，差别来自本机页面缓存与负载。**它不是容量结论**——`compile #N` 只证明连编两次都成功，三个容量数字是 02f 的交付物。

**交付判据**：必修 8/8 关闭；判据 7/7 有处置；自证由审查者亲测通过；偏离规格处已点名。
