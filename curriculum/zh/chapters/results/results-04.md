---
id: results-04
title: 逗号分隔的数字
language: rust
judge: tests
---

# --goal--

实现 `parse_all`：把逗号分隔的文本解析成 `Vec<i32>`，忽略每段两侧空白；任一段不是整数就返回 `Err(String)`，不要留下已经解析好的部分元素。空文本或空段都算无效输入。

# --starting-code--

```rust
fn main() {
    println!("{:?}", parse_all("1, 2, 3"));
}

// TODO: 解析所有段；任一段失败就返回 Err
fn parse_all(text: &str) -> Result<Vec<i32>, String> {
    let mut numbers = Vec::new();
    for part in text.split(',') {
        let value = part.trim().parse::<i32>().unwrap();
        numbers.push(value);
    }
    Ok(numbers)
}
```

# --tests--

```rust
#[test]
fn parses_comma_separated_numbers() {
    assert_eq!(parse_all("1, 2, 3"), Ok(vec![1, 2, 3]));
}

#[test]
fn trims_surrounding_whitespace() {
    assert_eq!(parse_all(" 7 , -2 "), Ok(vec![7, -2]));
}

#[test]
fn rejects_the_whole_input_on_one_bad_part() {
    assert!(parse_all("1, two, 3").is_err());
}

#[test]
fn rejects_empty_input() {
    assert!(parse_all("").is_err());
    assert!(parse_all("1,,3").is_err());
}
```

# --labels--

```yaml
parses_comma_separated_numbers: 逗号分隔的整数应解析成对应的 Vec
trims_surrounding_whitespace: 每段两侧的空白不算错误，负数也要保留
rejects_the_whole_input_on_one_bad_part: 只要有一段不是整数，整个输入就返回 Err
rejects_empty_input: 空文本或空段都算无效输入
```

# --hints--

- 循环里用 `?` 遇到第一个无效段就会提前返回 `Err`。
- 每段先用 `trim()` 去掉空白再解析；空段解析会失败，正好符合要求。

# --solution--

```rust
fn main() {
    println!("{:?}", parse_all("1, 2, 3"));
}

fn parse_all(text: &str) -> Result<Vec<i32>, String> {
    let mut numbers = Vec::new();
    for part in text.split(',') {
        numbers.push(parse_part(part)?);
    }
    Ok(numbers)
}

fn parse_part(part: &str) -> Result<i32, String> {
    match part.trim().parse::<i32>() {
        Ok(value) => Ok(value),
        Err(error) => Err(error.to_string()),
    }
}
```
