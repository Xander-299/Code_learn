---
id: compile-with-labels
title: compile 却带标签
language: rust
judge: compile
---

# --goal--

这是一道 `judge: compile` 的 Exercise，却故意带着 `--labels--`。

# --starting-code--

```rust
fn main() {
    // TODO: 保持编译通过
    println!("ok");
}
```

# --labels--

```yaml
ghost_test: compile 型不应有任何 Test Label
```

# --hints--

- compile 型没有 Hidden Test，也没有 Test Label。

# --solution--

```rust
fn main() {
    println!("ok");
}
```
