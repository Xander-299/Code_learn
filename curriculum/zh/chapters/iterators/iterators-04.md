---
id: iterators-04
title: 计数器闭包
language: rust
judge: tests
---

# --goal--

实现 `make_counter()`，返回 `impl FnMut() -> usize`：第一次调用返回 0，之后每次调用依次返回 1、2、3…；计数器状态保存在闭包里，每个新闭包各自从 0 开始。

# --starting-code--

```rust
fn main() {
    let mut counter = make_counter();
    let first = counter();
    let second = counter();
    let third = counter();
    println!("{first} {second} {third}");
}

// TODO: 第一次调用返回 0，之后每次调用依次返回 1、2、3…
fn make_counter() -> impl FnMut() -> usize {
    let mut count = 0;
    || {
        count += 1;
        count
    }
}
```

# --tests--

```rust
#[test]
fn starts_at_zero() {
    let mut next = make_counter();
    assert_eq!(next(), 0);
}

#[test]
fn increments_on_each_call() {
    let mut next = make_counter();
    assert_eq!(next(), 0);
    assert_eq!(next(), 1);
    assert_eq!(next(), 2);
}

#[test]
fn separate_counters_are_independent() {
    let mut first = make_counter();
    let mut second = make_counter();
    assert_eq!(first(), 0);
    assert_eq!(first(), 1);
    assert_eq!(second(), 0);
}
```

# --labels--

```yaml
starts_at_zero: 第一次调用计数器闭包返回 0
increments_on_each_call: 同一个闭包连续调用依次返回 1、2
separate_counters_are_independent: 新闭包从 0 重新开始
```

# --hints--

- 闭包要修改捕获的局部变量，所以返回类型是 `impl FnMut() -> usize`。
- 返回的闭包比 `count` 活得久，需要把它移进闭包；先把当前值存下来再加一。

# --solution--

```rust
fn main() {
    let mut counter = make_counter();
    let first = counter();
    let second = counter();
    let third = counter();
    println!("{first} {second} {third}");
}

fn make_counter() -> impl FnMut() -> usize {
    let mut count = 0;
    move || {
        let current = count;
        count += 1;
        current
    }
}
```
