# 普通 Linux 主机配置清单（`hosted` 档：gVisor + 性能测量）

这份清单是给**一台普通 Linux 主机 + `hosted` 档**用的，目的只有一个：**拿到 `hosted` 档那三个真实数字**。它不是部署清单——部署是工单 12 的事，落地后的服务单元、账号边界、反向代理与验收脚本见 [`infra/hosted/README.md`](../../infra/hosted/README.md)。

**本机（WSL2 + `runc`）不需要这份清单。** 项目当前定位是个人使用、部署在本机，所以 `local` 档在这台 WSL2 机器上测出来的就是真实数字（见 [`executor-prerequisites.md`](executor-prerequisites.md) 步骤 8）。要这份清单只有一种情形：**对外开放，切到 `hosted` 档，必须换一台主机重新测量。**

与 WSL2 那份的区别只有一条，但那一条决定生死：**这台机器上 systrap 必须可用**。systrap 是 gVisor 的正常快路径；WSL2 上它因 seccomp 通知装不上而不可用，只能用最慢的 `ptrace`，于是编译慢了 10–13 倍。


## 买机器时的规格

| 项 | 建议 | 为什么 |
|---|---|---|
| 架构 | x86_64 | 与验证过的镜像一致 |
| 系统 | Ubuntu 24.04 LTS | cgroup v2、内核 6.8，满足 gVisor 的 5.6+ |
| vCPU | **4** | 单次编译吃满 1 核，4 核才能观察并发 |
| 内存 | **8 GiB** | 编译阶段单次预算 2 GiB；8 GiB 才有余量测「同时能跑几个」 |
| 磁盘 | **40 GB** | 两个基础镜像（rust 1.1 GB、node 0.4 GB）+ 仓库镜像 1.3 GB + 构建缓存 + 余量 |
| 网络 | 能访问 `storage.googleapis.com` 与 Docker Hub | 装 gVisor、拉基础镜像 |

租一天就够。测完可以立刻释放，不必长期持有。

> 若这台机器在中国大陆，Docker Hub 直连会很慢，先按 Step 4 配镜像加速源再拉镜像。

---

## Step 1：确认系统基线

```sh
uname -r                                  # 必须 >= 5.6
cat /etc/os-release | head -3
cat /sys/fs/cgroup/cgroup.controllers     # 必须含 memory（说明是 cgroup v2）
nproc && free -h && df -h /
```

**任何一项不满足就换机器**，别在不符合基线的系统上继续——gVisor 的失败模式很难读，你会浪费几个小时在错误的方向上（我们已经在 WSL2 上付过这个学费）。

## Step 2：安装 Docker Engine

```sh
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io

sudo usermod -aG docker $USER
newgrp docker      # 或者退出重登，让 docker 组生效

docker run --rm hello-world
```

## Step 3：安装 gVisor，并判定平台（**这是整份清单的关键闸门**）

```sh
sudo apt-get install -y apt-transport-https
curl -fsSL https://gvisor.dev/archive.key \
  | sudo gpg --dearmor -o /usr/share/keyrings/gvisor-archive-keyring.gpg

echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] \
https://storage.googleapis.com/gvisor/releases release main" \
  | sudo tee /etc/apt/sources.list.d/gvisor.list > /dev/null

sudo apt-get update && sudo apt-get install -y runsc
runsc --version
```

**先判定平台，别急着继续：**

```sh
for p in systrap ptrace; do
  for i in 1 2 3; do
    sudo runsc --platform=$p --network=none do true >/dev/null 2>&1
    echo "$p run $i: exit=$?"
  done
done

sudo runsc --network=none do true >/dev/null 2>&1
echo "default: exit=$?"
```

**闸门条件：`systrap` 必须 3/3 全部 `exit=0`。**

- **systrap 全 0** → 继续往下。这台机器可以承担测量。
- **systrap 有失败** → **停下来告诉我**，并把失败那次带 `--debug-log` 的日志尾巴贴出来。不要退而求其次用 ptrace 测——那正是我们已经证明会给出假数字的路径。

