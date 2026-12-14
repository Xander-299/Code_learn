# 02a-toolchain-image 审查报告（第 1–4 轮）

Status: ready-for-human
固定点: `050f3bf`（HEAD；本次交付**未提交**，是工作树）
审查日期: 2026-12-14
审查范围: `infra/executor-image/{Dockerfile,README.md}`、`fixtures/executor/**`、`docs/setup/smoke-rust.sh`、`docs/setup/executor-prerequisites.md`、`docs/setup/linux-host-checklist.md`（第 2 轮并入）、工单本身
未纳入: 同批未提交的拆单脚手架（`02b`–`02f`、`04-wire-real-executor.md`、两份 `.scratch` 里的 `spec.md`、`AGENTS.md`、`docs/agents/ticket-kickoff.md`、`02-sandbox-execution-contract.md` 的删除）

> **第 4 轮结论：可以交付。** 必修 8/8 关闭；判据 7/7 处置完毕（3 接受、1 已修、3 已定修并落地复核）；自证由**审查者亲测**通过（`smoke` exit=0 八段全绿、`record` exit=0、样例 sha256 未变、两条新断言红测能红）。详见文末「第 4 轮复核」。
>
> **第 3 轮结论：必修清零**（8/8 关闭，逐条见「第 3 轮复核」）。
>
> **第 1 轮**（必修 6 / 判据 7）判定不通过，保留为历史。
>
> **第 2 轮结论：不通过。** R-01～R-06 六条**全部关闭**，但复核中新增 **2 项必修**：**R-07**（`smoke-rust.sh` 第 5 段/第 8 段仍是 R-03 那个静默失败）与 **R-08**（`CARGO_HOME` 只读这件事，交付内两处说法互相矛盾）。另有 1 项新判据 N-03（工单正文的过时措辞）。

第 1 轮结论（历史）: **不通过** —— 必修 6 项，判据 7 项

> 复审口径：两个轴分开跑（标准轴 / 规格轴），结论不合并不重排。下面**必修**是「违反写明了的规范」或「规格要求缺失/做错」；**判据**是需要判断的那一类，不阻塞交付，但每一条都要有处置。
> 流程见 [`docs/agents/code-review-loop.md`](../../../docs/agents/code-review-loop.md)。

## 开工前读这些

1. `AGENTS.md`、`GLOSSARY.md`、本工单、以及规格 `.scratch/executor-contract/spec.md` 的「工单映射」里 02a 那行所指的三节：**「形态与边界」**、**Further Notes 的「环境前提」**、**「沙箱加固（不可协商）」**里非 root 与断网两条。引到的 ADR 一并读：0005、0006、0009。
2. 把工单 `Status:` 改回 `claimed` 再动手。
3. 只修下面的**必修**项。判据项不要顺手改——它们的处置由人定，混进同一批 diff 会让这一轮「为什么变」说不清。

## 必修项

| ID | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 | 证据 |
|---|---|---|---|---|---|---|
| R-01 | `docs/setup/executor-prerequisites.md:21`、`:41`、步骤 3（:50–105）、`:100`、自检 3/4/5（:245–247）、自检 10（:252）、填表 :262–263、卸载 :270–271、`:233` | 本张改的正是这份文档，改完却自相矛盾：新正文 `:213` 说默认 `runc`，`:109` 说「本机当前不注册 `runsc`，已从 Docker 移除」，而 `:21` 仍写「你只差 gVisor」、步骤 3 仍在教装 gVisor、自检 3/4/5/10 仍要求 `runsc` 可用。标准：ADR 0009「WSL2 上默认 Runtime 是 `runc`；`runsc` 不再注册进 Docker」；AGENTS.md「容器运行时只用 `runc`」 | 把 gVisor 相关内容整体降级为**「hosted 档」分支**：步骤 3 与 5b 合并成一节（标题里点明只在 hosted 档/换机器时做），`:21` 的结论改为「只差 Node/pnpm 与镜像」，自检表删掉或改写 3/4/5/10 为 `runc` 的对应检查（例：`docker info` 的 Runtimes 里**不该**有 `runsc`）。`:233`「必须在非 WSL2 主机上重测」改为规格测量节的原话：`local` 档在这台 WSL2 机器上测出来的就是真实数字 | `grep -n 'runsc' docs/setup/executor-prerequisites.md` 的命中**只允许**出现在 hosted 档小节与「步骤 5b」内；自检表每条的 runtime 都是 `runc` | 已修 | 见下「第 2 轮修复记录」R-01 |
| R-02 | `docs/setup/linux-host-checklist.md:152–160`、`:185`、`:188`、`:196`、`:208` | 本张把 `smoke-rust.sh` 从「四条 `docker run`」改成「先 build 再断言」，但这份清单还写着旧契约：`:152` 拉裸 `rust:1.83-slim-bookworm`、`:188` 的期望是「`rustc 1.83.0`、`ok`、以及两次编译耗时」、`:196`/`:208` 用裸镜像跑 `runsc`。照它做会失败，且它现在要求 `node:26.15.0-bookworm-slim` 与构建。标准：`infra/executor-image/README.md`「这一条命令覆盖工单 02a 的全部验收项」；`executor-prerequisites.md:205`「仓库里有唯一的镜像定义」 | 两个可选动作，选一个并写进报告：**(a)** 把这份清单明确标成 **hosted 档测量清单**（它的前提本就是 systrap + gVisor），把镜像拉取改成「构建仓库镜像」，期望改成新 smoke 的输出；**(b)** 保留双用途，但把 `:152–160` 的镜像源拉取补上 node 基础镜像、`:185–188` 的期望同步到新输出 | `grep -n 'rust:1.83-slim-bookworm\|smoke-rust' docs/setup/linux-host-checklist.md` 的每一处都与 `smoke-rust.sh` 的实际行为一致；清单里的人照着做能跑到退出码 0 | 已修 | 见下「第 2 轮修复记录」R-02 |
| R-03 | `docs/setup/smoke-rust.sh:44`、`:49`、`:51`、`:57` | 脚本头注释承诺「哪一条不成立就非零退出**并指出是哪一条**」，但这四处都是 `x=$(run …)` 赋值：`run` 失败时 `set -e` 直接静默退出，只留 Docker 自己的报错，看不出是第几段。标准：`smoke-rust.sh:4` 的自述契约 | 四处都补 `\|\| fail "第 3 段：…"` / `"第 4 段：…"`，文案点明是镜像没构建、还是镜像里缺 `rustc`/`node` | 故意用不存在的镜像名跑一次（`IMG=nope sh docs/setup/smoke-rust.sh`），必须看到本脚本的 `FAIL: 第 3 段…` 而不是只有 Docker 的 `Unable to find image` | 已修 | 见下「第 2 轮修复记录」R-03 |
| R-04 | `docs/setup/smoke-rust.sh:12`、`:39–40` | `:12` 主动 `cd` 到仓库根之后，从 `/mnt/d` 调用会照样在 9p 上构建。标准：AGENTS.md「**不要在 `/mnt/d` 上跑 `pnpm install` / `pnpm test` / 构建**：9p 挂载实测慢约 26 倍」，且会让测试间歇性超时 | 在 `docker build` 之前加一条判据：`case "$(pwd -P)" in /mnt/*) fail "在 9p 挂载上构建会慢约 26 倍，先 sync 到 WSL 原生盘：scripts/sync-to-wsl.sh" ;; esac`。头注释里那句「不要在 `/mnt/d` 上构建」随之变成可执行的判据 | 在 `/mnt/d/...` 下调用得到该 `FAIL`；在 WSL 原生盘下正常通过 | 已修 | 见下「第 2 轮修复记录」R-04 |
| R-05 | `docs/setup/smoke-rust.sh:80–98`（第 6 段） | 工单 `:16` 要求「**一条命令**自证以上各条」，而「以上各条」里真正的地面是「断网也能干活」。现在这条命令只证明了**单文件 `rustc`** 能跑；规格定的那两次调用（`cargo test --no-run --message-format=json` / `cargo test --offline -- --test-threads=1`）在 `record.sh` 里跑过，但 `record.sh` 不在自证里。后果：cargo 在只读 `CARGO_HOME` 下能否跑、`--offline` 是否真的不需要网络，没有一条自证命令兜着——这正是 02b–02f 都要踩的路。标准：规格「编译与运行必须分两次调用」；工单 `:3`「断网也能干活」 | **推荐 A**：新增一段（放第 6 段之后，原第 7 段顺延为第 8 段），在同一次 `docker run --network=none` 里建一个 std-only 的 bin crate，跑那两条命令各一次，断言两个退出码都是 0、JSON 流里有 `"success":true`、文本输出里有 `running 0 tests`。**备选 B**：不动 smoke，但把「cargo 路径的证据由 `fixtures/executor/record.sh` 承担」写进工单 Comments 并在报告里说明为什么这样仍满足「一条命令」。选 B 必须写明理由 | A：`sh docs/setup/smoke-rust.sh` 输出里出现 cargo 那一段且退出码 0。B：工单 Comments 里那条说明，且下一轮能照着它复核 | 已修 | 见下「第 2 轮修复记录」R-05 |
| R-06 | `fixtures/executor/record.sh:48–56`、`:62–86` | 断言弱于自己 README 的声称。`fixtures/executor/README.md` 的表写着「`src/main.rs:6:5`」「退出码 **101**」，而脚本只断言「非零」与「含 E0308」，行号列号、退出码具体值都没有判据。后果：样例悄悄漂移（比如换了编译器后行号变了）时，`record.sh` 仍然绿。标准：`fixtures/executor/README.md` 的「三份样例」表 | `record()` 改成设 `LAST_EXIT` 而不是 `return $code`；三处判断改成 `[ "$LAST_EXIT" -eq 101 ]` / `-eq 0`。编译失败那份再加断言：`grep -q '"line_start":6'` 与 `grep -q '"column_start":5'` | 重录后 `record.sh` 退出码 0；把 `cases/compile-error/main.rs` 的错行往下挪一行再跑，必须红在行号断言上（改完记得还原） | 已修 | 见下「第 2 轮修复记录」R-06 |

