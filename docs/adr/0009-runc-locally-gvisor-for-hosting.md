# 本地用 runc，gVisor 降为「对外开放」时的配置档

执行器的 runtime 是**配置项**，分两档：

- **`local`** —— `runc`（Docker 默认运行时）。用于个人使用：部署目标就是本机。
- **`hosted`** —— gVisor。用于对外开放：部署到一台普通的 Linux 主机。

这不是对 [0003](./0003-gvisor-runtime-and-warm-workers.md) 的推翻，而是把它成立的条件写出来。0003 选 gVisor 的理由是「接收具名用户的**敌对**输入」；个人使用时沙箱里跑的是自己的代码，**威胁模型里没有可防的人**。此时 gVisor 唯一独占的能力（防内核级逃逸）没有服务对象，而它的代价是实打实的。

## 本机实测的代价

同一镜像、同一段代码：

| runtime | 冷编译 | 第二次编译 |
|---|---|---|
| `runc` | **331 ms** | 323 ms |
| gVisor `ptrace` | **3906 ms** | 3828 ms |

**慢 10–13 倍。** 而且本机只能用最慢的 ptrace 平台：systrap 在 WSL2 上装不上 seccomp 用户通知规则（`device or resource busy`），升级内核到 6.18 仍未修复。

换句话说，在这台机器上用 gVisor，等于**用产品的核心价值（秒级反馈）去换一个不存在攻击者的防护**。

## Considered Options

- **继续用 gVisor `ptrace`**：被否决。10–13 倍延迟会让「改一次、看一眼」这个核心循环失去意义。
- **Firecracker**：本机 `/dev/kvm` 存在，技术上可行，隔离最强且接近原生性能；但它要求自建内核镜像、rootfs 与快照池，是「做一个小型云平台」的工作量。留作将来对外开放且流量变大时的选项。

## Consequences

1. **本地隔离强度降为容器级。** 因此 `local` 档必须保留加固，一个都不能少：无网络、`cap-drop=ALL`、只读根文件系统、pids 与内存上限、OOM 偏向杀沙箱、输出按字节截断。
2. **绝不把宿主机目录挂进沙箱。** 自用场景下最现实的风险不是逃逸，而是自己写出的 bug 删掉真实文件。
3. **`local` 档的数字不能当作对外部署的容量依据。** 对外开放时必须换到 `hosted` 档并重新测量——量级会差一个数倍。
4. WSL2 上默认 Runtime 是 `runc`；`runsc` 不再注册进 Docker，避免留一个「存在但慢 12 倍」的诱人选项。需要验证 gVisor 时按 `docs/setup/executor-prerequisites.md` 步骤 5b 临时注册并钉住 ptrace。
