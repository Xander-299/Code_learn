# 执行器开工前提

工单 02（沙箱执行契约）开工前必须先备齐这些东西。**没有沙箱就没有协议缝**，而协议缝是这个工单唯一能证明「真的在跑」的东西。

除特别说明的地方，**所有命令都在 WSL 的 Ubuntu 里执行**，不是在 PowerShell 里。

本机的 runtime 档位是 `local`（`runc`）——见 [ADR 0009](../adr/0009-runc-locally-gvisor-for-hosting.md)。gVisor 是**对外开放（`hosted` 档）**时才需要的配置，本文把它整体收在**步骤 5b**，本机开工不需要碰。

## 你现在的状态（核实于 2026-12-13）

| 项 | 状态 |
|---|---|
| WSL2 发行版 | Ubuntu 24.04.5 LTS，systemd 已启用 |
| Docker | **原生 Docker CE 29.9.2**，daemon 在跑，cgroup v2，overlayfs |
| Docker 默认运行时 | `runc`（`local` 档） |
| Docker 镜像源 | `/etc/docker/daemon.json` 里已有三个国内加速源 |
| gVisor | **不需要安装**（ADR 0009：本机用 `runc`；要它只在 `hosted` 档，见步骤 5b） |
| Rust 工具链 | 未安装（它属于镜像内部，不装在宿主机） |
| Node / pnpm（WSL 内） | **未安装**（Windows 侧有 Node 26，但 runner 要在 Linux 侧驱动 Docker） |
| 资源 | 12 vCPU / **7.6 GiB** 内存 |
| `/dev/kvm` | 存在（gVisor 用不到它，但将来若换 Firecracker 会用到） |
| 网络（WSL 内） | `gvisor.dev`、`storage.googleapis.com`、`registry.npmjs.org`、`static.rust-lang.org`、`github.com` 均可达 |

结论：**Docker 已经就绪，你只差 Node/pnpm 与镜像本身。**

---

## 步骤 1：确认 Docker 真的能用

```sh
docker run --rm hello-world
```

应看到 `Hello from Docker!`。

若报权限错误（`permission denied ... docker.sock`），把当前用户加进 docker 组后重开 shell：

```sh
sudo usermod -aG docker $USER
```

## 步骤 2：先备份 `daemon.json`

**这一步别跳过。** 你的三个镜像加速源就写在这个文件里。步骤 5b（`hosted` 档）会往它里面加一个 `runtimes` 键；如果那次写入把文件整体改写了，加速源会一起丢，之后所有镜像拉取都会变慢甚至失败，而你会以为是网络问题。

```sh
sudo cp /etc/docker/daemon.json /etc/docker/daemon.json.bak
sudo cat /etc/docker/daemon.json
```

把当前内容记下来（现在应该是只有 `registry-mirrors` 一个键）。

## 步骤 3：确认默认运行时是 `runc`（这一步不装任何东西）

`local` 档就用 Docker 的默认运行时。确认一下现状：

```sh
docker info | sed -n '/^ Runtimes:/,/^ Default Runtime:/p'
```

期望只有默认那一个（`runc`，可能还有 `io.containerd.runc.v2`），且 `Default Runtime: runc`。

**不要在这一步装 gVisor。** 本机只有最慢的 `ptrace` 平台，编译会慢 10–13 倍（实测表见步骤 8），而自用场景里沙箱跑的是自己的代码，gVisor 唯一独占的能力（防内核级逃逸）没有服务对象——这正是 ADR 0009 把它降为 `hosted` 档的理由。

装 gVisor 的全部动作（安装、平台判定、注册进 Docker、撤销）都在**步骤 5b**，只在**对外开放（`hosted` 档）或换一台普通 Linux 主机做测量**时才做。

## 步骤 4：确认镜像源没被冲掉

```sh
sudo cat /etc/docker/daemon.json
```

**如果 `registry-mirrors` 不见了**，手工把它加回去（本机 `local` 档只需要这一个键）：

```json
{
  "registry-mirrors": [
    "https://docker.m.daocloud.io",
    "https://docker.1panel.live",
    "https://hub.rat.dev"
  ]
}
```

改完 `sudo systemctl restart docker`，再确认 `docker run --rm hello-world` 仍然成功——失败通常就是镜像源丢了。

> 若你按步骤 5b 装过 gVisor，那个文件里还会有 `runtimes` 键；改写时**两个键都要在**，不要用上面这段覆盖掉它。