## 判据项

| ID | 位置 | 问题 | 建议动作 | 状态 | 处置理由 |
|---|---|---|---|---|---|
| J-01 | `smoke-rust.sh:14`、`:16`、`:18–19` | `IMG`/`DOCKERFILE`/`EXPECT_RUSTC`/`EXPECT_NODE` 都写成 `${VAR:-默认}`，调用方（或 CI）导出期望值就能让「钉死版本」的断言恒真 | 建议**修**（很便宜）：删 `EXPECT_RUSTC`/`EXPECT_NODE`/`DOCKERFILE` 的 `:-` 默认，只留 `IMG` 和 `RUNTIME` 可覆盖，并在注释里说明「换 tag 做对照可以，跳过版本断言不行」 | 已定：修 | 人批 2026-12-14：按审查者建议处置，与本轮 J-02 一并落地后复核 |
| J-02 | `smoke-rust.sh:34`、`:36` | 只断言 `FROM rust:[0-9]+\.[0-9]+`，`rust:1.84` 也能过——工单 `:11` 的说法（「断言是 `FROM rust:1.83…`」）比实现强一点。真正兜底在第 3 段的运行时版本断言，但 tag 名 `rust1.83.0-node26.15.0` 与 `EXPECT_*` 之间没有交叉断言 | 建议**修**：正则收紧到 `^FROM rust:1\.83`；再加一条 `case "$IMG" in *"rust$EXPECT_RUSTC"*) ;; *) fail … ;; esac`，顺手拦住「改了 EXPECT 忘了改 tag」 | 已定：修 | 人批 2026-12-14：与 J-01 一并落地后复核 |
| J-03 | `fixtures/executor/README.md:3`、`:30`、`:32`；`infra/executor-image/README.md:52` | 加粗用语与 `README.md:34`「其它文档里的加粗词都指这里」的约定不一致（`**真的**`、`**第 2 次调用**`；`:52` 把「的启动参数」也包进了 `**Execution Sandbox**`） | **建议接受，不改**：仓库已提交的 `spec.md` 自己就大量用加粗做强调，这条约定本就只约束术语、未被严格执行。`infra/README:52` 那处的加粗范围可以顺手收窄 | 接受 | 人批 2026-12-14：既有 `spec.md` 同样用法，该约定只约束术语；`infra/README:52` 的加粗范围留待顺手收窄，不影响本张 |
| J-04 | `smoke-rust.sh:14`、`record.sh:13`、`Dockerfile:13`、`infra/executor-image/README.md:31`、`:38`、`fixtures/executor/README.md:38` | 镜像 tag 在六处重复；`docker run --rm --runtime="$RUNTIME" --network=none "$IMG"` 在 `smoke` 的 `run()` 与 `record.sh:49–51` 各写一遍 | 建议**修**（若 R-05 要加段就更值）：抽一个 `infra/executor-image/image.env` 或一个共享的 `sh` 片段，两处都 source 它 | 接受 | 人批 2026-12-14：**第 3 轮改判为接受**——现在只有一个真调用方，抽共享定义等于提前抽象；等 02b/02c 出现第二个调用点再抽 |
| J-05 | 工单 `:11–17` | 验收清单被回填成实现输出：勾选项里嵌了 `288 ms`/`388 ms`、`1314144299 字节`、sha256 前缀，判据因此变成自述。同类的还有「还额外让 node 真跑了一段脚本」——那是实现选择，不是验收判据 | 建议**接受（本张已发生）**，但下一轮起执行 `code-review-loop.md` 的证据规则：数字进 `## Comments`，验收项只留判据。若 R-03~R-06 改动较大，可顺手把勾选项的措辞回正 | 接受（本张已发生） | 人批 2026-12-14：数字已在 `## Comments`，本张不回改验收项；下一张按 `code-review-loop.md` 的证据规则执行 |
| J-06 | `smoke-rust.sh:80` 段标题「构建目录可写、可复用」 | 第 6 段实际只证明了 `/work` 可写，以及同一容器内连编两次；**跨 Run 的复用**（保留增量产物）在镜像层无法证明，那是 02f 的活 | 建议**接受**，但把段标题与工单措辞改成「同一容器内连编两次」，「跨 Run 保留」留给 02f | 已定：修 | 人批 2026-12-14：只改第 6 段标题一行；工单验收项的「同一容器内」本身就限定了解释，不回改验收项 |
| J-07 | 工单 `:16` 的 Comments 段「构建 + 六段断言」；`executor-prerequisites.md:211`「会做六件事」 | 脚本实为 7 段（第 7 段是参考信息，不是断言），R-05 落地后会变 8 段 | 建议**修**：R-05 落地后同步这两处计数，并把第 7 段明确标成「不是断言，仅供参考」 | 已修 | 人批 2026-12-14：R-05 的引用方回归已顺带完成——`executor-prerequisites.md:245`「八件事，前七件是断言」、`linux-host-checklist.md:196`「七段断言，第 8 段只打印隔离现状」；脚本第 8 段原文即标「仅供参考，不是断言」 |

