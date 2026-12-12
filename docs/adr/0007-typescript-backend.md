# 后端用 TypeScript/Node，不与沙箱里的 Rust 同语言

Web/API 服务用 TypeScript + Node 写。**执行器也可以是 Node**——它只做三件事：spawn 一个容器、把 stdin/stdout 接过去、到点杀掉，语言对它没有约束。Rust 在这个系统里只以**编译器**的身份存在于 Toolchain Image 内部。

理由是那条「一个项目不该同时当第二个学习任务」：Rust 后端意味着要写 async Rust，而 async 的所有权问题会让「起进程、掐超时、按字节截断输出、回收空闲 worker」这类编排逻辑变得昂贵——这些正是本项目最重的一类代码。沙箱隔离、冷启动、测试注入已经够难，不该再叠一层。

## Considered Options

- **Rust + axum**：长期最优，两个服务共享类型定义；但它把项目变成第二个 Rust 练习场，而被放弃的恰恰是这一条。
- **Python**：并发编排不如前两者，无其他优势。

## Consequences

`Feedback` 的结构现在跨语言存在：TS 的类型定义与沙箱侧产出不共享。因此它的**单一事实来源**必须显式指定（由 Node 侧拥有，沙箱侧只负责按契约吐 JSON），否则两端会悄悄漂移——而这正是 freeCodeCamp 的 34 值 `challengeType` 矩阵那种病的轻症版本。