然后把 runsc 注册为 Docker 运行时，**并显式钉住 systrap**：

```sh
sudo tee /etc/docker/daemon.json >/dev/null <<'EOF'
{
    "runtimes": {
        "runsc": {
            "path": "/usr/bin/runsc",
            "runtimeArgs": ["--platform=systrap"]
        }
    }
}
EOF

sudo systemctl restart docker
docker run --rm --runtime=runsc --network=none hello-world
```

> **为什么要把 `--platform=systrap` 写死而不是留默认。** 如果哪天 systrap 在这台机器上又坏了，runsc 可能悄悄退回 ptrace，于是你测到的是「慢了 10 倍的假数字」，而表面上一切正常。写死之后它会**大声失败**，而不是安静地给你一个错误的容量结论。

## Step 4：配镜像源并预拉两个基础镜像（中国大陆机器必须先做镜像源）

**先判断这台机器能不能直连 Docker Hub：**

```sh
getent hosts registry-1.docker.io
curl -sS -o /dev/null -w '%{http_code}\n' --max-time 10 https://registry-1.docker.io/v2/
```

- 返回 `200` 或 `401` → 网络通，直接跳到下面的 `docker pull`。
- **超时、或解析出的 IP 看着不像 Docker 的（例如 `199.59.148.x`）** → DNS 被污染或出口被挡，必须配镜像源。

配镜像源时**不要整个覆盖 `daemon.json`**——Step 3 可能已经把 `runtimes` 写进去了，覆盖掉就得重做。用这段合并：

```sh
sudo python3 - <<'PY'
import json
p = '/etc/docker/daemon.json'
try:
    with open(p) as f:
        d = json.load(f)
except (FileNotFoundError, json.JSONDecodeError):
    d = {}
d['registry-mirrors'] = [
    "https://docker.m.daocloud.io",
    "https://docker.1panel.live",
    "https://hub.rat.dev",
]
with open(p, 'w') as f:
    json.dump(d, f, indent=4)
print(open(p).read())
PY

sudo systemctl restart docker
docker info --format '{{json .RegistryConfig.Mirrors}}'
```

最后一条应回显你配的三个地址。

**注意：这里没有「要拉的那个镜像」。** 执行器镜像不在 Docker Hub 上——它由仓库里的 [`infra/executor-image/Dockerfile`](../../infra/executor-image/Dockerfile) 构建（Step 6 的 `smoke-rust.sh` 会做这件事），而构建只需要两个**基础镜像**。先把它们预拉下来，好让构建阶段不跟网络较劲：

```sh
docker pull rust:1.83-slim-bookworm
docker pull node:26.15.0-bookworm-slim
docker images | grep -E '^(rust|node) '
```

**如果配了镜像源仍然拉不动**，绕开 registry 直接指定镜像仓库地址，再打上 Dockerfile 认的那个 tag：

```sh
for img in rust:1.83-slim-bookworm node:26.15.0-bookworm-slim; do
  docker pull "docker.m.daocloud.io/library/$img"
  docker tag "docker.m.daocloud.io/library/$img" "$img"
done
```

> 镜像源只影响「镜像怎么运进来」，**不影响测量结果**——真正决定数字的是 gVisor 平台与机器规格，所以这里怎么绕都不算作弊。
>
> 也要注意：如果你切换了镜像源导致拉到的镜像 digest 与官方不同（极少见，但镜像站偶有滞后），在 Step 8 的记录里注明用了哪个源。

## Step 5：装 Node 与 pnpm（只有要在这台机器上跑执行器才需要）

```sh
curl -fsSL https://deb.nodesource.com/setup_26.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo npm install -g pnpm@12.15.0
node --version && pnpm --version
```

如果只是**测数字**，这一步可以跳过——`smoke-rust.sh` 只用 Docker。

## Step 6：拉仓库，构建执行器镜像并跑冒烟

仓库是公开的，直接 clone：

```sh
git clone https://github.com/Xander-299/Code_learn.git
cd Code_learn
RUNTIME=runsc sh docs/setup/smoke-rust.sh
```

