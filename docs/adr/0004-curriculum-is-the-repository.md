# 题库就是仓库，顺序由索引文件定义

**Exercise** 以 Markdown 文件存在于仓库中（frontmatter 承载元数据，起始代码、**Hidden Test**、**Reference Solution** 以 fenced code block 承载）。没有数据库，没有后台 CMS。顺序与清单由一个显式索引文件定义，**不依赖文件名或目录结构**。

CI 门禁不止一条：

1. 索引与磁盘**双向**一致：无孤儿文件，无指向不存在文件的条目；
2. 每个**Exercise**的**Reference Solution**让它自己的**Hidden Test**全绿；
3. 判定方式的声明与文件内容**双向**匹配：`judge: tests` 当且仅当存在 `--tests--` 与 `--labels--`，`judge: compile` 当且仅当两者皆无；
4. 每个 `#[test]` 都有**Test Label**，且每条**Test Label**都指向存在的测试（双向）；
5. 每条**Hint**非空；
6. 练习文件保持**未解**状态（防止把答案误提交进练习本体）；
7. **Reference Solution** 在 strict clippy 下干净、rustfmt 通过。

Rustlings 还有一条「`#[test]` 的存在与题目声明的『是否需测试』双向匹配」，被去掉了：本项目的每道**Exercise** 都由**注入测试**判定，不存在「无测试」的题（见 [0006](./0006-single-file-bin-crate-with-injected-tests.md)），该门禁在此没有对象。

这套门禁的形状来自 Rustlings 的 `cargo dev check --require-solutions`，见 [oss-teaching-platforms.md](../research/oss-teaching-platforms.md)。治的是同一个病：题库腐烂。没有第 2 条，你改了测试忘了改参考解、或某题从第一天就无解，而这类错误只有在学员面前才暴露。

## Considered Options

- **JSON/YAML 数据文件**：被否决，代码块放进数据文件后失去语法高亮与 diff 可读性。
- **数据库 + 后台编辑器**：被否决，它不是替换方案而是后续补充。代价是要多维护一个应用，而收益要等出现非工程身份的作者才兑现。

## Consequences

内容作者必须是会 git 的人——对现在这个项目是零成本，将来要扩到非工程作者时需要另建编辑界面，而不是回头改数据模型。