## 第 2 轮修复记录（实现者回填，2026-12-14）

固定点未变（交付仍是工作树）。六条必修逐条给证据，全部在 WSL 原生盘的 `/home/panda/code-learn` 里跑（先 `scripts/sync-to-wsl.sh`），容器 runtime 一律 `runc`。

**R-01 — 已修。** gVisor 整体降级为 `hosted` 档分支：

- `docs/setup/executor-prerequisites.md` 结构改为：`步骤 3` 变成「确认默认运行时是 `runc`（这一步不装任何东西）」，原 `步骤 3` 的安装内容与 `步骤 5b` 合并成**一节** `## 步骤 5b：gVisor —— 只在 hosted 档 / 换机器时才做`（`5b-1` 安装 / `5b-2` 平台判定 / `5b-3` 注册进 Docker 并钉 `ptrace` / `5b-4` 撤销）。「步骤 5b」这个锚点保留，因为 [ADR 0009:33](../../../docs/adr/0009-runc-locally-gvisor-for-hosting.md) 与 `AGENTS.md:16` 都按这个名字指向它。
- `:21` 的结论改为「**Docker 已经就绪，你只差 Node/pnpm 与镜像本身。**」；状态表里 gVisor 一行改成「**不需要安装**」。
- 自检表：删掉旧 3/4/5/10，改成 8 条 `runc` 口径——3 号 `docker info | sed -n '/^ Runtimes:/,/^ Default Runtime:/p'` 期望「只有 `runc`（与 `io.containerd.runc.v2`），`Default Runtime: runc`；gVisor 的运行时**不该**出现」，4 号 `docker run --rm --network=none hello-world`，5 号 `daemon.json` 只要求 `registry-mirrors`。
- `:233` 的「必须在非 WSL2 主机重测」换成规格「必须产出的测量」的原话：`local` 档（`runc`）在这台 WSL2 机器上测出来的**就是真实数字**；只有对外开放（`hosted` 档）才必须换主机重测。
- 填表小节与「怎么全部撤销」里的 gVisor 两行/两条也一并 demote（撤销命令搬进 `5b-4`）。

证据：

```sh
# 1) runsc 的命中只剩 hosted 小节：逐行统计每个命中归到哪个 ## 标题下
grep -n 'runsc' docs/setup/executor-prerequisites.md | cut -d: -f1 | while read n; do
  awk -v n="$n" 'NR<=n && /^## /{s=$0} END{print "行 " n "  <- " s}' docs/setup/executor-prerequisites.md
done
# 输出：行 101/105/114/115/129/136/161/162/170/179/181/186/196 —— 13 处，
#       全部 <- ## 步骤 5b：gVisor —— 只在 `hosted` 档 / 换机器时才做
#       （步骤 8 里原本那两句 RUNTIME=runsc 已挪进 5b-3；grep 结果里没有第二条归属）

# 2) 自检表全部 runc 口径
sed -n '/^## 自检清单/,/^## 装完后/p' docs/setup/executor-prerequisites.md | grep -nE '^\| [0-9]'
# 输出 8 行；3 号= docker info | sed … → 只有 runc / Default Runtime: runc；4 号= --network=none hello-world；
# 旧 3（runsc --version）、旧 4（Runtimes 含 runsc）、旧 5（--runtime=runsc）、旧 10（ptrace 已钉住）均已删

# 3) 自检 3 号在本机实际输出
docker info | sed -n '/^ Runtimes:/,/^ Default Runtime:/p'
#  Runtimes: io.containerd.runc.v2 runc
#  Default Runtime: runc
```

**R-02 — 已修（选了 (a)：标成 `hosted` 档测量清单）。** 这份清单的前提本来就是 systrap + gVisor，所以把它明确成 `hosted` 档的测量清单，同时把镜像部分对齐新契约：

- 标题与开头改成「普通 Linux 主机配置清单（`hosted` 档：gVisor + 性能测量）」，并写清「本机（WSL2 + `runc`）**不需要**这份清单；`local` 档的数字在本机即真实数字」。
- `Step 4` 从「拉裸 `rust:1.83-slim-bookworm`」改成「配镜像源 + **预拉两个基础镜像**（`rust:1.83-slim-bookworm`、`node:26.15.0-bookworm-slim`）」，并写明执行器镜像不拉、由仓库 Dockerfile 在 `Step 6` 构建。
- `Step 6` 改成 `RUNTIME=runsc sh docs/setup/smoke-rust.sh`，期望换成按新 smoke 段号对照的 7 行表（第 2/3/4/5/6/7 段 + 收尾行）。
- `Step 7` 的两次测量把裸 `rust:1.83-slim-bookworm` 换成 `$IMG`（仓库镜像），并注明那两个 `compile #N` 与峰值内存**不是** 02f 要交的三个数字。

证据：

```sh
grep -n 'rust:1.83-slim-bookworm\|smoke-rust\|node:26.15.0' docs/setup/linux-host-checklist.md
# 154: 执行器镜像不在 Docker Hub 上——它由仓库里的 infra/executor-image/Dockerfile 构建（Step 6 的 smoke-rust.sh 会做这件事）
# 157: docker pull rust:1.83-slim-bookworm          # 基础镜像
# 158: docker pull node:26.15.0-bookworm-slim       # 基础镜像
# 165: for img in rust:1.83-slim-bookworm node:26.15.0-bookworm-slim; do …   # 镜像源兜底
# 184: 如果只是测数字，这一步可以跳过——`smoke-rust.sh` 只用 Docker
# 193: RUNTIME=runsc sh docs/setup/smoke-rust.sh
# 196: smoke-rust.sh 会按 infra/executor-image/Dockerfile 构建 code-learn/executor:rust1.83.0-node26.15.0，然后跑八段断言
```

每一处都与 `smoke-rust.sh` 的实际行为一致（两个基础镜像 = Dockerfile 的两行 `FROM` / `COPY --from`；`RUNTIME=runsc` = 脚本的 `RUNTIME` 覆盖点；段号 = 脚本实际的 8 段）。**边界要说清**：`清单里的人照着做能跑到退出码 0` 这条我只核了静态面——本机按 ADR 0009 不注册 `runsc`，`RUNTIME=runsc` 在这里必然失败，动态验证得在 hosted 主机上做。

