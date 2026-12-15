---
id: basics-02
title: 温度转换
language: rust
judge: tests
---

# --goal--

实现 `celsius_to_fahrenheit`，把摄氏度换算成华氏度（公式：`c * 9 / 5 + 32`）。

参数和返回值都是 `f64`。`0` 应返回 `32.0`，`-40` 应返回 `-40.0`。

# --starting-code--

```rust
fn main() {
    println!("{}", celsius_to_fahrenheit(0.0));
}

// TODO: 把摄氏度换算成华氏度
fn celsius_to_fahrenheit(celsius: f64) -> f64 {
    0.0
}
```

# --tests--

```rust
#[test]
fn freezes_at_32() {
    assert_eq!(celsius_to_fahrenheit(0.0), 32.0);
}

#[test]
fn boils_at_212() {
    assert_eq!(celsius_to_fahrenheit(100.0), 212.0);
}

#[test]
fn handles_negative_values() {
    assert_eq!(celsius_to_fahrenheit(-40.0), -40.0);
}
```

# --labels--

```yaml
freezes_at_32: 0 摄氏度应换算成 32 华氏度
boils_at_212: 100 摄氏度应换算成 212 华氏度
handles_negative_values: 负数摄氏度也要按同一公式换算
```

# --hints--

- 公式是 `c * 9.0 / 5.0 + 32.0`，注意 Rust 里整数和浮点数不能直接混算。
- 参数已经是 `f64`，直接返回计算结果即可。

# --solution--

```rust
fn main() {
    println!("{}", celsius_to_fahrenheit(0.0));
}

fn celsius_to_fahrenheit(celsius: f64) -> f64 {
    celsius * 9.0 / 5.0 + 32.0
}
```
