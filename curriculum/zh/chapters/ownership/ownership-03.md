---
id: ownership-03
title: 原地翻倍
language: rust
judge: tests
---

# --goal--

实现 `double_all`，把切片中每个 `i32` 原地翻倍，负数与 0 照常处理，空切片保持为空。起始代码对不可变借用写入，会编译失败。

# --starting-code--

```rust
fn main() {
    let mut values = vec![1, 2, 3];
    double_all(&mut values);
    println!("{values:?}");
}

// TODO: 把 values 里的每个元素原地翻倍
fn double_all(values: &mut [i32]) {
    for value in values.iter() {
        *value *= 2;
    }
}
```

# --tests--

```rust
#[test]
fn doubles_every_element() {
    let mut values = vec![1, -2, 5];
    double_all(&mut values);
    assert_eq!(values, vec![2, -4, 10]);
}

#[test]
fn empty_stays_empty() {
    let mut values: Vec<i32> = Vec::new();
    double_all(&mut values);
    assert!(values.is_empty());
}
```

# --labels--

```yaml
doubles_every_element: 每个元素原地翻倍，负数也照做
empty_stays_empty: 空切片翻倍后仍为空
```

# --hints--

- `values.iter()` 给出的是共享引用，不能通过它修改元素。
- 可变切片可以直接 `for value in values` 遍历，元素是 `&mut i32`。

# --solution--

```rust
fn main() {
    let mut values = vec![1, 2, 3];
    double_all(&mut values);
    println!("{values:?}");
}

fn double_all(values: &mut [i32]) {
    for value in values {
        *value *= 2;
    }
}
```
