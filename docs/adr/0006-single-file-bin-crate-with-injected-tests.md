# 每道题一个单文件 bin crate，隐藏测试追加注入

**Learner** 每道**Exercise** 只有一个 `src/main.rs`，是一个单文件 bin crate，以 `fn main()` 开头。执行一次**Run** 时，沙箱把该文件复制进一个临时 crate，把**Hidden Test**以 `mod __hidden_tests { use super::*; … }` 的形式**追加到文件末尾**，然后只跑 `cargo test __hidden_tests`。

三件事同时成立，这是选它的原因：

- **学员写的是习惯写法**。学新语言的第一个任务天然是「写个程序把结果打印出来」，而不是「实现这个函数签名」。
- **测试能碰到私有函数**。追加的模块在同一 crate 内，`use super::*` 即可调用学员没有 `pub` 的辅助函数，所以纯逻辑题也测得了。
- **学员看到的行号完全不变**。追加发生在文件末尾之后，任何编译错误都指向他真实的代码位置。

`#[test]` 在 bin crate 里由 `cargo test` 直接支持，不需要任何第三方 crate，符合「仅标准库」的约束。

**仅适用于 `judge: tests` 的 Exercise。** `judge: compile` 的题不注入测试，只要求 `cargo build` 通过（见 [0008](./0008-two-judging-modes.md)）：对「修好这些编译错误」这类题，真正的判定者本来就是编译器。

## Considered Options

- **lib crate + `tests/hidden.rs`**：被否决，它把每道题都压成「实现这个签名」，出不了程序式的题。
- **bin crate + `env!("CARGO_BIN_EXE_…")` spawn 子进程断言 stdout**：被否决，只能看输出、测不了内部逻辑，且靠 spawn 判定既慢又脆。

## Consequences

测试与学员代码同属一个 crate，所以学员写的 crate 级属性（`#![no_std]`、`#![deny(warnings)]`）会连带影响 harness。对策是只跑 `__hidden_tests` 过滤器，学员自己写的 `#[test]` 不参与判定。