**R-03 — 已修。** `smoke-rust.sh` 里四处 `x=$(run …)` 都接了 `|| fail "第 3/4 段：…"`，文案点明缺的是什么（镜像没构建成功 / 没有 rustc / 没拷进 node / node 起不来 / 取不到 uid）。

证据（红）：

```sh
RUNTIME=no-such-runtime sh docs/setup/smoke-rust.sh; echo "exit=$?"
# === 2. 在 WSL 原生盘上构建镜像（context: infra/executor-image） ===
# 镜像: [code-learn/executor:rust1.83.0-node26.15.0] 大小: 1314144299 字节
# === 3. 工具链版本 ===
# docker: Error response from daemon: unknown or invalid runtime name: no-such-runtime
# FAIL: 第 3 段：容器里取不到 rustc --version（镜像没构建成功，或镜像里没有 rustc）
# exit=1
```

> 报告建议的 `IMG=nope sh docs/setup/smoke-rust.sh` **打不红**：第 2 段会先把 `nope` 这个 tag 构建出来，脚本反而全绿（实测 `exit=0`，末行 `=== 自证通过（image=nope, runtime=runc） ===`，跑完已 `docker rmi nope`）。所以用 `RUNTIME=` 覆盖来打红同一条失败路径。

**R-04 — 已修。** `docker build` 之前（紧接 `:12` 的 `cd`）加了 9p 判据：

```sh
case "$(pwd -P)" in
  /mnt/*)
    fail "第 2 段：在 9p 挂载（$(pwd -P)）上构建会慢约 26 倍，先同步到 WSL 原生盘：sh scripts/sync-to-wsl.sh"
    ;;
esac
```

头注释里那句「不要在 `/mnt/d` 上构建」随之变成可执行的判据（并指向 `scripts/sync-to-wsl.sh`）。

证据（红 + 绿）：

```sh
sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/docs/setup/smoke-rust.sh; echo "exit=$?"
# === 1. 版本钉在文件里，不跟随 latest ===
# === 2. 在 WSL 原生盘上构建镜像（context: infra/executor-image） ===
# FAIL: 第 2 段：在 9p 挂载（/mnt/d/VSCODE/AI_Project/Rust_Teaching）上构建会慢约 26 倍，先同步到 WSL 原生盘：sh scripts/sync-to-wsl.sh
# exit=1
```

原生盘同一命令正常通过——见下面「回归」。

**R-05 — 已修（选了报告的推荐 A）。** 新增第 7 段：**一次** `docker run --network=none` 里建一个 std-only 的 bin crate，跑规格的两次调用 `cargo test --no-run --message-format=json` 与 `cargo test --offline -- --test-threads=1 __hidden_tests`，并断言两个退出码都是 0、JSON 流里有 build-finished 的 `"success":true`、第 2 次调用真的跑到 libtest（`running 0 tests`）。断言在容器内与宿主各核一遍。原第 7 段（隔离现状）顺延为第 8 段，标题里标成「**仅供参考，不是断言**」。

证据（绿）：

```sh
sh docs/setup/smoke-rust.sh; echo "exit=$?"
# === 7. 断网跑规格的那两次 cargo 调用（先 --no-run 编译，再 --offline 跑测试） ===
# CARGO_HOME: /usr/local/cargo（可写）
# compile exit: 0
# run exit: 0
# === 8. 隔离现状（仅供参考，不是断言；上限与加固的证明是工单 02e） ===
# === 自证通过（image=code-learn/executor:rust1.83.0-node26.15.0, runtime=runc） ===
# exit=0
```

计数（「六段」→「八段」）同步到两处引用方：`executor-prerequisites.md` 步骤 8（「会做八件事，前七件是断言、第八件只打印现状」）与 `infra/executor-image/README.md` 的自证小节（覆盖项补上「断网跑规格那两次 `cargo` 调用」）。这是 R-05 的引用方回归，J-07 本身的处置仍留给人。

**R-06 — 已修。** `record()` 改成把容器退出码放进 `LAST_EXIT`（不再 `return $code`），三处判断改成 `-eq 101` / `-eq 0`；编译失败那份补上 primary span 的行列断言。

证据（绿，退出码就是 README 里那三个）：

```sh
sh fixtures/executor/record.sh; echo "exit=$?"
#     compile-error -> compile-error.cargo-test-no-run.jsonl（退出码 101）
# ok：退出码 101，JSON 流里有 E0308，primary span 是 6:5
#     tests-all-green -> tests-all-green.cargo-test.txt（退出码 0）
# ok：退出码 0，test result: ok
#     tests-failed -> tests-failed.cargo-test.txt（退出码 101）
# ok：退出码 101，test result: FAILED，且带 panic 段
# exit=0
```

证据（红，把错行往下挪一行后还原）：

```sh
# 在 cases/compile-error/main.rs 的 fn answer() 前插一行 → 错行从 6 变 7
sh fixtures/executor/record.sh; echo "exit=$?"
# exit=1
# FAIL: 编译失败样例的 primary span 不在第 6 行（README 的表里写的是 src/main.rs:6:5）
# 还原并重录后 sha256 仍是 d5450a6e…、5e52401f…、d1519541…（与工单 Comments 所记一致）
```

**偏离报告修法一处（点名）**：按字面 `grep -q '"line_start":6'` 红不了。E0308 的 JSON 里有多个 span，挪行后**非 primary** 那处仍是 `line_start:6`（实测挪到第 7 行后该 grep 依然为真），只有 rendered 里的 `src/main.rs:6:5` 变假。所以改成锚住 `"is_primary":true` 的那个 span 对象（行、列各一条），再加一条 rendered 位置断言；三条都能红。

### 复核清单自过（实现者先跑一遍）

- [x] R-01：`grep -n runsc` 13 处，全部在「步骤 5b」；自检表 8 条全为 `runc` 口径；测量结论已改为「本机即真实数字」
- [x] R-02：`grep` 的 7 处命中逐条对上 `smoke-rust.sh` 的实际行为；动态面（hosted 主机跑到 exit 0）留给下一轮/人，本机不注册 `runsc`
- [x] R-03：`RUNTIME=no-such-runtime` → 本脚本的 `FAIL: 第 3 段…`；报告给的 `IMG=nope` 打不红（已说明原因）
- [x] R-04：`/mnt/d` 下调用被第 2 段拦下；原生盘通过
- [x] R-05：cargo 两段式在自证里，`sh docs/setup/smoke-rust.sh` 退出码 0
- [x] R-06：挪行后红在行号断言上，还原后重录 sha256 一致
- [x] 回归：`sh docs/setup/smoke-rust.sh` exit=0（八段全绿）；`sh fixtures/executor/record.sh` exit=0；`pnpm test` → apps/server 2 passed、apps/web 9 passed
- [x] 引用方：`infra/executor-image/README.md`、`fixtures/executor/README.md`、`docs/setup/executor-prerequisites.md`、`docs/setup/linux-host-checklist.md` 已过一遍，无新的过期说法

