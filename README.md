# Code Learn

一个让**已经会编程**的开发者通过动手写代码来学新语言的练习场。首版只教 Rust，中文界面。

**Learner** 打开一道 **Exercise**，改代码、点运行，几秒内拿到真实 `rustc` 的 **Diagnostic**、自己程序的标准输出，以及每条 **Hidden Test** 的通过与否和 **Test Label**。通过后还能看到标注为「这只是其中一种写法」的 **Sample Solution**。

## 当前状态

首版的核心循环已经贯通：**浏览器 → Web（静态资源 + API）→ runner → Execution Sandbox → `rustc` / `cargo` → Feedback**。首版功能已完成纵向实现，等待人工审查与发布。

| 模块 | 已经实现 |
|---|---|
| 学习界面 | 三栏同屏：左栏 **Goal**、可折叠 **Hint** 与 **Chapter** 导航；中间是 CodeMirror 6 编辑器；右栏是 **Feedback** |
| 题库 | `curriculum/zh/` 下的 `index.yaml` + Markdown 文件，6 个 **Chapter** / 30 道 **Exercise**；只读端点不泄露 **Hidden Test**、**Test Label** 与解答 |
| 两种判定 | `judge: tests` 在沙箱内把 **Hidden Test** 追加到源码末尾并只跑 `__hidden_tests`；`judge: compile` 只要求 `cargo build` 通过 |
| Feedback 呈现 | 真实编译器原文、可点击的源码位置、逐条 **Test Label** 与期望/实际值、学员标准输出、截断提示；六种状态各有说明，平台错误与代码失败分开 |
| 草稿与进度 | 浏览器本地保存每道题的草稿与进度缓存；通过后显示 **Sample Solution**，可一键恢复 **Starting Code** |
| Run 契约 | 同步 `POST /api/run`，单次最长 30 秒；代码上限 64 KiB；`learnerId` 只用于限流与 worker 归属 |
| 限流与并发 | 每个 `learnerId` 每分钟 10 次，超额返回 `quota` 并由前端显示「排队中」自动重试；全局并发 2，单 **Learner** 最多 1 |
| 执行器 | 每个 **Learner** 一个常驻 worker，跨 Run 保留增量编译；隔离沙箱、分段预算、输出截断；本机 `local` 用 `runc`，`hosted` 用 gVisor `runsc` |
| 内容门禁 | `pnpm verify:curriculum`：G1–G7 检查索引、Reference Solution、判定声明、Test Label、Hint、未解状态与格式/lint |
| 单机部署 | Web 与 runner 分属 `app` / `runner` 两个系统账号，只经 unix socket 通信；nginx 反向代理、systemd 单元与验收脚本已就位 |

执行器热路径的实测数字见 [执行器热路径测量](docs/measurements/worker-reuse.md)——测的是本机 `runc`（`local` 档），不能代表 `hosted` 档。真实 `hosted` 主机需先注册并钉住 gVisor `runsc`，步骤见 [单机 hosted 部署](infra/hosted/README.md)。

## 核心循环

```
浏览器 ──HTTP──▶ Web（静态资源 + API）──unix socket──▶ runner ──▶ Execution Sandbox
   ▲                                                               │
   └────────────────────────── Feedback ◀──────────────────────────┘
```

单次 Run 同步等待，最长 30 秒。代码在服务端的 **Execution Sandbox** 里用锁定版本的真实 Rust 工具链编译执行——不用浏览器 WASM，也不自研解释器（见 [ADR 0009](docs/adr/0009-runc-locally-gvisor-for-hosting.md)）。

## 本地开发

需要 Node `>=26`、pnpm，以及能跑 `runc` 的 Docker 和执行器镜像（准备步骤见 [执行器开工前提](docs/setup/executor-prerequisites.md)）。

```sh
pnpm install
pnpm dev      # 构建 executor / runner，再同时起 runner、server 与 web
```