## 步骤 5：确认断网容器跑得起来

```sh
docker run --rm --network=none hello-world
```

应同样打印 `Hello from Docker!`。这一步证明「默认运行时 + 断网」能起容器——沙箱的启动参数就是在这条路上加 `--network=none` 的。

真正的加固（`--cap-drop=ALL`、只读根文件系统、内存/pids 上限、输出截断）是**启动参数**，不是安装步骤；它们现在在 `packages/executor/src/driver.ts` 的 `docker create` 里（工单 02e 已落），行为验证在 `packages/executor/src/driver.test.ts` 的协议缝用例里。

## 步骤 5b：gVisor —— 只在 `hosted` 档 / 换机器时才做

> **本机当前不注册 `runsc`。** 按 [ADR 0009](../adr/0009-runc-locally-gvisor-for-hosting.md)，本地使用 `runc`；`runsc` 已从 Docker 移除，避免留下一个「存在但慢 10–13 倍、且在本机必失败」的诱人选项。下面的内容保留，是因为将来验证 `hosted` 档、或换一台普通 Linux 主机做测量时会用到。

### 5b-1 安装

官方推荐 apt 仓库，而不是手动下载二进制。**注意：2026-07 起 gVisor 不再发布单个 `runsc` 文件**，改成多文件的 `gvisor.tar.zstd`（内含 `runsc`、containerd shim 和 `gvisor-bin/` sidecar）。网上大部分博客还在教老办法，照抄会拿到 404。

```sh
sudo apt-get update && sudo apt-get install -y apt-transport-https ca-certificates curl gnupg

curl -fsSL https://gvisor.dev/archive.key | sudo gpg --dearmor -o /usr/share/keyrings/gvisor-archive-keyring.gpg

echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] https://storage.googleapis.com/gvisor/releases release main" | sudo tee /etc/apt/sources.list.d/gvisor.list > /dev/null

sudo apt-get update && sudo apt-get install -y runsc
runsc --version
```

### 5b-2 判定平台（WSL2 上只有 `ptrace` 可用）

**如果你要在本机再验证一次 gVisor，必须钉住 `ptrace` 平台。**

症状是这样一句极具误导性的报错：

```
docker: Error response from daemon: OCI runtime start failed: starting container:
starting root container: starting sandbox: creating process: out of memory
```

**它跟内存毫无关系。** 真正的错误只在 runsc 自己的日志里：

```
W task_image.go:150] Failed to create new memory manager: failed to create a syscall thread:
    failed to install seccomp notify rules: device or resource busy
```

`runsc` 在装 seccomp 用户通知规则时被 WSL2 内核拒绝（EBUSY），然后把它翻译成了 `out of memory`。

实测判据（2026-12-13，本机）：

| 平台 | 结果 |
|---|---|
| `--platform=ptrace` | **3/3 成功** |
| `--platform=systrap` | 3/3 失败 |
| 默认（即 systrap） | 3/3 失败 |

**升级 WSL 之后复查过一遍（2026-12-13，WSL 3.0.5.0，内核 6.18.58.1）：systrap 仍然不可用，失败原因一字未变。** 所以这不是版本问题，而是 WSL2 内核不放行 seccomp 用户通知；`wsl --update` 不要再试了。

### 5b-3 注册进 Docker，并钉住平台

```sh
sudo cp /etc/docker/daemon.json /etc/docker/daemon.json.bak2

sudo tee /etc/docker/daemon.json >/dev/null <<'EOF'
{
    "registry-mirrors": [
        "https://docker.m.daocloud.io",
        "https://docker.1panel.live",
        "https://hub.rat.dev"
    ],
    "runtimes": {
        "runsc": {
            "path": "/usr/bin/runsc",
            "runtimeArgs": ["--platform=ptrace"]
        }
    }
}
EOF

sudo systemctl restart docker
docker run --rm --runtime=runsc --network=none hello-world
```

确认 Docker 认得它：

```sh
docker info | sed -n '/^ Runtimes:/,/^ Default Runtime:/p'
```

这一行里应出现 `runsc`。

> **别用 `uname -a` 当判据。** 在 gVisor 下它可能仍显示宿主内核版本，那不是「没生效」。可信的证据只有两条：`docker info` 的 Runtimes 列表里有 `runsc`，以及 `--runtime=runsc` 能跑通。

