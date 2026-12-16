---
id: iterators-02
title: 加法闭包
language: rust
judge: tests
---

# --goal--

实现 `make_adder(base)`，返回一个实现了 `Fn(i32) -> i32` 的闭包：调用它时返回 `base + 参数`，同一个闭包要能调用多次，不同调用互不影响。起始代码会让闭包借用局部变量而无法返回。

# --starting-code--

```rust
fn main() {
    let add_ten = make_adder(10);
    let sum = add_ten(5);
    println!("{sum}");
}

// TODO: 返回一个捕获 base 的闭包：调用时把参数加到 base 上
fn make_adder(base: i32) -> impl Fn(i32) -> i32 {
    |value| value + base
}
```

# --tests--

```rust
#[test]
fn adds_captured_base() {
    let add_ten = make_adder(10);
    assert_eq!(add_ten(5), 15);
    assert_eq!(add_ten(-10), 0);
}

#[test]
fn each_closure_keeps_its_own_base() {
    let add_one = make_adder(1);
    let add_hundred = make_adder(100);
    assert_eq!(add_one(5), 6);
    assert_eq!(add_hundred(5), 105);
}
```

# --labels--

```yaml
adds_captured_base: 同一个闭包多次调用都加上捕获的 base
each_closure_keeps_its_own_base: 两个闭包各自记住自己的 base，互不影响
```

# --hints--

- 返回的闭包比 `base` 活得更久，必须把 `base` 移进闭包。
- 按值捕获用 `move`，并把返回的闭包声明成 `impl Fn`。

# --solution--

```rust
fn main() {
    let add_ten = make_adder(10);
    let sum = add_ten(5);
    println!("{sum}");
}

fn make_adder(base: i32) -> impl Fn(i32) -> i32 {
    move |value| value + base
}
```
