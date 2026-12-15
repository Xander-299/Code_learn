# 文件规范：按用途找落点

这一页规定「做某件事的文件放哪里」。新增或移动文件前先按这里的表选落点；表里没有的，先停下确认，不要临时造目录。

本页从当前布局归纳而来，是默认规则。工单若必须偏离，把偏离和理由写进工单的 `## Comments`；不要悄悄新开一个目录。与 ADR 的冲突比本页更优先，但也要在工单里点名。

## 顶层布局

```
.
├─ apps/            可启动的端应用（web、server）
├─ packages/        共享库或独立进程包；工单要求时才建
├─ curriculum/      题库内容；题库工单开工时才建
├─ docs/            规范、决策、任务陈述、操作手册
├─ fixtures/        测试输入与录制输出
├─ infra/           镜像与部署定义
├─ scripts/         多个任务都会用到的仓库级自动化
├─ .scratch/        工单、功能规格、审查报告
├─ .github/         CI 配置
├─ .vscode/         共享编辑器设置（只提交允许的文件）
├─ README.md        给人和 agent 的项目入口
├─ AGENTS.md        agent 规则入口
└─ GLOSSARY.md      领域术语
```

根目录只放总入口和全仓库共用的配置。新增顶层目录前先问：现有目录是否已经能装下？装不下才新增，并在同一提交里把本页和入口文档补上。

## 按文件类型定位

| 要做的事 | 落点 | 规则 |
|---|---|---|
| 可启动的端应用（前端、API） | `apps/<name>/` | 一个应用一个目录；业务代码在 `src/`，包配置在目录根；包名用 `@code-learn/<name>` |
| 共享库、独立进程包，或规格要求独立成包的组件 | `packages/<name>/` | 只有工单要求时才创建；创建时同步 [pnpm-workspace.yaml](../pnpm-workspace.yaml)；当前只有 `packages/executor`（执行器，包名 `@code-learn/executor`） |
| 题库（**Exercise** / **Chapter**） | `curriculum/<language>/` | 首版是 `curriculum/zh/`；`index.yaml` 加 `chapters/`；文件格式见 [docs/spec.md](spec.md) §3；顺序由索引决定，不由文件名决定 |
| 单元测试、组件测试 | 被测代码旁边 | 文件名 `*.test.ts` / `*.test.tsx`；前端多文件测试可放同层 `__tests__/`；不建根级 `tests/` |
| 测试输入、真实工具链输出、可复用的样例 | `fixtures/<subsystem>/` | 每个夹具目录都要有 README：来源、工具链版本、录制命令、重录方式；录制输出保持原样 |
| 夹具的重录或生成脚本 | 跟随 `fixtures/<subsystem>/` | 与夹具和 README 同目录，例如 `fixtures/executor/record.sh` |
| 镜像、部署与运行环境定义 | `infra/<subsystem>/` | `Dockerfile` 或部署清单加 README：钉住的版本、怎么构建、怎么自证、怎么升级 |
| 多个任务共用的开发自动化 | `scripts/` | 只放跨任务工具，例如 `scripts/sync-to-wsl.sh` |
| 某一操作流程的自证或准备脚本 | 跟随所属流程文档 | 例如 `docs/setup/smoke-rust.sh`；文档里的命令和脚本路径必须一致 |
| 技术参考（是什么、协议、字段、上限） | `docs/spec.md` | 只有这一份；改协议和数据结构先改它 |
| 任务陈述（为什么做、范围、测试策略） | `docs/specs/NNNN-<slug>.md` | 四位编号，只追加不重排；当前首版是 [0001-first-release.md](specs/0001-first-release.md) |
| 架构决策（为什么这样，不那样） | `docs/adr/NNNN-<slug>.md` | 四位编号；推翻旧决定时写新 ADR 说明取代关系，不改旧 ADR 的历史结论 |
| 环境准备、操作与排障流程 | `docs/setup/<topic>.md` 及同目录脚本 | 写可执行的命令、前置条件和当前实测状态；状态以这些文档为准 |
| 调研、方案对比、长文证据 | `docs/research/<topic>.md` | 用主题命名，不编号；结论升级为决定时另写 ADR |
| 测量记录（编译耗时、峰值内存等） | `docs/measurements/<topic>.md` | 第一份记录出现时再建目录；写清机器、被测代码、运行次数与取值方式 |
| 功能规格、工单、审查报告 | `.scratch/<feature>/` | 具体的文件名与状态规则见 [issue-tracker.md](agents/issue-tracker.md) 与 [code-review-loop.md](agents/code-review-loop.md)；不是临时文件堆 |
| 领域术语 | `GLOSSARY.md` | 术语的唯一定义处；新增或修改术语按 [domain.md](agents/domain.md) |
| 给 agent 的操作规则 | `AGENTS.md` 与 `docs/agents/<topic>.md` | `AGENTS.md` 只留入口和短规则，细节放 `docs/agents/` |
| 人读的项目入口 | `README.md` | 项目是什么、当前状态、命令、文档地图 |
| CI | `.github/workflows/<name>.yml` | 只放持续集成配置 |
| 共享编辑器设置 | `.vscode/settings.json` | 只提交团队共享的最小设置；个人设置和 `.obsidian/` 不进仓库 |

