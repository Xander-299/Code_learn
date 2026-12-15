# 执行器工具链镜像

一个能编译并运行 Rust 程序的镜像，里面还有 Node 运行时（容器内 worker 用），以非 root 用户启动，断网也能干活。它是后面每一张工单的地面：镜像不对，协议缝测的就是错的东西。

定义只有 [`Dockerfile`](Dockerfile) 一个文件。

## 钉死的版本

| 项 | 值 | 为什么是这个 |
|---|---|---|
| 基础镜像 | `rust:1.83-slim-bookworm` | ADR 0005：**Diagnostic** 的措辞与 lint 默认值只在某一个具体编译器上可信，题库按它验证过 |
| 镜像内 `rustc` | `1.83.0` | 同上；tag 的 patch 号就是版本号 |
| Node 运行时 | `26.15.0`（来自 `node:26.15.0-bookworm-slim`） | 规格「形态与边界」：worker 用 Node 写（ADR 0007）；与仓库 `engines` 的 `>=26` 一致 |
| `rustfmt` / `clippy` | 跟随镜像内 `rustc 1.83.0` 的组件 | G7 在同一个锁定工具链里检查 Reference Solution 的格式化与 lint |
| 用户 | `runner`，uid/gid `10001` | 规格「沙箱加固」：非 root |
| 构建目录 | `/work`，属 `runner` | 跨 **Run** 复用的增量编译状态落在这里 |

构建时观察到的 digest（2026-12-14，本机）：

```
rust:1.83-slim-bookworm        rust@sha256:540c902e99c384163b688bbd8b5b8520e94e7731b27f7bd0eaa56ae1960627ab
node:26.15.0-bookworm-slim     sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f
```

`FROM` 里写的是 tag 而不是 digest：digest 钉法在国内镜像源上换一台机器就可能拉不到，而版本漂移已经由 `smoke-rust.sh` 的版本断言兜住了。想确认 tag 有没有被重推，`docker build --pull` 之后对一下上面两行。

## 构建

在 WSL 的 Ubuntu 里跑，**不要在 `/mnt/d` 上构建**（9p 挂载慢约 26 倍）：

```sh
docker build -t code-learn/executor:rust1.83.0-node26.15.0 infra/executor-image
```

## 自证

```sh
sh docs/setup/smoke-rust.sh
```

这一条命令覆盖工单 02a 的全部验收项（构建、版本、非 root、构建目录可写、断网编译运行、同一容器连编两次、断网跑规格那两次 `cargo` 调用），退出码 0 才算成立。默认 runtime 是 `runc`（[ADR 0009](../../docs/adr/0009-runc-locally-gvisor-for-hosting.md) 的 `local` 档）。

## 升级版本是显式动作

1. 改 `Dockerfile` 里的 `FROM` 与其后的 `COPY --from` 两行；
2. 改 `docs/setup/smoke-rust.sh` 的 `EXPECT_RUSTC` / `EXPECT_NODE`；
3. 同步改 `packages/executor/src/driver.ts` 的 `DEFAULT_IMAGE` 与 `.github/workflows/ci.yml` 的镜像 tag（`gates.test.ts` 会核对这两处）；
4. 用新 tag 构建并跑一遍自证，把新 digest 更新到本文件的表里；
5. 重跑题库全量门禁，修好因此坏掉的**Exercise**（ADR 0005 的代价条款）。

## 这个镜像里故意没有的东西

- **worker 代码**。worker 是执行器包里的一个 Node 脚本。镜像不 `COPY` 它，因为那会让镜像构建依赖 Node 包的产物。只读根文件系统之后 `docker cp` 不再可用（daemon 拒：`container rootfs is marked read-only`，且 `/tmp` 上的 tmpfs 会盖掉先拷进去的文件），所以 02e 改成：容器命令是 `node -e <bootstrap>`，驱动层把 `packages/executor/dist/` 打成第一条 stdin 消息，bootstrap 解到 `/tmp/executor`（tmpfs 可写）再起 `worker.js`。worker 改一次不必重建这个 1.3 GB 的镜像；这条消息是单向写入内存流，宿主的任何目录都没有被挂进 **Execution Sandbox**。
- **Execution Sandbox 的启动参数**（cap 全丢、只读根文件系统、内存/pids 上限、tmpfs、`--init`、OOM 分数）。这些是 `packages/executor/src/driver.ts` 的 `docker create` 参数（工单 02e 已落，验证在 `src/driver.test.ts`）；镜像只负责「目录属于 runner」。
- **npm / yarn / pnpm**。worker 只用标准库，装包器只会扩大攻击面与镜像体积。

## 一个已知的约束

镜像里没改 `CARGO_HOME`：沿用 rust 基础镜像的 `/usr/local/cargo`。在可写根文件系统下它本来对镜像内的 `runner` 是可写的（基础镜像给的是 `drwxrwxrwx root root`；`docs/setup/smoke-rust.sh` 第 7 段仍会把它的可写性打出来）。02e 引入只读根文件系统之后这个目录不再可写；真正被保证的那条前提是：**仅标准库 + `--offline`**——没有依赖要解析，cargo 不需要往那里写。这条前提现在由 `packages/executor/src/driver.test.ts` 的协议缝用例兜住（真容器、只读根、`cargo` 两段调用都成功），本张的 smoke 只覆盖「它在可写根下仍可写」。如果将来引入需要写 `CARGO_HOME` 的依赖解析，这里要重新看，而「仅标准库」的约束意味着不该发生。