`smoke-rust.sh` 会按 `infra/executor-image/Dockerfile` 构建 `code-learn/executor:rust1.83.0-node26.15.0`，然后跑七段断言，第 8 段只打印隔离现状。**在这台机器上要带 `RUNTIME=runsc`**：脚本默认用 `local` 档的 `runc`，那是本机的档位，不是你要在这里测的档位。

**这一步的期望**（照脚本实际打印的标题对照）：

| 段 | 期望 |
|---|---|
| 2 | `镜像: [code-learn/executor:rust1.83.0-node26.15.0] 大小: … 字节` |
| 3 | `rustc: rustc 1.83.0 (…)`、`node:  v26.15.0（node can run a script）` |
| 4 | `uid/用户/组: 10001 runner runner`、`/work: …，可写 ✓` |
| 5 | `程序输出: ok（网络: none）` |
| 6 | 两次 `compile #N: … ms`，且 `./prog` 输出 `ok` |
| 7 | `compile exit: 0`、`run exit: 0` |
| 收尾 | `=== 自证通过（image=…, runtime=runsc） ===`，退出码 0 |

第 6 段那两个毫秒数**应该接近 WSL2 上 `runc` 的 0.3 秒量级**——如果仍然在 3 秒以上，说明 systrap 没生效，回去看 Step 3。它们只是单文件 `rustc` 的耗时，**不是** Step 7 要交的数字。

## Step 7：正式测量（工单 02 的交付物）

冒烟只是「通了」。真正要交的是三个数字，各跑多次取中位数。测的就是 Step 6 构建出来的那个镜像——不是裸 `rust` 镜像，因为要测的代码最终跑在这个镜像的 `runner` 身份与 `/work` 下：

```sh
IMG=code-learn/executor:rust1.83.0-node26.15.0

for i in 1 2 3 4 5; do
  docker run --rm --runtime=runsc --network=none "$IMG" sh -c '
    mkdir -p /work/w && cd /work/w
    printf "fn main(){println!(1);}\n" > main.rs
    t0=$(date +%s%N); rustc main.rs -o p; t1=$(date +%s%N)
    echo $(( (t1-t0)/1000000 ))
  '
done
```

再单独记录编译阶段的**峰值内存**（工单 02f 会给出更正规的测法；这里先用手边工具）：

```sh
docker run --rm --runtime=runsc --network=none "$IMG" sh -c '
  mkdir -p /work/w && cd /work/w
  printf "fn main(){println!(1);}\n" > main.rs
  /usr/bin/time -v rustc main.rs -o p 2>&1 | grep -E "Maximum resident set size"
' || echo "镜像内没有 /usr/bin/time（slim 底包很可能没有），换工单 02f 的方案"
```

> **这不是 02f 要的那三个数字。** 上面是单文件 `rustc` 的冷编译、以及峰值内存的一个粗测；02f 要的是「冷 cargo 编译 / 同一 worker 内热 cargo 编译 / 编译阶段峰值内存」，用规格那两次 `cargo` 调用测。这样测只是为了先确认「这台机器 + systrap → runsc」的量级对不对。

## Step 8：把这些填进文档然后释放机器

| 项 | 值 |
|---|---|
| 发行版与内核 | |
| vCPU / 内存 / 磁盘 | |
| Docker 版本 | |
| gVisor 版本 | |
| **gVisor 平台（必须是 systrap）** | |
| 镜像（tag 与 digest） | |
| 镜像内 `rustc --version` | |
| 冷编译（5 次中位数） | |
| 同一容器内第二次编译（5 次中位数） | |
| 编译阶段峰值内存 | |

填完之后：**这台机器可以关掉**。除非你打算同时把它当部署环境（那是工单 12 的事，届时还需要反向代理、进程用户隔离等一整套）。

---

## 一句话总结

这份清单里唯一不能妥协的是 **Step 3 的闸门**：`systrap` 3/3 通过。其余都是常规安装。闸门不过就回头找我，不要在 ptrace 上凑合——那会产出一份看起来很像样、实际上会误导所有后续决策的数字。
