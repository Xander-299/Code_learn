---
id: basics-03
title: 数字累加
language: rust
judge: tests
---

# --goal--

实现 `total_items`，返回从 1 到 `count`（含两端）的整数之和；`count` 为 0 时返回 0。起始代码对不可变变量赋值，会在编译时失败，请先修好它。

# --starting-code--

```rust
fn main() {
    println!("{}", total_items(4));
}

// TODO: 让 total_items 返回从 1 到 count 的整数之和
fn total_items(count: u32) -> u32 {
    let sum = 0;
    for n in 1..=count {
        sum += n;
    }
    sum
}
```

# --tests--

```rust
#[test]
fn sums_small_range() {
    assert_eq!(total_items(4), 10);
}

#[test]
fn zero_has_no_items() {
    assert_eq!(total_items(0), 0);
}
```

# --labels--

```yaml
sums_small_range: 1 到 4 的整数之和应为 10
zero_has_no_items: count 为 0 时没有可累加的数，应返回 0
```

# --hints--

- `let` 默认不可变；需要修改的绑定要加 `mut`。
- 函数返回 `u32`，累加变量的类型可以由它推断出来。

# --solution--

```rust
fn main() {
    println!("{}", total_items(4));
}

fn total_items(count: u32) -> u32 {
    let mut sum = 0;
    for n in 1..=count {
        sum += n;
    }
    sum
}
```