启动后访问 <http://localhost:5173>；Web 开发服务器把 `/api` 转给 `http://127.0.0.1:3000`。

Windows 上可以直接用 `pnpm dev` 启动页面、API 与 runner（runner 的本地 IPC 使用命名管道）；真实跑一次 **Run** 仍需要 Docker 与执行器镜像。测试与构建按 [`AGENTS.md`](AGENTS.md) 的约定放在 WSL 原生盘执行。

## 常用命令

| 命令 | 用途 |
|---|---|
| `pnpm dev` | 本地开发：runner + server + web |
| `pnpm test` | 全量测试（含真容器接缝；没有 Docker/镜像时会跳过并说明） |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | 四个包的 TypeScript 检查 |
| `pnpm build` | 构建 executor、runner、server、web |
| `pnpm verify:curriculum` | 题库七条门禁 G1–G7 |
| `pnpm verify:deployment` | 检查单机部署配置 |
| `pnpm smoke:deployment-local` | 本机分进程烟测（Web → runner → `runc`） |
| `pnpm smoke:deployment-local-proxy` | 同上，并在前面加 nginx 模板（需要 nginx 镜像） |

## 项目结构

| 路径 | 内容 |
|---|---|
| [`apps/web/`](apps/web/) | React + Vite + CodeMirror 6 前端 |
| [`apps/server/`](apps/server/) | Fastify API、题库加载、Run 契约与静态资源服务 |
| [`packages/runner/`](packages/runner/README.md) | 独立 runner 进程：unix socket 服务与 Web 侧 `RunnerPool` |
| [`packages/executor/`](packages/executor/README.md) | 执行器核心：沙箱驱动、worker 池、协议与输出解析 |
| [`curriculum/zh/`](curriculum/zh/) | 中文题库与章节索引 |
| [`infra/hosted/`](infra/hosted/README.md) | 单机 `hosted` 部署：systemd、nginx、安装与验收脚本 |
| [`fixtures/executor/`](fixtures/executor/README.md) | 真实 cargo/libtest 输出夹具 |
| [`docs/`](docs/) | 规格、ADR、调研、测量与操作手册 |

## 文档地图

| 文件 | 内容 |
|---|---|
| [`docs/specs/0001-first-release.md`](docs/specs/0001-first-release.md) | **先读这份**：首版任务陈述——问题、用户故事、实现决策、测试策略、范围外 |
| [`docs/spec.md`](docs/spec.md) | 技术参考：题库格式、Run 协议、执行器行为、资源上限、部署、里程碑 |
| [`GLOSSARY.md`](GLOSSARY.md) | 领域术语，**术语以此为准** |
| [`docs/adr/`](docs/adr/) | 9 条架构决策记录：每条都回答「为什么这样，不那样」 |
| [`docs/file-layout.md`](docs/file-layout.md) | 文件落点、命名与提交边界 |
| [`docs/research/`](docs/research/) | 执行底座、开源教学平台与 freeCodeCamp 调研 |
| [`docs/measurements/`](docs/measurements/) | 执行器冷/热编译与峰值内存实测 |
| [`infra/hosted/README.md`](infra/hosted/README.md) | 单机部署、主机核对、公网验收入口与排障 |

阅读顺序：任务陈述 → 技术参考 → 需要时查术语表与 ADR。ADR 不是通读材料，而是想推翻某个决定时才去读的东西。

## 技术栈

- **前端**：React、Vite、CodeMirror 6
- **后端**：TypeScript / Node、Fastify
- **执行**：Docker + gVisor（`hosted`）/ `runc`（`local`）、锁定版本 `rustc` / `cargo`
- **题库**：Markdown + `index.yaml`，CI 七条门禁
- **部署**：单台 Linux 主机、三个进程（nginx / Web / runner）、两个应用账号

完整里程碑与范围见 [`docs/spec.md`](docs/spec.md) §9 与 [`docs/specs/0001-first-release.md`](docs/specs/0001-first-release.md)。
