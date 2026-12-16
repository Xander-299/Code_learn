---
id: results-01
title: 解析正整数
language: rust
judge: tests
---

# --goal--

实现 `parse_positive(text: &str) -> Result<u32, String>`：解析成正整数返回 `Ok`；空文本、非数字、0 或负数返回 `Err(String)`，不要 panic。`Result` 把「成功值」与「失败原因」放在同一个返回类型里，调用方必须处理两种情况。

# --starting-code--

```rust
fn main() {
    println!("{:?}", parse_positive("42"));
}

// TODO: 解析成正整数；失败或为 0 时返回 Err，不要 panic
fn parse_positive(text: &str) -> Result<u32, String> {
    let value = text.parse().unwrap();
    Ok(value)
}
```

# --tests--

```rust
#[test]
fn parses_a_positive_number() {
    assert_eq!(parse_positive("42"), Ok(42));
}

#[test]
fn rejects_text_that_is_not_a_number() {
    assert!(parse_positive("forty-two").is_err());
}

#[test]
fn rejects_zero() {
    assert!(parse_positive("0").is_err());
}
```

# --labels--

```yaml
parses_a_positive_number: 把文本 42 解析成正整数应得到 Ok(42)
rejects_text_that_is_not_a_number: 不是数字的文本应返回 Err，而不是 panic
rejects_zero: 0 不是正整数，应返回 Err
```

# --hints--

- `str::parse::<u32>()` 返回 `Result`，失败是正常输入而不是程序崩溃。
- 解析成功后还要检查值是不是 0。

# --solution--

```rust
fn main() {
    println!("{:?}", parse_positive("42"));
}

fn parse_positive(text: &str) -> Result<u32, String> {
    match text.parse::<u32>() {
        Ok(value) if value > 0 => Ok(value),
        Ok(_) => Err(String::from("请输入正整数")),
        Err(error) => Err(error.to_string()),
    }
}
```
