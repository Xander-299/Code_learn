---
id: ownership-05
title: 首字母大写
language: rust
judge: tests
---

# --goal--

实现 `capitalize_all(&[String]) -> Vec<String>`：返回新列表，每个非空单词若以 ASCII 小写字母开头，就把首字母改成大写；其他单词（含非 ASCII 开头）与空串原样保留。原切片只读——`String` 拥有自己的数据，想改内容就得新建一个。

# --starting-code--

```rust
fn main() {
    let words = vec![String::from("rust"), String::from("move")];
    let result = capitalize_all(&words);
    println!("{result:?} {words:?}");
}

// TODO: 返回每个单词首字母大写的新列表，不修改也不消耗 words
fn capitalize_all(words: &[String]) -> Vec<String> {
    let mut result = Vec::new();
    for word in words {
        result.push(word.clone());
    }
    result
}
```

# --tests--

```rust
#[test]
fn capitalizes_ascii_initials() {
    let words = vec![String::from("rust"), String::from("borrow")];
    assert_eq!(capitalize_all(&words), vec!["Rust", "Borrow"]);
}

#[test]
fn keeps_other_characters() {
    let words = vec![String::from("élan"), String::from("")];
    assert_eq!(capitalize_all(&words), vec!["élan", ""]);
}

#[test]
fn leaves_input_untouched() {
    let words = vec![String::from("move")];
    let result = capitalize_all(&words);
    assert_eq!(words, vec!["move"]);
    assert_eq!(result, vec!["Move"]);
}
```

# --labels--

```yaml
capitalizes_ascii_initials: 以 ASCII 小写字母开头的单词，首字母应变成大写
keeps_other_characters: 以非 ASCII 小写字母开头的单词和空串都原样保留
leaves_input_untouched: 返回新列表的同时，原 words 不能被修改
```

# --hints--

- 返回列表里的每个 `String` 都应该是新分配的，原切片只读。
- `word.chars()` 能拿到首字符与剩余字符；只把 ASCII 小写首字母转成大写。

# --solution--

```rust
fn main() {
    let words = vec![String::from("rust"), String::from("move")];
    let result = capitalize_all(&words);
    println!("{result:?} {words:?}");
}

fn capitalize_all(words: &[String]) -> Vec<String> {
    let mut result = Vec::new();
    for word in words {
        let mut chars = word.chars();
        let mut capitalized = String::new();
        if let Some(first) = chars.next() {
            if first.is_ascii_lowercase() {
                capitalized.push(first.to_ascii_uppercase());
            } else {
                capitalized.push(first);
            }
            capitalized.extend(chars);
        }
        result.push(capitalized);
    }
    result
}
```
