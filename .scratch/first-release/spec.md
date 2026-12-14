Status: ready-for-agent
Type: spec

# 首版：Rust 练习场

完整任务陈述在 [`docs/specs/0001-first-release.md`](../../docs/specs/0001-first-release.md)，那份是权威版本。本文件只作为工单入口，避免两份内容各自腐烂。

技术参考在 [`docs/spec.md`](../../docs/spec.md)。术语以 [`GLOSSARY.md`](../../GLOSSARY.md) 为准。

## 摘要

- **目标**：让已经会编程的开发者，通过「改代码 → 立刻看反馈」学 Rust。
- **范围**：单语言、中文、无账号、约 30 道 **Exercise** / 6 个 **Chapter**。
- **判定**：两种——注入**Hidden Test**（`judge: tests`），或仅要求编译通过（`judge: compile`）。
- **执行**：服务端 gVisor 沙箱里跑锁定版本的真实 `rustc`，同步接口最长 30 秒。
- **不在范围**：账号、多语言、LLM 教练、逐行执行可视化、长篇讲解、后台 CMS。

## 工单约定

17 张纵切工单在 `issues/` 下，编号即依赖顺序。工单 02（沙箱执行契约）体量过大，已拆成 02a–02f 六张串行子工单；**`02` 这个编号仍然指整条链**，文档正文里的「工单 02」不必改写。

- **开工前**把该工单的 `Status:` 从 `ready-for-agent` 改成 `claimed`，避免两个窗口抢同一张。
- **完成后**改成 `in-review`，等人审；审计流程见 `docs/agents/code-review-loop.md`（`ready-for-human` 由审查者在必修项清零后填，不要自己填，也没有「通过」这个状态）。
- 每个窗口**只做自己那张**，不要顺手修别人的工单，也不要提前建后面的包。
- 术语一律用 `GLOSSARY.md` 里的词；与 ADR 冲突必须在汇报里明说，不要悄悄推翻。

## 首个里程碑

**M1 执行器**：镜像 + gVisor + worker 行协议打通，手工喂一段代码能拿到完整 **Feedback**，并记录**冷编译与热编译的真实耗时**。

那个耗时数字会反过来决定容量结论与缓存参数——如果热编译做不到 1 秒级，产品的「实时感」假设就要重新谈。
