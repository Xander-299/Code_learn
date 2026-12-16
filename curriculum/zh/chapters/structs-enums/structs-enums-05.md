---
id: structs-enums-05
title: 令牌转文本
language: rust
judge: compile
---

# --goal--

为 `Token` 实现 `describe`，只借用 `token`：`Word` 返回 `word:<文本>`，`Number` 返回 `number:<数字>`。起始代码试图从共享借用里移出 `String`，会编译失败。

# --starting-code--

```rust
enum Token {
    Word(String),
    Number(i64),
}

// TODO: 修好 match：只借用 token，不要移出 String
fn describe(token: &Token) -> String {
    match *token {
        Token::Word(word) => format!("word:{word}"),
        Token::Number(number) => format!("number:{number}"),
    }
}

fn main() {
    let token = Token::Word(String::from("rust"));
    println!("{}", describe(&token));
}
```

# --hints--

- 在 `&Token` 上做 `match` 时不要先解引用再移出字段。
- `format!` 可以直接显示字段的引用，不需要取得 `String` 的所有权。

# --solution--

```rust
enum Token {
    Word(String),
    Number(i64),
}

fn describe(token: &Token) -> String {
    match token {
        Token::Word(word) => format!("word:{word}"),
        Token::Number(number) => format!("number:{number}"),
    }
}

fn main() {
    let word = Token::Word(String::from("rust"));
    let number = Token::Number(-3);
    println!("{}", describe(&word));
    println!("{}", describe(&number));
}
```