## 第 2 轮新发现（实现者加的行，未就地修）

| ID | 位置 | 问题 | 建议动作 | 状态 |
|---|---|---|---|---|
| N-01 | `docs/setup/smoke-rust.sh` 第 5 段 `out=$(run sh -c …)` | 与 R-03 同类的静默失败：赋值里的非零退出被 `set -e` 直接吃掉，不打印「第 5 段」 | 补一条 `\|\| fail "第 5 段：断网编译或运行失败"`；不在 R-03 列举的四处内，故未就地改 | 未修 |
| N-02 | `infra/executor-image/README.md:57`、工单 Comments 偏离第 5 条 | 两处都说 `CARGO_HOME`「对 `runner` 只读」，实测是 `drwxrwxrwx root root`（`test -w` 为真），`smoke` 第 7 段打印 `CARGO_HOME: /usr/local/cargo（可写）` | 要么把两处文案改成实测事实，要么在 `Dockerfile` 里真的把它设成只读并在 `smoke` 里断言；R-05 的前提（「只读 `CARGO_HOME` 下能否跑」）因此并没有被真正验到 | 未修 |

## 已核对成立（下一轮不要重做）

审查者亲自核对过的：

- 三份样例的 sha256 与工单 Comments 所记**完全一致**（`d5450a6e…`、`5e52401f…`、`d1519541…`）——文件没被事后改动。
- `compile-error.cargo-test-no-run.jsonl` 三行都是合法 JSON，依次 `compiler-message` / `compiler-message`（`level: failure-note`）/ `build-finished`；primary span 是 `line_start:6, column_start:5`，与 `cases/compile-error/main.rs` 第 6 行第 5 列吻合。
- `tests-failed.cargo-test.txt` 的 `src/main.rs:29:9` 与 `cases/tests-failed/main.rs` 第 29 行第 9 列吻合；`left: 6 / right: -6` 与那段代码的实际行为自洽（学员的 bug 确实在负数分支）。
- 注入形状 `mod __hidden_tests { use super::*; … }` 追加在末尾，与 ADR 0006 一致；学员行号不变这一点成立。
- `record.sh` 发的两条命令与规格的两次调用一致（第 2 步另加 `__hidden_tests` 过滤器，正是规格「只跑该模块」）。
- 新增与改动文件全部 LF（`CRLF=0`），与 `.gitattributes` 一致。
- `Dockerfile` 的 tag 钉法与 ADR 0005 一致；工单点名的五处偏离里，**tag 而非 digest、smoke 含构建、只存 stdout、镜像不放 worker、不动 `CARGO_HOME`** 五条判为**合规**，不必再争。

静态核不了的（要靠 R-05 与自证命令补，不要当作已验证）：

- 镜像大小 `1314144299 字节`、两个基础镜像的 digest、`288/388 ms`、以及「构建成功」本身——本轮禁跑 Docker。
- 「连录两遍 sha256 一致」这件事本身（哈希一致只能证明文件没变，不能证明可复现）。

## 复核清单（第 1 轮留的，已被第 2、3 轮复核覆盖）

- [ ] R-01：`grep -n runsc docs/setup/executor-prerequisites.md`，命中是否只剩 hosted 档；自检表 runtime 是否统一 `runc`；`:233` 是否改成「本机即真实数字」
- [ ] R-02：同步后的 `linux-host-checklist.md` 照着做能否跑到退出码 0（或已明确标成 hosted 档清单）
- [ ] R-03：`IMG=nope sh docs/setup/smoke-rust.sh` 是否输出本脚本的 `FAIL: 第 N 段…`
- [ ] R-04：在 `/mnt/d` 下调用是否被拦
- [ ] R-05：cargo 段是否在自证里，或在 Comments 里给了 B 方案的理由
- [ ] R-06：改坏行号后 `record.sh` 是否变红（改完还原）
- [ ] 回归：`sh docs/setup/smoke-rust.sh`（WSL 原生盘）退出码 0；`sh fixtures/executor/record.sh` 退出码 0；`pnpm test` 全绿
- [ ] 引用方：凡 R-01/R-02/R-05 改过的文件，过一遍引用它的文档（`infra/executor-image/README.md`、`fixtures/executor/README.md`、`docs/setup/executor-prerequisites.md`、`docs/specs/0001-first-release.md`）确认没有新的过期说法

## 转出建议（不属本张，别在这一轮改）

这四处与 ADR 0009 冲突，是 02 那条链的公共前提，不是 02a 的文件。工单 `:96–97` 已点名其中两处。建议单独开一张文档收口单，一次改完：

| 位置 | 现状 | 冲突 |
|---|---|---|
| `docs/spec.md:30`、`:258`、`:318`、`:332` | 仍写「gVisor worker」「`runsc` 已注册为容器 runtime」「M1：镜像 + gVisor + worker」 | ADR 0009 的 `local` / `hosted` 分档 |
| `docs/specs/0001-first-release.md:104` | 「gVisor 必须注册为该主机的容器 runtime」 | 同上；按该文件自己的规则「以更靠后写入的为准」，ADR 0009 胜 |
| `.scratch/first-release/spec.md` 的 M1 | 仍写「镜像 + gVisor + worker 行协议打通」 | 同上 |
| `docs/adr/0003-gvisor-runtime-and-warm-workers.md` | 标题与结论仍是「沙箱跑在 gVisor 上」 | ADR 0009 已把它降为 hosted 档；0003 需要一句「条件已由 0009 改写」的指针 |

## 第 2 轮复核（审查者，2026-12-14）

**复核范围**：只做逐条闭环 + 回归面，不重做全量审查。

**环境限制（必须先说）**：本窗口无法访问 WSL / Docker（`wsl.exe` 返回 `Wsl/E_ACCESSDENIED`），所以「跑过没有、红测红不红」这类运行时证据仍是**实现者记录**，不是本审查亲测。凡是能静态核的，下面都亲核过；核不了的原样标出。

固定点未变：`050f3bf`，交付仍是工作树。

### 必修项闭环

