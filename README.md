# Code Learn

一个让**已经会编程**的开发者通过动手写代码来学新编程语言的练习场。首版只教 Rust，中文界面。

学员打开一道练习、改代码、点运行，几秒内拿到真实 `rustc` 的报错、自己程序的标准输出，以及每条隐藏测试的通过与否。

## 当前状态

**实现刚开始。** 跨包工作区、TypeScript 配置、测试框架与 CI 已就位；浏览器里能看到第一道 **Exercise** 的 **Goal** 与 **Starting Code**（三栏骨架）。执行链路、题库与 Feedback 还没有接。

## 核心循环

```
浏览器                    Node 后端                    沙箱 worker
   │  POST /api/run           │                              │
   ├─────────────────────────>│                              │
   │                          │  注入测试、转发代码           │
   │                          ├─────────────────────────────>│
   │                          │                              │  cargo test
   │                          │         Feedback             │
   │                          │<─────────────────────────────┤
   │        Feedback          │                              │
   │<─────────────────────────┤                              │
```

单次运行同步等待，最长 30 秒。代码执行在服务端的隔离容器里（本地 `runc`，对外开放时切 gVisor，见 [ADR 0009](docs/adr/0009-runc-locally-gvisor-for-hosting.md)），用锁定版本的真实 Rust 工具链——不用浏览器 WASM，不自研解释器。

## 文档地图

| 文件 | 内容 |
|---|---|
| [`docs/specs/0001-first-release.md`](docs/specs/0001-first-release.md) | **先读这份**。首版任务陈述：问题、用户故事、实现决策、测试策略、范围外 |
| [`docs/spec.md`](docs/spec.md) | 技术参考：题库格式、Run 协议、执行器行为、资源上限、部署、里程碑 |
| [`docs/file-layout.md`](docs/file-layout.md) | 文件规范：按用途规定文件落点、命名与提交边界 |
| [`GLOSSARY.md`](GLOSSARY.md) | 领域术语。**术语以此为准**，其它文档里的加粗词都指这里 |
| [`docs/adr/`](docs/adr/) | 9 条架构决策记录。每条都回答「为什么这样，不那样」 |
| [`docs/research/`](docs/research/) | 3 份调研：执行底座对比、开源教学平台做法、freeCodeCamp 拆解 |

阅读顺序：任务陈述 → 技术参考 → 需要时查术语表与 ADR。ADR 不是通读材料，是当你想推翻某个决定时才去读的东西。

## 本地开发

需要 Node `>=26`（见 `package.json` 的 `engines`，也是 CI 使用的版本）与 pnpm。

```sh
pnpm install
pnpm dev      # 同时起 web（http://localhost:5173）与 server（http://127.0.0.1:3000）
```

其余命令：`pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm build`。工作区结构是 `apps/web`（前端）与 `apps/server`（API）。

## 技术栈

- 后端：TypeScript / Node
- 前端：React + Vite + CodeMirror 6，三栏同屏
- 执行：隔离容器沙箱（本地 `runc`，托管用 gVisor）+ 锁定版本的 `rustc`/`cargo`，worker 常驻并跨运行保留增量编译状态
- 题库：Markdown 文件即题库，顺序由索引文件定义，CI 有七条门禁防止题库腐烂

## 下一步

里程碑 M1：执行器。把镜像、容器沙箱与 worker 协议打通，手工喂一段代码能拿到完整反馈，并**记录冷编译与热编译的真实耗时**——那个数字决定后面所有的容量结论。

完整里程碑见 [`docs/spec.md`](docs/spec.md) §9。
