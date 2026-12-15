---
id: copied-solution
title: Starting Code 抄了 Reference Solution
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

fn add(a: i32, b: i32) -> i32 {
    a + b
}

// TODO: 删除下面这个故意保留的编译错误
fn broken() -> i32 {
    "not an integer"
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
