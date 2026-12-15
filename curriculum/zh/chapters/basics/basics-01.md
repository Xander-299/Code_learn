---
id: basics-01
title: 数单词
language: rust
judge: tests
---

# --goal--

实现 `count_words`，返回 `text` 中按空白切分出的单词个数。

注意 `"  a   b "` 应该返回 2，而不是 5。

# --starting-code--

```rust
fn main() {
    println!("{}", count_words("hello rust world"));
}

// TODO: 让 count_words 返回按空白切分出的单词个数
fn count_words(text: &str) -> usize {
    0
}
```

# --tests--

```rust
#[test]
fn counts_three_words() {
    assert_eq!(count_words("hello rust world"), 3);
}

#[test]
fn collapses_runs_of_whitespace() {
    assert_eq!(count_words("  a   b "), 2);
}
```

# --labels--

```yaml
counts_three_words: 三个单词按空白切开，应返回 3
collapses_runs_of_whitespace: 多个连续空格只算一个分隔，首尾空白不算单词
```

# --hints--

- `str::split_whitespace` 已经替你把连续空白和首尾空白处理好了。
- 如果先 `chars()` 再手写状态机，会错过这一节的重点。

# --solution--

```rust
fn main() {
    println!("{}", count_words("hello rust world"));
}

fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}
```