| ID | 实现者状态 | 复核结论 | 审查者说明 |
|---|---|---|---|
| R-01 | 已修 | **关闭** | 亲核：13 处 `runsc` 命中**全部**落在「步骤 5b」这一节内（逐行映射过）；自检表 8 条均为 `runc` 口径，第 3 条明确写「gVisor 的运行时**不该**出现」；`:262` 已改成「`local` 档在本机测出来的就是真实数字」。ADR 0009 与 `AGENTS.md` 引用的「步骤 5b」锚点保住了。 |
| R-02 | 已修 | **关闭（带残留）** | 亲核：文件头已标成 `hosted` 档清单（:1、:3、:5 写明本机 `WSL2 + runc` 不需要它）；Step 4 改成预拉 `rust:1.83-slim-bookworm` 与 `node:26.15.0-bookworm-slim` 两个基础镜像（:157–158、:165），与 Dockerfile 的两行 `FROM`/`COPY --from` 对得上；Step 6 用 `RUNTIME=runsc` 并按新段号列期望（:193、:200–208）；Step 7 改用仓库镜像。**残留**：「在 hosted 主机上照着做能跑到 exit 0」仍未验证——那是档位限制（本机不注册 `runsc`），不是交付缺陷，建议 02f 之前补一次或记为已知未验证面。 |
| R-03 | 已修 | **关闭**（缺陷本身见 R-07） | 亲核：`:53`/`:59`/`:62`/`:69` 四处都接了 `\|\| fail`，且文案点明缺的是镜像、`rustc` 还是 `node`。它的更正**成立**：`IMG=nope` 确实打不红——第 2 段会先把 `nope` 建出来，脚本反而全绿；换成 `RUNTIME=no-such-runtime` 打红同一条失败路径是对的。 |
| R-04 | 已修 | **关闭** | 亲核：判据在 `docker build` **之前**（:43–47），文案给了 `scripts/sync-to-wsl.sh`；头注释 :7 那句禁令也随之变成可执行的。 |
| R-05 | 已修 | **关闭** | 亲核：新增第 7 段在**一次** `docker run --network=none` 内建 std-only bin crate，跑规格那两次调用，断言两个退出码、`"success":true`、`running 0 tests`，宿主侧再核三条；原第 7 段顺延为第 8 段并标注「仅供参考，不是断言」。**注意**：本节原文里「在只读 `CARGO_HOME` 下能否跑」这个前提**作废**——它是我从工单偏离第 5 条采信来的，而那条说法本身是错的（见 R-08）。R-05 的结论不受影响：它验的是「断网能跑通」，这一点成立。 |
| R-06 | 已修 | **关闭** | 亲核：`record()` 改置 `LAST_EXIT` 后三处判断改成 `-eq 101`/`-eq 0`；span 断言锚住 `"is_primary":true` 那段——我核了键序（`is_primary` 在 `line_end/line_start` 之前、在 `column_start` 之后，`[^}]*` 不被 span 内的 `text` 对象截断），正则成立；rendered 另核一遍。它的「按字面 `grep '"line_start":6'` 红不了」**判断正确**：把错行下移一行后，非 primary 的 fn 签名 span 仍是第 6 行，字面 grep 依然为真。 |

### 第 2 轮新增必修

| ID | 位置 | 问题（引用标准原文） | 修法 | 验收方式 | 状态 |
|---|---|---|---|---|---|
| R-07 | `docs/setup/smoke-rust.sh:79–89`（第 5 段）、`:165`（第 8 段） | 与 R-03 是**同一个承诺的同一个缺陷**：`out=$(run sh -c …)` 的失败被 `set -e` 直接吃掉，不打印段号。标准：脚本头注释 `:5`「哪一条不成立就非零退出**并指出是哪一条**」。第 5 段是验收项（断网编译并运行），第 8 段虽非断言，但失败会在打印成功横幅前静默退出 | 两处各接 `\|\| fail "第 5 段：断网编译或运行失败（见上面的输出）"` 与 `\|\| fail "第 8 段：隔离现状那一段取不到输出"` | 要能说出「什么情况下它会红」：`RUNTIME=no-such-runtime` 会先红在第 3 段，打不到第 5 段，所以另造一条（例：把第 5 段的 `rustc main.rs` 临时改成不存在的名字），确认输出里有「第 5 段」 | 已修 |
| R-08 | `infra/executor-image/README.md:57`、工单 `:92`（偏离第 5 条）、本报告 R-05 原文 | **交付内两处说法互相矛盾**：文案说 `CARGO_HOME`「对 `runner` 只读」，而本张自己的 smoke 第 7 段打印 `/usr/local/cargo（可写）`（实测 `drwxrwxrwx root root`）。两说并存，必有一处是错的；而「只读」还是当初「不动 `CARGO_HOME`」这个决定的理由。连带影响：R-05 的验收前提（只读 `CARGO_HOME` 下跑通）实际没被验到 | 改文案为先实测事实：基础镜像自带 `/usr/local/cargo` 是 world-writable，本张没动它；「仅标准库 + `--offline`」才是真正被保证的那条前提；02e 引入只读根文件系统后这件事自然消失。**不必**为此改 Dockerfile | `grep -n '只读' infra/executor-image/README.md` 与工单偏离第 5 条不再宣称只读；smoke 第 7 段打印的那一行与文案一致 | 已修 |

### 第 2 轮新增判据

| ID | 位置 | 问题 | 建议动作 | 状态 |
|---|---|---|---|---|
| N-03 | 工单 `:89`、`:96`；`linux-host-checklist.md:196` | 工单正文有过时措辞：`:89`「连带改了…自检第 **9** 条」（自检表现在是 8 条）、`:96`「步骤 3/5 与自检 3/4/5/10 仍假定 `runsc` 已注册。未改」（本轮已改）。`checklist:196`「跑八段断言（第 8 段只打印隔离现状，不是断言）」句内自相矛盾 | 建议修（三处一行）：把「发现但没动的」第 1 条改成过去式并指向本轮修改；`:196` 改成「跑七段断言，第 8 段只打印现状」 | 已修 |

### 判据项现状

J-01～J-07 本轮**一条没动**（按纪律），全部仍为「待处置」，处置权在人。其中 **J-07**（段数措辞）事实上已被 R-05 的引用方回归顺带完成——`executor-prerequisites.md:245` 已改成「八件事，前七件是断言」，可直接处置为「已修」。J-01（环境变量可置空钉版本断言）、J-02（tag 正则允许 minor 漂移）建议一并处理，都只有一两行。

### 回归面复核

- **亲核**：三份样例 sha256 仍是 `d5450a6e…`/`5e52401f…`/`d1519541…`，重录没有漂移样例内容；本轮改动/新增的四个文件全部 LF（`CRLF=0`），与 `.gitattributes` 一致。
- **亲核**：本轮没有碰 `apps/**`——`git status` 里没有任何 TypeScript 改动，所以 `pnpm test` 那 2 + 9 通过的记录即使无法复跑，风险也为零。
- **未核（环境限制）**：`smoke-rust.sh` 八段全绿、`record.sh` 三条退出码、三条红测——按实现者记录采信，标注为「声称」。

## 第 3 轮修复记录（实现者回填，2026-12-14）

按人指示改 R-07、R-08，并把 N-03 判据一并处置。只动这三项，判据 J-01–J-07 仍未碰。

**R-07 — 已修。** 两处赋值都接了 `|| fail`：

- 第 5 段：`out=$(run sh -c '…') || fail "第 5 段：断网编译或运行失败（见上面的输出）"`（后面那条「输出不对」的断言保留）。
- 第 8 段：从直接 `run sh -c …` 改成 `isolation=$(run sh -c '…') || fail "第 8 段：隔离现状那一段取不到输出（容器起不来？见上面的输出）"`，随后 `echo "$isolation"`——要接判据就得先把它变成赋值。

**什么情况下它会红**（两条都实测过；只改 WSL 侧副本，测完 `sync-to-wsl.sh` 还原、`cmp` 确认与 Windows 副本一致）：

