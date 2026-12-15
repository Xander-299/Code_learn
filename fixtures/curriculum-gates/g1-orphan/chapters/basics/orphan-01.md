---
id: orphan-01
title: 索引之外的 Exercise
language: rust
judge: tests
---

# --goal--

这是一道没有被索引列出的 Exercise，用来证明 G1 会变红。

# --starting-code--

```rust
fn main() {
    println!("{}", one());
}

// TODO: 让 one 返回 1
fn one() -> i32 {
    0
}
```

# --tests--

```rust
#[test]
fn returns_one() {
    assert_eq!(one(), 1);
}
```

# --labels--

```yaml
returns_one: one 应返回 1
```

# --hints--

- 直接返回整数 1。

# --solution--

```rust
fn main() {
    println!("{}", one());
}

fn one() -> i32 {
    1
}
```
