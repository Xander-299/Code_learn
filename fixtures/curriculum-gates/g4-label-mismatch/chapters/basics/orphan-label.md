---
id: orphan-label
title: 多出的 Test Label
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
```

# --labels--

```yaml
adds_two_numbers: 2 加 3 应返回 5
subtracts_two_numbers: 这条 Test Label 指向不存在的 Hidden Test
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
