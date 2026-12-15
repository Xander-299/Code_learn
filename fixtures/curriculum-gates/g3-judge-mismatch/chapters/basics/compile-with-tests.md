---
id: compile-with-tests
title: compile 却带测试
language: rust
judge: compile
---

# --goal--

这是一道 `judge: compile` 的 Exercise，却故意带着测试与标签。

# --starting-code--

```rust
fn main() {
    // TODO: 保持编译通过
    println!("ok");
}
```

# --tests--

```rust
#[test]
fn unused_test() {
    assert_eq!(1, 1);
}
```

# --labels--

```yaml
unused_test: 不应出现在 compile 型 Exercise 里
```

# --hints--

- compile 型不注入任何 Hidden Test。

# --solution--

```rust
fn main() {
    println!("ok");
}
```