```sh
# 第 5 段：把 rustc main.rs -o prog 换成不存在的命令
sh: 9: rustc-no-such-command: not found
FAIL: 第 5 段：断网编译或运行失败（见上面的输出）
exit=1

# 第 8 段：让那一次的容器以 7 退出（把 `ip addr …` 换成 `exit 7 #`）
FAIL: 第 8 段：隔离现状那一段取不到输出（容器起不来？见上面的输出）
exit=1
```

（`RUNTIME=no-such-runtime` 仍然先红在第 3 段，打不到这两处，所以是另造的。）回归：`sh docs/setup/smoke-rust.sh` → exit=0，八段全绿。

**R-08 — 已修（只改文案，没动 Dockerfile）。**

- `infra/executor-image/README.md:57`：改成实测事实——`/usr/local/cargo` 对镜像里的 `runner` 是**可写**的（基础镜像给的是 `drwxrwxrwx root root`，本张没动它；`smoke` 第 7 段每次都会把可写性打出来）；不动它的依据不是「只读」，而是**仅标准库 + `--offline`**；02e 的只读根文件系统会让这个可写目录不再可写，届时那条前提由 02e 的自证回答（本张的自证只覆盖「它现在是可写的」）。
- 工单偏离第 5 条同样改，并留一句「原文写『对 `runner` 只读』，是错的，已按实测改正」。
- 本报告 R-05 原文里「只读 `CARGO_HOME`」这个前提按第 2 轮复核已作废；R-05 那段原文是审查者的记录，没改。

验收：

```sh
grep -n '只读' infra/executor-image/README.md
# 52: …只读根文件系统…（02e 的启动参数，与 CARGO_HOME 无关）
# 57: …不动它的依据不是「只读」，而是真正被保证的那条前提：仅标准库 + --offline…
grep -n 'CARGO_HOME' .scratch/first-release/issues/02a-toolchain-image.md | head -1
# 92: …**它对这个镜像里的 runner 是可写的**…（R-08：原文写「只读」，是错的，已按实测改正）
```

smoke 第 7 段打印的 `CARGO_HOME: /usr/local/cargo（可写）` 与文案一致。**这处改动的「红」是文档断言**：`grep` 若再出现「对 `runner` 只读」的宣称就是它回去了；运行时的判据（可写性）本来就打在 smoke 第 7 段里。

**N-03 — 已修（按人指示处置，三处一行）。**

- 工单 `:29` 与 `:89`（同一句「自检第 9 条」的两处）：改成「自检表里 smoke 那一条——第 1 轮时是第 9 条，R-01 之后是第 8 条」。
- 工单 `:96`：改成「**已改**：第 2 轮 R-01 把 gVisor 整体降级为 `hosted` 档」。
- `linux-host-checklist.md:196`：「然后跑七段断言，第 8 段只打印隔离现状」。

核法：

```sh
grep -n '自检第 9 条\|未改。\|八段断言' .scratch/first-release/issues/02a-toolchain-image.md docs/setup/linux-host-checklist.md
# 只剩：工单 :97（.scratch 的 spec M1「未改」——仍属实）与本报告 N-03 那一行的原话引用
```

**回归**：`sh docs/setup/smoke-rust.sh` exit=0；`sh fixtures/executor/record.sh` exit=0；改动文件 `CR=0`。

## 第 3 轮复核（审查者，2026-12-14）

**复核范围**：只复核 R-07、R-08、N-03 三项与回归面。R-01～R-06 已在第 2 轮关闭，不重做。

**环境限制同第 2 轮**：本窗口 `wsl.exe` 仍返回 `Wsl/E_ACCESSDENIED`，`bash -n` 也走同一个启动器，所以**没法在本地对脚本做语法检查，也没法复跑 smoke**。下面标「亲核」的都只是读文件核的；运行时证据仍是实现者记录。

### 三项闭环

| ID | 复核结论 | 审查者说明 |
|---|---|---|
| R-07 | **关闭** | 亲核两处：第 5 段 `:89` 的 `') \|\| fail "第 5 段：断网编译或运行失败（见上面的输出）"` 接在赋值后面，「输出不对」那条断言留在下一行没被顶掉；第 8 段从裸 `run sh -c …` 改成 `isolation=$(…) \|\| fail "第 8 段：…"` + `echo "$isolation"`（`:164–168`），引号与续行都闭合，`set -u` 下 `isolation` 也总是先赋值后引用。**它答了「什么情况下会红」**：第 5 段把 `rustc` 换成不存在的命令、第 8 段让容器 `exit 7`，两次都只改了 WSL 侧副本、测完 sync 还原并用 `cmp` 比对——这个做法比直接改仓库副本干净，记一笔。它同时指出 `RUNTIME=no-such-runtime` 打不到这两处（先红在第 3 段），也对。 |
| R-08 | **关闭** | 亲核：`infra/executor-image/README.md:57` 与工单 `:92` 都已改成实测事实（world-writable、本张没动它），依据换成「仅标准库 + `--offline`」，并把交接写清楚——02e 的只读根文件系统会让它不再可写，届时由 02e 的自证回答。两处措辞与 smoke 第 7 段打印的那行一致。`grep '只读'` 现在只剩 `:52` 的「只读根文件系统」（那是另一件事，正确）。**没有**为了迁就文案去改 Dockerfile，这个判断是对的。 |
| N-03 | **关闭** | 亲核三处：工单 `:89` 改成「第 1 轮时是第 9 条，R-01 之后是第 8 条」；`:96` 补了「**已改**」并指向第 2 轮 R-01；`linux-host-checklist.md:196` 改成「跑七段断言，第 8 段只打印隔离现状」。残留的 `自检第 9 条`／`未改` 字样只出现在本报告与工单的**历史引述**里（`:97` 的「未改」指 `.scratch` 的 spec M1，仍属实），不算漏改。 |

### 必修项：清零

R-01～R-08 全部关闭。交付判据第 1 条（必修为零）**满足**。

### 判据项：现在是唯一的门

J-01～J-07 本轮仍未处置（实现者按纪律没碰，正确——处置权在人）。按交付判据第 2 条，**每条判据都要有一句处置**，否则不能翻 `ready-for-human`。审查者建议如下，人确认（或改写）即可：

