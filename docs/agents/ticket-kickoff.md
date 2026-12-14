# 工单开工：给新窗口的第一条消息

每个新窗口（新的 agent 会话）**只做一张工单**。开工用下面这段固定模板，只填最上面两行。

## 为什么是固定模板

- **一个窗口一张票。** 上下文预算是按一张票配的。一次给两张，第二张要么被草率处理，要么被第一张的临时决定污染。
- **让它自己读文件，不要把规格贴进消息。** 贴进去的副本会立刻开始漂移：规格改了，消息里的那份没改；而且消息里的措辞会盖掉规格里已经定下的决定。
- **认领先于动手。** 两个窗口同时开工时，工单里的 `Status:` 是唯一互相可见的锁。
- **只指小节，不指整份规格。** 整份指过去，注意力会被摊平；指到「哪几节」，它才知道边界在哪。

## 模板

```markdown
工单：.scratch/<feature>/issues/<NN>-<slug>.md
规格：<spec 路径>（只读与本张相关的几节：<小节名>）

你是这张工单的唯一执行者。按顺序来，不要跳步：

1. 先读：AGENTS.md、GLOSSARY.md、上面两个文件。规格里引到的 ADR 一并读掉。
2. 认领：把工单里的 `Status: ready-for-agent` 改成 `claimed`，再动手。
3. 只做这一张：不修别人的工单，不提前建后面的包。规格有洞、或与 ADR 冲突，
   停下来在文件末尾 `## Comments` 里写清楚并问我，不要猜着往下做。
4. 环境：编辑留在 Windows 这份副本；跑测试与构建挪到 WSL 原生盘——
   `wsl -d Ubuntu -e sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh`
   `wsl -d Ubuntu -e sh -lc 'cd /home/panda/code-learn && pnpm test'`
   不要在 /mnt/d 上跑 pnpm install / test / build（9p 慢约 26 倍，还会间歇性超时）。
   容器运行时只用 runc。
5. 交付：验收清单逐条勾上，每条附「怎么验证的」（命令 + 关键输出）。
   术语只用 GLOSSARY.md 里的词。
6. 收尾：`Status:` 改成 `in-review`（不是 `ready-for-human`——那是审查完之后填的）；
   偏离规格处点名写进 Comments，并等审查报告。
```

## 怎么填那两行

**工单**：从仓库根写起的相对路径。编号即依赖顺序，别自己改号。

**规格**：优先指 `.scratch/<feature>/spec.md`；该功能没有规格时，指 `docs/spec.md` 里具体的那几节。两种都要落到小节名，例如：

```markdown
工单：.scratch/first-release/issues/02a-toolchain-image.md
规格：.scratch/executor-contract/spec.md（「工单映射」里 02a 那行 +「形态与边界」）
```

## 三条别做

- **别贴规格全文。** 它读得到文件。
- **别预先写实现方案。** 消息里出现的方案会盖掉 ADR 与规格里的决定；真觉得方案重要，先写进规格再开工。
- **别一次给两张票。** `Blocked by` 没清的窗口只会瞎猜，猜出来的东西还得你回头删。

## 什么时候该等它停下来问

模板第 3 条要求它停下来的三种情况，都不该由它自己决定：

- 规格与 ADR 冲突——AGENTS.md 要求点名提出，不许悄悄推翻；
- 验收清单里有条**无法验证**（没有可跑的命令、没有可观察的行为）；
- 需要动别人的工单，或提前建后面工单才该建的包。

## 收工时人看三眼

1. `Status:` 是 `in-review`，不是 `ready-for-human`——后者要等审查报告里必修项清零；
2. `## Comments` 里有跑过的命令与关键输出，不只是「已完成」；
3. 偏离规格的地方被点名了，且写清了理由。

审完之后的事见 [`code-review-loop.md`](code-review-loop.md)。