想让整条自证也在 gVisor 上跑一遍（只证明「跑得通」，那两个 `compile #N` 的毫秒数**不是**容量数字）：

```sh
RUNTIME=runsc sh docs/setup/smoke-rust.sh
```

**代价必须记住**：`ptrace` 是 gVisor 官方文档里点名**最慢**的平台（systrap 是推荐的默认）。所以本机测出的耗时是**悲观值**——它低估了真实部署环境的性能。任何测量记录里都必须注明平台，否则将来有人拿这个数字做容量决策，会以为系统比实际更慢。

> `hosted` 档的部署主机如果不是 WSL2，systrap 很可能可用，届时**必须重测**那三个数字——用 [`linux-host-checklist.md`](linux-host-checklist.md)。

### 5b-4 撤销

```sh
sudo apt-get remove -y runsc
sudo rm -f /etc/apt/sources.list.d/gvisor.list /usr/share/keyrings/gvisor-archive-keyring.gpg
sudo cp /etc/docker/daemon.json.bak2 /etc/docker/daemon.json
sudo systemctl restart docker
```

## 步骤 6：内存（这是容量结论的前提，不是优化）

WSL 现在只有 7.6 GiB。按规格，**编译阶段单次预算 2 GiB**，所以这个上限直接限制你能同时跑几次编译——它会污染工单 02 要产出的容量结论。

改 Windows 侧的 `%USERPROFILE%\.wslconfig`（这是本指南里唯一不在 WSL 内做的事）：

```ini
[wsl2]
memory=12GB
swap=4GB
```

然后在 PowerShell 里执行 `wsl --shutdown`，再重新进入 Ubuntu。回来确认：

```sh
free -h
```

**不要超过你机器的物理内存可用量**，否则 Windows 自己会开始换页，测出来的耗时全是假的。

## 步骤 7：在 WSL 里装 Node 与 pnpm

runner 要在 Linux 侧驱动 Docker。让它从 Windows 反过来调 `wsl.exe -e docker ...` 也能work，但每次调用都要跨一层边界、stdio 还容易被引号弄坏（今天调试时已经撞到两次）。

```sh
sudo apt-get install -y curl ca-certificates
curl -fsSL https://deb.nodesource.com/setup_26.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo npm install -g pnpm@12.15.0
node --version   # 应 >= 26
pnpm --version   # 应为 12.15.0
```

## 步骤 8：预验证整条链

**不要用 `rustup` 在镜像里装工具链。** 实测过：从本机直连 `static.rust-lang.org` 跑 `rustup-init`，进程跑了 15 分钟只消耗 7 秒 CPU，`ss` 里连一条 established 连接都没有——它就是在等一个极慢且易断的下载。别在构建里做这件事。

改用官方预构建镜像，走你已配好的加速源。仓库里有唯一的镜像定义（[`infra/executor-image/Dockerfile`](../../infra/executor-image/Dockerfile)），它把 Rust 1.83.0 与 Node 26.15.0 钉死，并以非 root 的 `runner` 运行：

```sh
sh docs/setup/smoke-rust.sh              # 构建镜像并自证，退出码 0 才算成立
```

`smoke-rust.sh` 会做八件事，前七件是断言、第八件只打印现状：确认 Dockerfile 里的版本是钉死的（不是 `latest`）、在 WSL 原生盘上构建镜像（在 `/mnt/d` 上会被拦下）、断言镜像内 `rustc 1.83.0` 与 `node v26.15.0` 并真的跑起一段脚本、确认以 uid 10001 运行且 `/work` 可写、断网编译并运行一个程序、同一容器内连编两次、断网跑规格的那两次 `cargo` 调用（`cargo test --no-run --message-format=json` 与 `cargo test --offline -- --test-threads=1`）；第 8 段打印隔离现状，仅供参考，不是断言。

默认 runtime 是 `runc`（[ADR 0009](../adr/0009-runc-locally-gvisor-for-hosting.md) 的 `local` 档）。`RUNTIME` 可以覆盖，但只有按步骤 5b 临时注册了 gVisor 之后才有意义——覆盖成别的值不会改变镜像，只会改变跑它的 runtime。

镜像的钉版本说明与升级步骤见 [`infra/executor-image/README.md`](../../infra/executor-image/README.md)；镜像产出的三份真 cargo/libtest 输出（供解析缝当样例）在 [`fixtures/executor/`](../../fixtures/executor/README.md)。

