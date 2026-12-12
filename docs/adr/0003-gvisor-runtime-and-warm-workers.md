# 沙箱跑在 gVisor 上，worker 常驻并显式重置

**Execution Sandbox** 的 runtime 用 gVisor（`runsc`）而不是裸 Docker，最新证据见 [code-execution-substrates.md](../research/code-execution-substrates.md)。裸 Docker 是 Rust Playground 的做法，但那是「尽力而为的公共玩具」，不是接收具名用户输入、带配额的系统。gVisor 把逃逸面从共享内核抬到用户态内核重实现的 syscall 层，而它的**边际启动成本接近于零**（实测 1 144 ms `runsc` vs 1 193 ms `runc`，那 1.1 秒本来就是 Docker 自身的开销），CPU 型负载（rustc 正是）在 gVisor 里是原生速度。

取消 Firecracker 的原因是它要求自建内核镜像、rootfs 与快照池，成本远超「一个学习网站」；取消托管 microVM 的原因是它把执行能力的控制权再次交出去，与 [0002](./0002-real-toolchain-in-server-sandbox.md) 冲突。

worker **常驻**：同一**Learner** 连续的多次**Run**复用同一个 worker，空闲 60 s 回收。这是研究里排名第一的冷启动手段，因为它同时省掉沙箱启动和「跨点击保持 page cache 与增量编译状态」两件事，而「连点三次运行」正是练习界面的真实使用模式。**Run** 之间做显式重置：清掉学员产物，保留预编译的依赖产物。

## Consequences

重置逻辑是**安全敏感路径**。Judge0 ≤ 1.13.0 的两个 CVSS 10.0 逃逸漏洞都出在同一处：harness 往沙箱里写学员文件时跟着符号链接走，结果覆盖了宿主文件。因此重置只能走学员不可控制的路径，且写操作前必须拒绝符号链接。
