---
id: traits-generics-05
title: 打印两次
language: rust
judge: compile
---

# --goal--

修好 `print_twice<T>` 的编译错误，让它可以打印任意实现了 `Display` 的值两次；`main` 会调用它打印 `rust`。不要改成只接受 `&str`。

# --starting-code--

```rust
// TODO: 给 T 加上能让 println! 显示它的 trait bound
fn print_twice<T>(value: T) {
    println!("{value}");
    println!("{value}");
}

fn main() {
    print_twice("rust");
}
```

# --hints--

- `println!` 用 `{}` 显示值，需要 `std::fmt::Display`。
- 在 `T` 上加 `: std::fmt::Display`，不要改成只接受 `&str`。

# --solution--

```rust
fn print_twice<T: std::fmt::Display>(value: T) {
    println!("{value}");
    println!("{value}");
}

fn main() {
    print_twice("rust");
}
```
