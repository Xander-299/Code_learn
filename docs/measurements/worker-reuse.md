# 执行器热路径测量：冷编译、热编译与编译阶段峰值内存

测量日期：2026-12-15。工单：[02f](../../.scratch/first-release/issues/02f-worker-reuse-and-measurements.md)。

这份记录回答规格（[`.scratch/executor-contract/spec.md`](../../.scratch/executor-contract/spec.md)「必须产出的测量」）留下的三个问题：**冷编译**、**同一 worker 内第二次编译**、**编译阶段峰值内存**。数字来自实际复用的 worker 热路径，不是单独的 `rustc` 微基准。

| 测量项 | 中位数 | 取样（9 次） |
|---|---|---|
| 冷编译（新 worker 的第一次 Run） | **218 ms** | 224, 218, 219, 210, 222, 215, 220, 213, 210 ms |
| 同一 worker 内第二次编译（改过源码） | **174 ms** | 179, 176, 174, 171, 178, 174, 170, 172, 175 ms |
| 编译阶段峰值内存 | **69.27 MiB** | 69.50, 69.21, 68.98, 69.56, 69.27, 68.94, 69.40, 69.42, 69.05 MiB |

热编译中位数是冷编译的 **0.80 倍**（快约 20%），不是数量级的差距；原因见下面「为什么热编译没有明显快于冷编译」。

## 测量的是什么

### 代码

被测源码取自 `docs/spec.md` §3.3 那道 `count_words` 练习的形态：单文件 bin crate（ADR 0006），源码在前、**Hidden Test** 追加在末尾。冷编译用 `SOURCE_A`；第二次 Run 把实现改一行（`SOURCE_B`），这是学员「改一次、看一眼」时的真实形态。完整脚本见 [`measure-worker-reuse.mjs`](measure-worker-reuse.mjs)，下面是与仓库里运行的那份一致的源码。

```rust
// SOURCE_A
fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}

fn main() {
    println!("{}", count_words("hello rust world"));
}
```

```rust
// SOURCE_B：只改 count_words 的实现，其余不变
fn count_words(text: &str) -> usize {
    text.split(' ').filter(|word| !word.is_empty()).count()
}

fn main() {
    println!("{}", count_words("hello rust world"));
}
```

```rust
// Hidden Test（请求里 module = "__hidden_tests"）
#[test]
fn counts_three_words() {
    assert_eq!(count_words("hello rust world"), 3);
}

#[test]
fn collapses_runs_of_whitespace() {
    assert_eq!(count_words("  a   b "), 2);
}
```

### 环境

| 项 | 值 |
|---|---|
| runtime 档位 | `local`（`runc`），见 [ADR 0009](../../docs/adr/0009-runc-locally-gvisor-for-hosting.md) |
| 平台 | WSL2，Ubuntu 24.04.5 LTS，内核 `6.18.58.1-microsoft-standard-WSL2` |
| 机器 | 12th Gen Intel(R) Core(TM) i5-12450H，12 vCPU，11 GiB 内存 |
| Docker | 29.9.2，cgroup v2，默认 runtime `runc` |
| 镜像 | `code-learn/executor:rust1.83.0-node26.15.0`（[`infra/executor-image`](../../infra/executor-image/Dockerfile)） |
| 工具链 | `rustc 1.83.0 (90b35a623 2024-11-26)`、`cargo 1.83.0 (5ffbef321 2024-10-29)`、`worker` 的 Node `v26.15.0` |
| 网络 | 无（容器 `--network=none`） |

### 怎么测的

- **冷编译**：每个样本新建一个 `WorkerPool`，用一个从未用过的学员标识起一个全新的 worker（新的 Execution Sandbox、空的 `/work/crate/target`），发 `SOURCE_A` + **Hidden Test** 的第一个 Run，取响应的 `compileMs`。
- **同一 worker 内第二次编译**：同一个 worker 紧接着发第二个 Run，请求换成 `SOURCE_B` + 同一组 **Hidden Test**，取 `compileMs`。两条请求用同一个学员标识；脚本按本池唯一的 Docker label 从 `docker ps` 看容器集合，断言两次 Run 落在同一个容器上（不受同机并行进程影响）。
- **编译阶段峰值内存**：每个样本新建一个 worker，发 `SOURCE_A`、`tests: null` 的 Run（只执行编译阶段，不进入运行阶段），读该 Execution Sandbox 容器 cgroup v2 的 `memory.peak`。这个读数是**整个容器在编译阶段的高水位**（含 worker 的 Node 进程），不是 `rustc` 单独一进程的 RSS；`tests: null` 保证它不含运行阶段。
- **取样与取值**：三个数字各取 9 个样本；每个数字把 9 个值升序排列后取正中间那个（奇数个样本的中位数）。原始样本逐条打印在脚本输出里，上表照抄。
- `compileMs` 只覆盖编译阶段，**不含** worker/Execution Sandbox 的启动时间（冷路径的容器启动另算，约 1 秒）；热路径复用 worker 省掉的正是这一块与构建目录重建。

