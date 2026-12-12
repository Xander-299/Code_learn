# Exercise 有两种判定方式

**Exercise** 在 frontmatter 里声明 `judge: tests | compile`。

- `tests`：有一组**Hidden Test**与对应的**Test Label**，判定是「全部通过」。
- `compile`：没有**Hidden Test**，判定是 `cargo build` 成功。

理由是有一类题的重点就是「让它编译过去」——类型不匹配、借用冲突、缺了 trait bound。给这类题写隐藏测试，你只能写出一个恒为真的断言，而**真正的判定者本来就是编译器**。强行注入测试会让题目与判定脱节：题在考编译，测试在考别的东西。

只按 stdout 做黄金输出比对仍然被排除：输出差一个换行就判错，学员会开始猜格式而不是写逻辑（见 [0006](./0006-single-file-bin-crate-with-injected-tests.md) 的 Considered Options）。

## Considered Options

- **每道题都注入测试判定**：原方案（[0006](./0006-single-file-bin-crate-with-injected-tests.md)），对编译修复类题目笨拙。
- **黄金输出比对**：脆弱，且把判定权交给了格式细节。

## Consequences

[0004](./0004-curriculum-is-the-repository.md) 的 G3 从「无对象」恢复为有效门禁：判定方式的声明必须与文件内容双向匹配——`judge: tests` 当且仅当存在 `--tests--` 与 `--labels--`，`judge: compile` 当且仅当两者皆无。
