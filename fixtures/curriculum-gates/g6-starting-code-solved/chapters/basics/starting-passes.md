---
id: starting-passes
title: Starting Code 已经通过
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

// TODO: 这道题的 Starting Code 故意已经能通过判定
fn add(a: i32, b: i32) -> i32 {
    let sum = a + b;
    sum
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
