---
id: results-02
title: 两个数字相加
language: rust
judge: tests
---

# --goal--

用 `?` 实现 `sum_two_numbers`：把两个字符串解析成 `i32` 并返回它们的和。任一个解析失败都返回 `Err(String)`，不能 panic；负数也要支持。

# --starting-code--

```rust
fn main() {
    println!("{:?}", sum_two_numbers("20", "22"));
}

// TODO: 用 ? 解析两个数；失败时返回 Err，不要 panic
fn sum_two_numbers(a: &str, b: &str) -> Result<i32, String> {
    let left = a.parse::<i32>().unwrap();
    let right = b.parse::<i32>().unwrap();
    Ok(left + right)
}
```

# --tests--

```rust
#[test]
fn adds_two_parsed_numbers() {
    assert_eq!(sum_two_numbers("20", "22"), Ok(42));
}

#[test]
fn accepts_negative_numbers() {
    assert_eq!(sum_two_numbers("-5", "2"), Ok(-3));
}

#[test]
fn returns_err_instead_of_panicking() {
    assert!(sum_two_numbers("20", "oops").is_err());
    assert!(sum_two_numbers("oops", "22").is_err());
}
```

# --labels--

```yaml
adds_two_parsed_numbers: 20 加 22 应得到 Ok(42)
accepts_negative_numbers: 负数也要能解析并参与相加
returns_err_instead_of_panicking: 任一个字符串不是整数时返回 Err，而不是 panic
```

# --hints--

- `?` 会在 `Err` 时提前返回，但错误类型必须能转换成 `String`。
- `ParseIntError` 可以用 `to_string()` 变成 `String`。

# --solution--

```rust
fn main() {
    println!("{:?}", sum_two_numbers("20", "22"));
}

fn sum_two_numbers(a: &str, b: &str) -> Result<i32, String> {
    let left = parse_i32(a)?;
    let right = parse_i32(b)?;
    Ok(left + right)
}

fn parse_i32(text: &str) -> Result<i32, String> {
    match text.parse::<i32>() {
        Ok(value) => Ok(value),
        Err(error) => Err(error.to_string()),
    }
}
```
