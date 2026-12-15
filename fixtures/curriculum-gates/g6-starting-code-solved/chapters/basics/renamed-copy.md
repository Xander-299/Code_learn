---
id: renamed-copy
title: Starting Code 改名抄了 Reference Solution
language: rust
judge: tests
---

# --goal--

实现 `add`，返回两个整数之和。

# --starting-code--

```rust
fn main(){println!("{}",sum(2,3));}

// TODO: 换成自己的实现
fn sum(x:i32,y:i32)->i32{x+y}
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
