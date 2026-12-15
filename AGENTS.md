# Agent instructions

本仓库的 agent 工具链配置。领域术语以 [`GLOSSARY.md`](GLOSSARY.md) 为准，架构决策见 [`docs/adr/`](docs/adr/)，首版任务陈述见 [`docs/specs/0001-first-release.md`](docs/specs/0001-first-release.md)。

## 工作副本与命令

- **编辑留在本目录（Windows），运行挪到 WSL 的原生文件系统。**
- **不要在 `/mnt/d` 上跑 `pnpm install` / `pnpm test` / 构建**：9p 挂载实测慢约 26 倍（server 单测 869 ms → 22.89 s），且会让测试**间歇性**超时失败——那类失败看起来像代码问题，最难排查。
- 同步并运行：
  ```sh
  wsl -d Ubuntu -e sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh
  wsl -d Ubuntu -e sh -lc 'cd /home/panda/code-learn && pnpm test'
  ```
  脚本把本目录同步到 `/home/panda/code-learn`（保留 `.git`，跳过 `node_modules` 与构建产物）。
- 注意：`\\wsl$` 路径**不能**用文件工具直接写（`GetFileSecurityW EIO`），所以不要在 WSL 侧编辑文件。
- **容器运行时只用 `runc`**（[ADR 0009](docs/adr/0009-runc-locally-gvisor-for-hosting.md)）。`runsc` 已从 Docker 移除；仅当需要验证 gVisor 时，按 `docs/setup/executor-prerequisites.md` 步骤 5b 临时注册并钉住 `--platform=ptrace`。

## File layout

新增或移动任何文件之前，先查 [`docs/file-layout.md`](docs/file-layout.md)：按用途选唯一的落点；根目录只留总入口；文档、脚本、夹具、工单各归其位，临时与生成物不提交。

## Agent skills

### Issue tracker

工单与规格以 markdown 文件存放在 `.scratch/` 下，一个功能一个目录。见 `docs/agents/issue-tracker.md`。

### Ticket kickoff

新窗口一律按固定模板开工：一条消息只给一张工单，让它自己读规格，不许把规格贴进消息。见 `docs/agents/ticket-kickoff.md`。

### Code review loop

写代码 → 审查 → 改 → 再审查 → 交付 的固定闭环：两个轴分开审、发现项分两级、审查报告存在 `.scratch/<feature>/reviews/` 且是唯一的交接物。实现完成后主代理**自动**派出两个独立上下文、只读、模型与实现者不同的审查子代理（标准轴、规格轴）；再审同样派新子代理，主代理不得自己下审查结论。见 `docs/agents/code-review-loop.md`。

### Triage labels

沿用五个默认角色：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。见 `docs/agents/triage-labels.md`。

### Domain docs

单上下文布局：根目录 `GLOSSARY.md` 加 `docs/adr/`。见 `docs/agents/domain.md`。
