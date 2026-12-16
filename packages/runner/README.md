# @code-learn/runner

Web 与 **Execution Sandbox** 之间的独立进程边界（`docs/spec.md` §8）。它提供两半：

- `startRunnerServer` / `main.ts`：只监听一个 **unix socket**，收一行 `run` 或 `cancel`，调用 `@code-learn/executor` 的 `WorkerPool`，回一行执行器 **Feedback**。没有 TCP 监听。
- `RunnerPool`：Web 侧的 `WorkerPoolLike`。每次 Run 开一条短 unix socket 连接，发送源码与题库的 **Hidden Test**；取消走另一条短连接。Web 进程里不需要 Docker、容器或编译器的代码路径。

线上形状与校验在 [`src/protocol.ts`](src/protocol.ts)：`run`/`cancel` 一行进、`result`/`cancelled`/`error` 一行出，`runId` 配对，源码上限 64 KiB、**Hidden Test** 载荷上限 512 KiB、单行 2 MiB；非法的一行只拒绝那一条，不会当成一次 Run。worker 池抛错或 runner 连不上时仍落执行器契约的 `test_error` **Feedback**，不把半条消息传回 Web。

## 命令

```sh
pnpm --filter @code-learn/runner test
pnpm --filter @code-learn/runner typecheck
pnpm --filter @code-learn/runner build
```

独立运行时（Linux/macOS 的开发缺省是 `$TMPDIR/code-learn-runner.sock`，Windows 用命名管道 `\\.\pipe\code-learn-runner-<USERNAME>`；`hosted` 部署由 systemd 显式设 `/run/code-learn/runner.sock` 与 `CODE_LEARN_EXECUTOR_RUNTIME=runsc`）：

```sh
RUNNER_SOCKET=/run/code-learn/runner.sock \
CODE_LEARN_EXECUTOR_RUNTIME=runsc \
node packages/runner/dist/main.js
```

本机开发用 `runc`；只有对外开放的 `hosted` 档注册并钉住 gVisor `runsc`，见 [`infra/hosted/README.md`](../../infra/hosted/README.md) 与 [ADR 0009](../../docs/adr/0009-runc-locally-gvisor-for-hosting.md)。测试用确定性假池覆盖 unix socket 生命周期、并发、取消与坏消息；真沙箱回归仍在 `@code-learn/executor` 与 `@code-learn/server` 的集成缝里。
