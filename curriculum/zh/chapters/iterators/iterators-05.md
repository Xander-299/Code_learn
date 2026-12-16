---
id: iterators-05
title: 借用名字的闭包
language: rust
judge: compile
---

# --goal--

修好起始代码：`greet` 结束后还要打印 `name`，因此闭包只能借用 `name`，不能把它移走。程序编译后应先打印 `hello rust`，再打印 `rust`。

# --starting-code--

```rust
// TODO: 修好闭包的所有权：greet 之后还要打印 name
fn main() {
    let name = String::from("rust");
    let greet = move || println!("hello {name}");
    greet();
    println!("{name}");
}
```

# --hints--

- `move` 会把 `name` 的所有权交给闭包，后面的 `println!` 就不能再用它。
- 去掉 `move`，让闭包借用 `name`。

# --solution--

```rust
fn main() {
    let name = String::from("rust");
    let greet = || println!("hello {name}");
    greet();
    println!("{name}");
}
```
