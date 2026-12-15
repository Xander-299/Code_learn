---
id: tests-without-labels
title: tests 却没有标签
language: rust
judge: tests
---

# --goal--

这是一道 `judge: tests` 的 Exercise，却故意缺少 `--labels--`。

# --starting-code--

```rust
fn main() {
    // TODO: 修改代码
}
```

# --tests--

```rust
#[test]
fn one_equals_one() {
    assert_eq!(1, 1);
}
```

# --hints--

- tests 型必须同时有测试与标签。

# --solution--

```rust
fn main() {}
```
