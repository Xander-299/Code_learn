# 服务端容器沙箱里跑真实官方工具链

**Learner**的代码在服务端的隔离**Execution Sandbox**里用官方 `rustc` / `cargo` 编译执行。不用浏览器 WASM，不自研玩具解释器，不依赖托管执行 API。

决定性理由：**Feedback** 要给出真实编译器的**Diagnostic**，而 borrow checker 的诊断只有真 `rustc` 能给——它正是学员来学 Rust 的原因。自研解释器做不出这个，浏览器 WASM 无法可靠运行完整 rustc 与 crate 依赖，托管 API 则把语言版本、超时和隐私策略交给第三方。

代价被接受：必须自己承担容器隔离、冷启动、并发与滥用防护，这是本项目最重的工程部分。

## Considered Options

- **浏览器内 WASM**：对 Rust 不成立，且无 crate 依赖能力。
- **托管执行 API**（Piston / Judge0 / OneCompiler）：原型最快，但被第三方锁定语言版本与超时上限。
- **自研玩具解释器**：给不出学员真正要的反馈。

## Consequences

执行能力与 UI 必须分离为两个可独立部署的服务，且执行接口在架构上必须有鉴权与配额——即使首版范围里没有账号系统。
