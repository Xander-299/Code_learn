---
id: ownership-04
title: 第一个单词
language: rust
judge: tests
---

# --goal--

实现 `first_word`，返回 `text` 中第一个按空白分隔的单词；没有单词时返回空字符串。返回值必须借用 `text`，不能是局部变量的引用。

# --starting-code--

```rust
fn main() {
    let word = first_word("hello rust world");
    println!("{word}");
}

// TODO: 返回 text 的第一个单词；没有单词时返回空串
fn first_word(text: &str) -> &str {
    let owned = text.trim().to_string();
    let word = owned.split_whitespace().next().unwrap_or("");
    word
}
```

# --tests--

```rust
#[test]
fn returns_first_word() {
    assert_eq!(first_word("hello rust world"), "hello");
}

#[test]
fn ignores_leading_whitespace() {
    assert_eq!(first_word("   ownership   "), "ownership");
}

#[test]
fn empty_input_returns_empty_str() {
    assert_eq!(first_word("   "), "");
}
```

# --labels--

```yaml
returns_first_word: 返回按空白分隔的第一个单词
ignores_leading_whitespace: 开头的空白不算单词，应返回 ownership
empty_input_returns_empty_str: 只有空白时没有单词，应返回空字符串
```

# --hints--

- 函数返回的 `&str` 必须指向调用方传进来的 `text`，不能指向函数内新建的 `String`。
- `text.split_whitespace().next()` 得到的引用本来就来自 `text`。

# --solution--

```rust
fn main() {
    let word = first_word("hello rust world");
    println!("{word}");
}

fn first_word(text: &str) -> &str {
    text.split_whitespace().next().unwrap_or("")
}
```
