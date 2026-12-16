---
id: results-05
title: 在 main 里用问号
language: rust
judge: compile
---

# --goal--

修好起始代码，让 `main` 能用 `?` 把 `"42"` 解析为 `i32` 并打印。`?` 只能在返回 `Result` 或 `Option` 的函数里使用；保留 `?`，把 `main` 改成合适的返回类型。

# --starting-code--

```rust
// TODO: 让 ? 能在 main 中使用，并让程序打印 42
fn main() {
    let number: i32 = "42".parse()?;
    println!("{number}");
}
```

# --hints--

- `?` 只能出现在返回 `Result` 或 `Option` 的函数里。
- 把 `main` 的返回类型改成 `Result<(), Box<dyn std::error::Error>>`，最后返回 `Ok(())`。

# --solution--

```rust
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let number: i32 = "42".parse()?;
    println!("{number}");
    Ok(())
}
```
