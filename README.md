# Code Learn

一个让**已经会编程**的开发者通过动手写代码来学新编程语言的练习场。首版只教 Rust，中文界面。

学员打开一道练习、改代码、点运行，几秒内拿到真实 `rustc` 的报错、自己程序的标准输出，以及每条隐藏测试的通过与否。

## 当前状态

**实现进行中。** 跨包工作区、TypeScript 配置、测试框架与 CI 已就位；题库由 `curriculum/zh/` 下的 `index.yaml` 与 Markdown 文件驱动，左栏按 **Chapter** 列出 **Exercise**，切换题目会载入该题的 **Goal**、**Starting Code** 与 **Hint**。执行器已经能在本机 `runc` 的 **Execution Sandbox** 里编译并运行代码，并按学员标识复用常驻 worker；后端有一个同步的 `POST /api/run` 端点，接的是真执行器——浏览器里点「运行」会把代码送进沙箱真编译，右栏显示真实 `rustc` 的 **Diagnostic**。两种判定模式都已接通：`judge: tests` 把题库的 **Hidden Test** 追加注入并只跑 `__hidden_tests` 模块，逐条结果按函数名配上 **Test Label**；`judge: compile` 不注入任何测试，`cargo build` 成功即 `passed`。右栏对 **Feedback** 的呈现已经完整：诊断源码位置可点击并跳到编辑器对应行高亮，失败测试逐条给出 **Test Label**、期望值与实际值，测试期间学员 `println!` 的可见输出与截断提示可见，平台出错和学员代码失败有不同措辞与视觉语气，超时专门提示死循环或死锁，全部通过有明确的「通过」状态；`judge: tests` 的编译诊断不会带出注入的 **Hidden Test** 源码或行号。浏览器本地为每道 **Exercise** 保存一份草稿与进度缓存，通过后当前 **Chapter** 标记已完成并显示标注「这只是其中一种写法」的 **Sample Solution**，也可一键恢复 **Starting Code**。每次 Run 的耗时与冷/热路径记在服务端日志的 `run` 记录里（`compileMs`、`runMs`、`durationMs`、`elapsedMs`、`worker`）；服务端对排队与执行共用 30 秒时限，超时返回 `timeout` 并回收不再回话的 worker；每 `learnerId` 每分钟 10 次限流，超额返回独立的 `quota`，浏览器显示「排队中」并按 `Retry-After` 有限重试（耗尽后回到「稍后再试」），全局并发默认 2、每个 `learnerId` 最多占 1 个槽位。执行器热路径的三个实测数字（冷编译、同一 worker 内第二次编译、编译阶段峰值内存）见 [执行器热路径测量](docs/measurements/worker-reuse.md)——测的是本机 `runc`（`local` 档），不能代表 `hosted` 档。题库门禁 `pnpm verify:curriculum` 也已接上：G1–G7 逐条检查索引、Reference Solution、判定声明、Test Label、Hint、Starting Code 与 lint/格式化；G2/G6/G7 在锁定镜像里运行，违规语料证明每条门禁都能变红。对外部署按单机两账号拆开：Web（`app`，静态资源 + API）只经 unix socket 找 runner（`runner`，没有网络端口，唯一有 Docker 权限的应用进程）；反向代理读超时大于 30 秒。同源构建、systemd 单元、nginx 配置与公网验收脚本见 [单机 hosted 部署](infra/hosted/README.md)，开发机本地分进程烟测用 `pnpm smoke:deployment-local`。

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
| [`docs/measurements/`](docs/measurements/) | 实测记录：执行器热路径的冷/热编译与编译阶段峰值内存 |
| [`infra/hosted/`](infra/hosted/README.md) | 单机 `hosted` 部署：`app`/`runner` 两账号、unix socket、systemd、nginx 读超时 45 秒、公网验收脚本 |

阅读顺序：任务陈述 → 技术参考 → 需要时查术语表与 ADR。ADR 不是通读材料，是当你想推翻某个决定时才去读的东西。

## 本地开发

需要 Node `>=26`（见 `package.json` 的 `engines`，也是 CI 使用的版本）与 pnpm；真跑一次 **Run** 还需要能跑 `runc` 的 Docker 与执行器镜像（准备步骤见 [`docs/setup/executor-prerequisites.md`](docs/setup/executor-prerequisites.md)）。

```sh
pnpm install
pnpm dev      # 先构建执行器，再同时起 web（http://localhost:5173）与 server（http://127.0.0.1:3000）
```

其余命令：`pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm build`、`pnpm verify:curriculum`。工作区结构是 `apps/web`（前端）、`apps/server`（API）与 `packages/executor`（执行器的解析缝，见该包的 README）；题库在 `curriculum/zh/`。

单独起 server 前先构建执行器：`pnpm --filter @code-learn/executor build`，再 `pnpm --filter @code-learn/server dev`（根 `pnpm dev` 已经代你做了这一步）。

## 技术栈

- 后端：TypeScript / Node
- 前端：React + Vite + CodeMirror 6，三栏同屏
- 执行：隔离容器沙箱（本地 `runc`，托管用 gVisor）+ 锁定版本的 `rustc`/`cargo`，worker 常驻并跨运行保留增量编译状态
- 题库：Markdown 文件即题库，顺序由索引文件定义，CI 有七条门禁防止题库腐烂

## 下一步

里程碑 M1（执行器）已经打通：真执行器接进了 `/api/run`，冷编译、热编译与编译阶段峰值内存的实测数字见 [`docs/measurements/worker-reuse.md`](docs/measurements/worker-reuse.md)。题库骨架（05）、两种判定模式（06）、**Feedback** 的完整呈现（07）以及草稿、进度与通过后的 **Sample Solution**（08）也已经接上：`curriculum/zh/`、两个只读端点、左栏 **Chapter** 导航、`judge: tests` 的 **Hidden Test** 注入、`judge: compile` 的只编译判定，右栏对诊断、测试、学员输出与六种状态的呈现，以及浏览器本地的草稿、进度缓存和 **Sample Solution**。题库门禁（09）也已接上：`pnpm verify:curriculum` 跑 G1–G7，CI 在违规时拒绝提交。

完整里程碑见 [`docs/spec.md`](docs/spec.md) §9。