## 命名与引用

- 文档、工单、夹具、镜像和脚本目录用 ASCII 小写 kebab-case；固定入口名（`README.md`、`AGENTS.md`、`GLOSSARY.md`、`Dockerfile`）除外。
- 代码文件沿用同目录现有风格：React 组件用 PascalCase，其它 TypeScript 文件用 camelCase；测试后缀固定为 `.test.ts` / `.test.tsx`。
- 有顺序的文档带编号：工单两位（`02`、`03`；拆分后的子工单带字母，如 `02a`），ADR 和任务陈述四位（`0009`、`0001`）。编号一旦发布就只追加，不重排、不复用。
- shell 脚本使用 LF 和 `#!/bin/sh`，文档里用仓库内完整路径调用，例如 `sh docs/setup/smoke-rust.sh`。
- 文档之间相互引用时优先用相对链接。一个事实只在一处写全，其它地方链接过去，不复制一份。
- 移动或改名文件时，用同一提交把所有引用一起改掉；相关文档、脚本、工单里的旧路径都要查。整理文件位置本身不是工单交付的附带动作，除非工单或本规范明确要求。

## 什么不进仓库

- 依赖、构建产物、覆盖率、日志、环境变量和编辑器状态不提交；具体模式以 [.gitignore](../.gitignore) 为准。新增忽略规则时，在同一提交里改 `.gitignore`。
- 一次性日志、临时下载、实验输出和手写草稿不留在仓库里。需要作为证据的，把命令和关键输出贴进工单 `## Comments`；需要长期复用的，按上表放进 `fixtures/`、`docs/measurements/` 等目录，并附来源说明。
- 不提交空目录。目录只有在第一份真实文件出现时才创建。
- `docs/.obsidian/` 是本地 Obsidian 状态，保留在磁盘但不进 Git；VS Code 的共享设置里已经把它隐藏。

## 一次工作的文件流向

以已完成的 02a 为例，看懂一组工作会留下哪些文件：

| 文件 | 作用 |
|---|---|
| [.scratch/first-release/issues/02a-toolchain-image.md](../.scratch/first-release/issues/02a-toolchain-image.md) | 工单、验收清单、验证命令与输出、`Status:` |
| [.scratch/first-release/reviews/02a-toolchain-image.md](../.scratch/first-release/reviews/02a-toolchain-image.md) | 审查报告，唯一的交接物 |
| [infra/executor-image/](../infra/executor-image/) | 镜像定义与 README |
| [docs/setup/executor-prerequisites.md](setup/executor-prerequisites.md)、[smoke-rust.sh](setup/smoke-rust.sh) | 环境操作说明与可复跑的自证脚本 |
| [fixtures/executor/](../fixtures/executor/) | 四份录制输出（另有三份派生事故形状）、对应输入与重录脚本 |

一般流程是：先在 `.scratch/` 的工单里认领并记录验证，再在 `apps/`、`packages/`、`fixtures/`、`infra/` 或 `docs/` 落到对应文件，最后写审查报告并改状态。流程细则见 [ticket-kickoff.md](agents/ticket-kickoff.md) 与 [code-review-loop.md](agents/code-review-loop.md)。

## 维护这一页

产生新的文件类别或新的顶层目录时，在同一提交里更新本页，并在 [README.md](../README.md) 的文档地图里挂上入口。本页是「文件放哪里」的权威规则；工单、审查报告和脚本里提到路径时，都以这里为准。
