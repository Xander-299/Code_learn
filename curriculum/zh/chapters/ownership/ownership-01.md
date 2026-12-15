---
id: ownership-01
title: 最长单词
language: rust
judge: tests
---

# --goal--

实现 `longest_word`，返回 `text` 中按空白切分后最长的单词。

长度相同时返回先出现的那个；没有单词时返回空字符串。

# --starting-code--

```rust
fn main() {
    println!("{}", longest_word("hello rust world"));
}

// TODO: 返回 text 中最长的单词
fn longest_word(text: &str) -> &str {
    ""
}
```

# --tests--

```rust
#[test]
fn returns_longest_word() {
    assert_eq!(longest_word("hello rust world"), "world");
}

#[test]
fn keeps_first_on_tie() {
    assert_eq!(longest_word("aa bb cc"), "aa");
}

#[test]
fn handles_empty_input() {
    assert_eq!(longest_word("   "), "");
}
```

# --labels--

```yaml
returns_longest_word: 返回按空白切分后最长的那个单词
keeps_first_on_tie: 长度相同时返回先出现的单词
handles_empty_input: 没有单词时返回空字符串
```

# --hints--

- `split_whitespace()` 已经处理了连续空白和首尾空白。
- 可以先找出最长的长度，再找第一个达到该长度的单词；或者用迭代器一次完成。

# --solution--

```rust
fn main() {
    println!("{}", longest_word("hello rust world"));
}

fn longest_word(text: &str) -> &str {
    text.split_whitespace()
        .fold("", |longest, word| {
            if word.len() > longest.len() {
                word
            } else {
                longest
            }
        })
}
```
