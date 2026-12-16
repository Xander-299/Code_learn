---
id: traits-generics-01
title: 泛型最大值
language: rust
judge: tests
---

# --goal--

实现泛型函数 `largest<T: PartialOrd + Copy>(list: &[T]) -> Option<T>`：返回切片中最大的元素，空切片返回 `None`。`PartialOrd` 让 `T` 能比较大小，`Copy` 让值能按值取出；`i32` 与 `&str` 都应能用。起始代码缺少 bound，会编译失败。

# --starting-code--

```rust
fn main() {
    println!("{:?}", largest(&[3, 9, 2]));
}

// TODO: 给 T 加上需要的 trait bound，返回最大值；空切片返回 None
fn largest<T>(list: &[T]) -> Option<T> {
    let mut best = *list.first()?;
    for &item in list {
        if item > best {
            best = item;
        }
    }
    Some(best)
}
```

# --tests--

```rust
#[test]
fn finds_largest_integer() {
    assert_eq!(largest(&[3, 9, 2]), Some(9));
}

#[test]
fn finds_largest_string_slice() {
    assert_eq!(largest(&["pear", "apple", "plum"]), Some("plum"));
}

#[test]
fn empty_slice_has_no_largest() {
    assert_eq!(largest::<i32>(&[]), None);
}
```

# --labels--

```yaml
finds_largest_integer: i32 切片中的最大元素是 9
finds_largest_string_slice: "&str 切片也能用同一个函数找最大值"
empty_slice_has_no_largest: 空切片没有最大值，返回 None
```

# --hints--

- 比较两个 `T` 需要 `PartialOrd`，把值从切片里复制出来需要 `Copy`。
- 在泛型参数后写 `: PartialOrd + Copy`。

# --solution--

```rust
fn main() {
    println!("{:?}", largest(&[3, 9, 2]));
}

fn largest<T: PartialOrd + Copy>(list: &[T]) -> Option<T> {
    let mut best = *list.first()?;
    for &item in list {
        if item > best {
            best = item;
        }
    }
    Some(best)
}
```
