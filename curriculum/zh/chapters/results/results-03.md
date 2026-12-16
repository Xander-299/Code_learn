---
id: results-03
title: 带类型的除法
language: rust
judge: tests
---

# --goal--

给定 `CalcError`，实现 `divide`：解析两个字符串为 `f64` 并相除。解析失败返回 `InvalidNumber`，分母为 0 返回 `DivisionByZero`；不要 panic。

# --starting-code--

```rust
#[derive(Debug, PartialEq)]
enum CalcError {
    InvalidNumber,
    DivisionByZero,
}

// TODO: 把解析错误映射成 CalcError，并检查分母是否为 0
fn divide(numerator: &str, denominator: &str) -> Result<f64, CalcError> {
    let top = numerator.parse::<f64>().unwrap();
    let bottom = denominator.parse::<f64>().unwrap();
    Ok(top / bottom)
}

fn main() {
    println!("{:?}", divide("7", "2"));
}
```

# --tests--

```rust
#[test]
fn divides_two_numbers() {
    assert_eq!(divide("7", "2"), Ok(3.5));
}

#[test]
fn reports_invalid_numbers() {
    assert_eq!(divide("x", "2"), Err(CalcError::InvalidNumber));
    assert_eq!(divide("7", "x"), Err(CalcError::InvalidNumber));
}

#[test]
fn reports_zero_denominator() {
    assert_eq!(divide("7", "0"), Err(CalcError::DivisionByZero));
    assert_eq!(divide("0", "0"), Err(CalcError::DivisionByZero));
}
```

# --labels--

```yaml
divides_two_numbers: 7 除以 2 应得到 Ok(3.5)
reports_invalid_numbers: 任一个字符串不是数字时返回 InvalidNumber
reports_zero_denominator: 分母为 0 时返回 DivisionByZero，包括分子也是 0
```

# --hints--

- `parse()` 的错误可以映射成自己的 `CalcError`，不要用 `unwrap()`。
- 先检查分母是不是 0，再相除。

# --solution--

```rust
#[derive(Debug, PartialEq)]
enum CalcError {
    InvalidNumber,
    DivisionByZero,
}

fn main() {
    println!("{:?}", divide("7", "2"));
    println!("{:?}", divide("x", "2"));
    println!("{:?}", divide("7", "0"));
}

fn divide(numerator: &str, denominator: &str) -> Result<f64, CalcError> {
    let top = parse_number(numerator)?;
    let bottom = parse_number(denominator)?;
    if bottom == 0.0 {
        return Err(CalcError::DivisionByZero);
    }
    Ok(top / bottom)
}

fn parse_number(text: &str) -> Result<f64, CalcError> {
    match text.parse::<f64>() {
        Ok(value) => Ok(value),
        Err(_) => Err(CalcError::InvalidNumber),
    }
}
```