**本机实测结果（2026-12-13，`ptrace` 平台 / `runc` 对照）：**

| 场景 | 冷编译 | 第二次编译 |
|---|---|---|
| gVisor（`ptrace`） | 3906 ms | 3828 ms |
| `runc`（无 gVisor） | 331 ms | 323 ms |

**ptrace 让编译慢了约 10–13 倍。** 这不是 rustc 慢，而是 ptrace 平台拦截每个 syscall 的代价——WSL2 上 systrap 又不可用（见步骤 5b-2）。

由此得出两条硬结论：

1. **`local` 档（`runc`）在这台 WSL2 机器上测出来的就是真实数字。** 项目当前定位是个人使用、部署在本机，所以工单 02 的那三个数字直接建立在这台机器上，不需要另找主机——这是规格「必须产出的测量」的原话。
2. **若将来对外开放（`hosted` 档），必须换一台普通 Linux 主机重新测量。** 本机只有最慢的 `ptrace`，而且届时部署主机很可能不是这台，两个因素都会改变量级。那份清单在 [`linux-host-checklist.md`](linux-host-checklist.md)。

---

## 自检清单

按顺序跑，每条都通过再开工：

| # | 命令 | 期望 |
|---|---|---|
| 1 | `docker version --format '{{.Server.Version}}'` | 打印 29.x |
| 2 | `docker info --format '{{.CgroupVersion}}'` | `2` |
| 3 | `docker info \| sed -n '/^ Runtimes:/,/^ Default Runtime:/p'` | 只有 `runc`（与 `io.containerd.runc.v2`），且 `Default Runtime: runc`；gVisor 的运行时**不该**出现（要它属于 `hosted` 档，见步骤 5b） |
| 4 | `docker run --rm --network=none hello-world` | `Hello from Docker!` |
| 5 | `sudo cat /etc/docker/daemon.json` | 含 `registry-mirrors`（`runtimes` 只有 `hosted` 档才需要，见步骤 5b） |
| 6 | `free -h` | 总内存 ≥ 12 GiB（若已按步骤 6 调整） |
| 7 | `node --version && pnpm --version` | ≥26 与 12.15.0 |
| 8 | `sh docs/setup/smoke-rust.sh` | 构建成功；`rustc 1.83.0`、`node v26.15.0`、程序输出 `ok`、cargo 两次调用都退出 0；退出码 0 |

> 自检 3 里一旦出现 gVisor 的运行时，说明这台机器被改成 `hosted` 档了：编译会慢 10–13 倍，而 `smoke-rust.sh` 的默认 `RUNTIME=runc` 也随之失效。

## 装完后把这些填进 `docs/`

工单 02 的测量结论要能被人复现，前提是环境被记下来：

| 项 | 值 |
|---|---|
| WSL 内核版本（`uname -r`） | |
| Docker 版本 | |
| 容器 runtime 档位（本机 `local` = `runc`；换到 `hosted` 档时另填 gVisor 版本与平台） | |
| 镜像内 `rustc --version` | |
| WSL 内存 / vCPU | |

## 怎么全部撤销

```sh
sudo cp /etc/docker/daemon.json.bak /etc/docker/daemon.json
sudo systemctl restart docker
```

镜像与 Node 是独立安装的，删不删都不影响 Docker 本身。若按步骤 5b 装过 gVisor，卸载命令在 5b-4。

## 一个必须提前知道的取舍

**仓库在 `D:\`，从 WSL 访问它走的是 `/mnt/d`（9p 文件系统），比 Linux 原生文件系统慢很多**，`node_modules` 尤其明显，文件监听也可能不稳。

两条路，选一条：

- **先凑合**：直接在 `/mnt/d/...` 下跑 pnpm。步骤简单，但要忍受慢。
- **搬到 Linux 侧**：把仓库 clone 到 WSL 的 `~/` 下，在那里跑测试与 runner，Windows 侧继续用编辑器改文件、各自提交。步骤多一步，换来的是不跟文件系统较劲。

工单 02 会大量跑编译，建议**第二条**——如果 `EBUSY`、文件监听丢失之类的问题开始出现，那不是你的代码有问题。`smoke-rust.sh` 会在构建前拦下 `/mnt` 上的调用（`docs/setup/smoke-rust.sh` 与 `scripts/sync-to-wsl.sh` 是配套的）。
