---
id: ownership-02
title: 单词总长度
language: rust
judge: tests
---

# --goal--

实现 `total_chars`，返回所有单词的字节长度之和，并且不取得 `words` 的所有权：调用方在调用后仍然能使用它。空列表应返回 0。

# --starting-code--

```rust
fn main() {
    let words = vec![String::from("rust"), String::from("ownership")];
    println!("{}", total_chars(words));
    println!("{words:?}");
}

// TODO: 让 total_chars 只借用 words，调用后 words 仍然可用
fn total_chars(words: Vec<String>) -> usize {
    let mut total = 0;
    for word in words {
        total += word.len();
    }
    total
}
```

# --tests--

```rust
#[test]
fn sums_word_lengths() {
    let words = vec![String::from("rust"), String::from("is"), String::from("fun")];
    assert_eq!(total_chars(&words), 9);
}

#[test]
fn keeps_words_usable_after_call() {
    let words = vec![String::from("move"), String::from("borrow")];
    let total = total_chars(&words);
    assert_eq!(total, 10);
    assert_eq!(words.len(), 2);
}

#[test]
fn empty_slice_has_zero_length() {
    assert_eq!(total_chars(&[]), 0);
}
```

# --labels--

```yaml
sums_word_lengths: rust、is、fun 三个单词的字节长度之和是 9
keeps_words_usable_after_call: 调用之后原 Vec 仍能读取长度，说明只借用了它
empty_slice_has_zero_length: 空切片没有单词，长度之和应为 0
```

# --hints--

- 参数类型写成 `&[String]` 就是借用，不会把 `Vec` 移进函数。
- 借用之后，`main` 里的调用处也要相应加 `&`。

# --solution--

```rust
fn main() {
    let words = vec![String::from("rust"), String::from("ownership")];
    println!("{}", total_chars(&words));
    println!("{words:?}");
}

fn total_chars(words: &[String]) -> usize {
    let mut total = 0;
    for word in words {
        total += word.len();
    }
    total
}
```
