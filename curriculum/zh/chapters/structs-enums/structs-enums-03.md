---
id: structs-enums-03
title: 第一个负数
language: rust
judge: tests
---

# --goal--

实现 `first_negative`，返回切片中第一个负数的下标；没有负数时返回 `None`。空切片也返回 `None`。请用 `Option<usize>` 表示查找的返回值。

# --starting-code--

```rust
fn main() {
    let values = [3, -1, 4, -1];
    println!("{:?}", first_negative(&values));
}

// TODO: 返回第一个负数的下标；没有时返回 None
fn first_negative(values: &[i32]) -> Option<usize> {
    for index in 0..values.len() {
        if values[index] < 0 {
            return Some(0);
        }
    }
    None
}
```

# --tests--

```rust
#[test]
fn finds_the_index_of_the_first_negative() {
    assert_eq!(first_negative(&[3, -1, 4, -1]), Some(1));
}

#[test]
fn returns_none_when_all_are_non_negative() {
    assert_eq!(first_negative(&[0, 2, 5]), None);
}

#[test]
fn empty_slice_returns_none() {
    assert_eq!(first_negative(&[]), None);
}
```

# --labels--

```yaml
finds_the_index_of_the_first_negative: 返回第一个负数的下标，而不是它的值
returns_none_when_all_are_non_negative: 没有负数时返回 None
empty_slice_returns_none: 空切片没有负数，返回 None
```

# --hints--

- 没有找到时应显式返回 `None`。
- `enumerate()` 同时给出下标与元素。

# --solution--

```rust
fn main() {
    let values = [3, -1, 4, -1];
    println!("{:?}", first_negative(&values));
}

fn first_negative(values: &[i32]) -> Option<usize> {
    for (index, value) in values.iter().enumerate() {
        if *value < 0 {
            return Some(index);
        }
    }
    None
}
```
