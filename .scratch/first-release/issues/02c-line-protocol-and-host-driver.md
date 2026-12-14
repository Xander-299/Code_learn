# 02c: 行协议与宿主驱动

**What to build:** 第一次真的把代码送进沙箱：宿主侧一次调用（源码字符串进），容器里的 worker 收一行 `run`、干活、回一行 `result`。能编译的代码回 `passed`，语法错误回 `compile_error` 且诊断带行号。协议是 JSON Lines，一问一答按 `runId` 配对，worker 启动先报一行 `ready` 带工具链版本。这一张只做「编译」这一段，运行阶段留给 02d。

**规格：** [executor-contract/spec.md](../../executor-contract/spec.md) —— 「协议」一节。

**Blocked by:** 02b

**Status:** ready-for-agent

- [ ] 宿主侧一次调用把源码喂进容器，拿回一行 `result`：状态、工具链版本、编译耗时、诊断、stdout/stderr
- [ ] worker 启动先发 `ready`；请求与响应按 `runId` 配对，串行一问一答
- [ ] 能编译的代码 → `passed`；语法错误 → `compile_error`，诊断带行列与原文
- [ ] 请求里 `tests` 为 `null` 是合法输入（没有测试的 Run）
- [ ] 容器以无网络、cap 全丢启动；其余上限与加固见 02e
- [ ] 协议缝测试对着真沙箱跑通；它在 GitHub 托管的 CI 里起不来，跳过时写明原因，不要让它静默通过
