---
id: missing-label
title: 缺少 Test Label
language: rust
judge: tests
---

# --goal--

实现 `add`，返回两个整数之和。

# --starting-code--

```rust
fn main() {
    println!("{}", add(2, 3));
}

// TODO: 让 add 返回两个整数之和
fn add(a: i32, b: i32) -> i32 {
    0
}
```

# --tests--

```rust
#[test]
fn adds_two_numbers() {
    assert_eq!(add(2, 3), 5);
}

#[test]
fn handles_negative() {
    assert_eq!(add(-1, 1), 0);
}
```

# --labels--

```yaml
adds_two_numbers: 2 加 3 应返回 5
```

# --hints--

- 用 `+` 返回两数之和。

# --solution--

```rust
fn main() {
    println!("{}", add(2, 3));
}

fn add(a: i32, b: i32) -> i32 {
    a + b
}
```
