---
id: basics-05
title: 两小时半
language: rust
judge: compile
---

# --goal--

修好起始代码的类型错误，让 2 小时 30 分换算成总秒数并打印 `9000`。`u8` 装不下 3600 这样的字面量，请在运算前把时和分转换成 `u32`，不要改打印语句。

# --starting-code--

```rust
// TODO: 修好类型错误，让这段代码编译通过
fn main() {
    let hours: u8 = 2;
    let minutes: u8 = 30;
    let seconds = hours * 3600 + minutes * 60;
    println!("{seconds}");
}
```

# --hints--

- `u8` 最大只能表示 255，`3600` 会被推断成 `u8`。
- 用 `u32::from(...)` 把 `hours` 与 `minutes` 转成 `u32` 再参与乘法。

# --solution--

```rust
fn main() {
    let hours: u8 = 2;
    let minutes: u8 = 30;
    let seconds = u32::from(hours) * 3600 + u32::from(minutes) * 60;
    println!("{seconds}");
}
```