| ID | 问题 | 审查者建议处置 |
|---|---|---|
| J-01 | `smoke-rust.sh:15`–20 的 `IMG`/`DOCKERFILE`/`EXPECT_RUSTC`/`EXPECT_NODE` 都带 `${VAR:-默认}`，外部导出期望值即可让钉版本断言恒真 | **修**（一两行）：删 `EXPECT_*`/`DOCKERFILE` 的 `:-` 默认，只留 `IMG` 与 `RUNTIME` 可覆盖 |
| J-02 | `:35` 只断言 `FROM rust:[0-9]+\.[0-9]+`，`1.84` 也能过；tag 名与 `EXPECT_*` 无交叉断言 | **修**（一两行）：正则收紧到 `^FROM rust:1\.83`，再加一条 `case "$IMG" in *"rust$EXPECT_RUSTC"*) …` |
| J-03 | 加粗用语与 `README.md:34` 的术语约定 | **接受**：仓库既有 `spec.md` 同样用加粗强调，该约定只约束术语；顺手可把 `infra/README:52` 的加粗范围收窄 |
| J-04 | 镜像 tag 在六处重复、`docker run …` 两处重复 | **接受**（转 02b/02c 时再抽共享片段）：现在抽，得先有第二个真正的调用方 |
| J-05 | 工单验收清单被回填成实现输出（`288/388 ms`、镜像字节数、sha256 前缀） | **接受（本张已发生）**：数字已在 `## Comments`，下一个窗口按 `code-review-loop.md` 的证据规则做即可；本张不必回改 |
| J-06 | 第 6 段标题「构建目录可写、可复用」实际只证明可写 | **修**（一行）：标题改成「同一容器内连编两次」；跨 **Run** 的复用属 02f |
| J-07 | 「六件事」／「八段断言」等计数措辞 | **已修**（R-05 的引用方回归顺带完成）：`executor-prerequisites.md:245` 已是「八件事，前七件是断言」，`linux-host-checklist.md:196` 本轮也已对齐 |

### 交付判据核对

| # | 判据 | 现状 |
|---|---|---|
| 1 | 必修项全部关闭 | ✅ 8/8 关闭 |
| 2 | 每条判据都有处置 | ✅ 7/7：3 接受（J-03/J-04/J-05）、1 已修（J-07）、3 已定修且**已在第 4 轮落地复核**（J-01/J-02/J-06） |
| 3 | 人能复跑自证 | ✅ 审查者亲测（第 4 轮，WSL 原生盘）：`smoke-rust.sh` exit=0（八段全绿）、`record.sh` exit=0、三份样例 sha256 未变 |
| 4 | 工单点名偏离规格处 | ✅ 五条偏离 + 两处对本报告修法的更正都写在 `## Comments` |
| 5 | `Status: ready-for-human` | ✅ 已翻（第 4 轮） |

## 第 4 轮复核（审查者，2026-12-14）

**范围**：J-01/J-02/J-06 三处落地后的复核 + 交付判据全项核对。R-01～R-08 不重做。

**这一轮终于能跑 Docker 了**：`wsl.exe` 仍被拒，但 `wsl` 工具通道可用。先 `sync-to-wsl.sh`，再在 `/home/panda/code-learn`（WSL 原生盘）里跑，并且先确认 WSL 副本与 Windows 工作树**逐字节一致**（`smoke-rust.sh`/`record.sh`/`Dockerfile` 三个 sha256 相同）——否则绿测证明不了当前工作树。

### J 项落地复核

| ID | 处置 | 复核结果 |
|---|---|---|
| J-01 | 已定修 → 落地 | **关闭**。`DOCKERFILE`/`EXPECT_RUSTC`/`EXPECT_NODE` 改成普通赋值，注释写明「能覆盖就等于跳过钉死版本断言」；`IMG`/`RUNTIME` 仍可覆盖（换 tag/换 runtime 做对照要用）。`grep -n` 的 17 处引用点全部指向新变量，第 3 段、第 7 段原有引用未被改坏 |
| J-02 | 已定修 → 落地 | **关闭**。`^FROM rust:[0-9]+\.[0-9]+` 收紧成 `^FROM rust:1\.83`；新增两条 tag 交叉断言（`rust<EXPECT_RUSTC>`、`node<EXPECT_NODE 去掉 v>`）。**红测亲跑**：`IMG=foo:bar` 与 `IMG=…:rust1.84.0-…` 都在第 1 段 `FAIL`、exit=1，报错点名了偏差值——不是恒真的断言 |
| J-06 | 已定修 → 落地 | **关闭**。第 6 段标题改成「只证明同一容器内能连编；跨 Run 保留属工单 02f」，歧义消除；工单验收项里「同一容器内」本身已限定，不回改 |

J-03/J-04/J-05 判**接受**、J-07 判**已修**（R-05 的引用方回归顺带完成），处置理由已填进「判据项」表的处置列。

### 亲测证据（审查者，WSL 原生盘，runtime=runc）

```sh
sh docs/setup/smoke-rust.sh; echo "smoke exit=$?"
# === 1. 版本钉在文件里 ===            → FROM rust:1.83-slim-bookworm / COPY --from=node:26.15.0-…
# === 2. 构建 ===                      → 镜像: [code-learn/executor:rust1.83.0-node26.15.0] 大小: 1314144299 字节
# === 3. 版本 ===                      → rustc 1.83.0 (90b35a623 2024-11-26) / v26.15.0
# === 4. 非 root ===                   → 10001 runner runner，/work 可写 ✓
# === 5. 断网编译运行 ===              → ok（网络: none）
# === 6. 同一容器连编两次 ===          → compile #1: 103 ms / #2: 101 ms，随后 ok
# === 7. cargo 两段式 ===              → CARGO_HOME: /usr/local/cargo（可写）/ compile exit: 0 / run exit: 0
# === 8. 隔离现状（仅供参考） ===      → no ip tool / CapEff: 0000000000000000
# === 自证通过（image=…, runtime=runc） ===
# smoke exit=0

sh fixtures/executor/record.sh; echo "record exit=$?"
# 退出码 101 / 0 / 101；primary span 6:5；panic 段齐全
# record exit=0

# 重录后样例未漂移：
# d5450a6e…、5e52401f…、d1519541…（与工单 Comments 所记一致）

# 新断言能红：
IMG=foo:bar sh docs/setup/smoke-rust.sh                 # FAIL: 第 1 段：镜像 tag 里的 rust 版本不是钉死的 1.83.0：foo:bar   exit=1
IMG=…:rust1.84.0-node26.15.0 sh docs/setup/smoke-rust.sh # FAIL: 第 1 段：…不是钉死的 1.83.0：…rust1.84.0…                 exit=1
```

两段 `compile #N` 这次是 103/101 ms（此前的记录是 335/288 ms）——同一镜像、同一脚本，差别来自本机页面缓存与负载，**这个数字不是容量结论**（`compile #N` 只证明连编两次都成功；三个容量数字是 02f 的交付物）。

## 结论

**可以交付。** 必修 8/8 关闭、判据 7/7 处置完毕、自证由审查者亲测通过。`Status: ready-for-human`。

## 轮次记录

| 轮 | 日期 | 必修（新增→关闭） | 判据 | 结论 |
|---|---|---|---|---|
| 1 | 2026-12-14 | 6 → 0 | 7 | 不通过（`changes-requested`） |
| 2 | 2026-12-14 | 2 新增（R-07、R-08）→ 0 关闭 | 7 + N-03 | 不通过（`changes-requested`）；R-01～R-06 已关闭 |
| 3 | 2026-12-14 | 0 新增；R-07、R-08 关闭 | N-03 已修；J-01～J-07 待处置 | **必修清零**；待判据处置与人工复跑（`in-review`） |
| 4 | 2026-12-14 | 0 | J 全部处置；J-01/J-02/J-06 落地并亲测 | **通过**（`ready-for-human`） |
