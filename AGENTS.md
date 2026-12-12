# Agent instructions

本仓库的 agent 工具链配置。领域术语以 [`GLOSSARY.md`](GLOSSARY.md) 为准，架构决策见 [`docs/adr/`](docs/adr/)，首版任务陈述见 [`docs/specs/0001-first-release.md`](docs/specs/0001-first-release.md)。

## Agent skills

### Issue tracker

工单与规格以 markdown 文件存放在 `.scratch/` 下，一个功能一个目录。见 `docs/agents/issue-tracker.md`。

### Triage labels

沿用五个默认角色：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。见 `docs/agents/triage-labels.md`。

### Domain docs

单上下文布局：根目录 `GLOSSARY.md` 加 `docs/adr/`。见 `docs/agents/domain.md`。