复跑（在 WSL 原生盘上；先构建 executor 的 `dist/`）：

```sh
cd /home/panda/code-learn
pnpm --filter @code-learn/executor build
node docs/measurements/measure-worker-reuse.mjs
```

## 为什么热编译没有明显快于冷编译

热编译中位数 174 ms、冷编译 218 ms，只快约 20%，不是「第二次几乎不用编」。在同一个镜像、同一 runtime 的 Execution Sandbox 里做了对照（同一 crate 形状、同一组源码；**手工在容器内连续调用 `cargo`，不经过 `resetCrate`**）：

| 场景 | 编译阶段 | cargo 说了什么 |
|---|---|---|
| 冷编译（空 `target/`） | 214 ms | `Compiling exercise v0.1.0`，`Finished ... in 0.18s` |
| 手工对照：源码**没变**、连续再调 `cargo` | 31 ms | `Finished ... in 0.00s`（cargo 没有重新编译） |
| 手工对照：源码**改了一行** | 172 ms | `Compiling exercise v0.1.0`，`Finished ... in 0.14s` |

编译后的 `target/debug/incremental/` 确实存在，说明增量编译是开着的、构建目录也确实被复用了。但这次要回答的是**学员改了代码之后**的第二次编译：

1. 源码一改，cargo 就重新调用 `rustc` 编译 `exercise` 这个 crate；`Compiling` 行出现了，不像手工对照里源码没变时那样直接 `Finished in 0.00s`。
2. 这个练习是**一个只有标准库的单文件 bin crate**：只有一个 crate、一个代码生成单元、没有依赖。增量编译省得最多的是大项目里「只改一个模块、其它模块的元数据与代码生成复用」；这里没有别的模块可复用，省下的主要是这个 crate 自己的部分分析，但它仍然要重新编译这个 crate 并链接。
3. 固定开销不随增量消失：cargo 自身跑一次即使什么都不做也要约 30 ms（手工对照「源码没变」的 31 ms），起 `rustc`、链接、生成测试二进制的成本也都在。
4. 因此「改一行 → 再编」只省下约 44 ms（218 → 174 ms）。**交付的执行器里没有 31 ms 的那条 no-op 路径**：`resetCrate` 每次 Run 都重写 `Cargo.toml` 与 `src/main.rs`，文件 mtime 变了，cargo 的指纹就失效；经 `WorkerPool` 实测，同一 worker 内源码完全不变的第二次 Run 仍在 170–190 ms 量级（审查者探针 177 ms）。上表那 31 ms 只是不经过 `resetCrate` 的手工对照，用来说明 cargo 自身的固定开销，**不能当成热编译数字**。

对产品的含义：在这台 `local` 档机器上，一次改动后的编译本身不到 0.2 秒，热量级已经远低于规格担心的「热编译也要 3 秒」；增量目录没有带来数量级加速，是因为被测 crate 太小，不是构建目录没保住（后面的 `Compiling` / `incremental/` 对照证明了这一点）。进一步的编译优化（Cranelift、sccache、依赖预编译）不在 02 链范围内（见规格 Out of Scope）。

## 不能把这些数字当成 `hosted` 档的数字

这些数字是在 **`local` 档（本机 `runc`）** 上测的，本项目当前定位是个人使用、部署在本机，所以它们就是**本机真实数字**。它们**不能代表 `hosted` 档（gVisor）**：

- 同一台机器上，gVisor 只能用最慢的 `ptrace` 平台（systrap 在 WSL2 上不可用），此前实测同一镜像、同一段代码冷编译从 331 ms 变成 3906 ms、第二次从 323 ms 变成 3828 ms，差 10–13 倍（见 [ADR 0009](../../docs/adr/0009-runc-locally-gvisor-for-hosting.md) 与 [`executor-prerequisites.md`](../setup/executor-prerequisites.md)）。
- 若将来转为对外开放，必须切到 `hosted` 档并**在这台部署主机上重新测量**这三个数字——平台与主机两个因素都会改变量级。

## 相关文件

- 测量脚本：[`measure-worker-reuse.mjs`](measure-worker-reuse.mjs)
- worker 池的实现与测试：[`packages/executor/src/workerPool.ts`](../../packages/executor/src/workerPool.ts)、[`packages/executor/src/workerPool.test.ts`](../../packages/executor/src/workerPool.test.ts)、[`packages/executor/src/driver.test.ts`](../../packages/executor/src/driver.test.ts)
- 镜像与 runtime 档位：[`infra/executor-image/README.md`](../../infra/executor-image/README.md)、[ADR 0009](../../docs/adr/0009-runc-locally-gvisor-for-hosting.md)
