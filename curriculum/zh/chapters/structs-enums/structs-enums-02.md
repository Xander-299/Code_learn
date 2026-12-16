---
id: structs-enums-02
title: 信号灯
language: rust
judge: tests
---

# --goal--

为信号灯实现 `next` 与 `can_go`：`next` 按红→绿→黄→红循环，`can_go` 只在绿灯时为 `true`。`next` 的 `match` 必须覆盖所有枚举值；`can_go` 用任何写法判断绿灯即可。

# --starting-code--

```rust
#[derive(Clone, Copy, Debug, PartialEq)]
enum Light {
    Red,
    Yellow,
    Green,
}

// TODO: 补全 match，按红→绿→黄→红循环
fn next(light: Light) -> Light {
    match light {
        Light::Red => Light::Green,
    }
}

// TODO: 只有绿灯才能通行
fn can_go(light: Light) -> bool {
    false
}

fn main() {
    println!("{:?}", next(Light::Red));
}
```

# --tests--

```rust
#[test]
fn cycles_through_all_lights() {
    assert_eq!(next(Light::Red), Light::Green);
    assert_eq!(next(Light::Green), Light::Yellow);
    assert_eq!(next(Light::Yellow), Light::Red);
}

#[test]
fn only_green_means_go() {
    assert!(can_go(Light::Green));
    assert!(!can_go(Light::Red));
    assert!(!can_go(Light::Yellow));
}
```

# --labels--

```yaml
cycles_through_all_lights: 红→绿→黄→红，下一盏灯要看当前颜色
only_green_means_go: 只有绿灯时 can_go 才返回 true
```

# --hints--

- `match` 必须覆盖 `Light` 的所有枚举值。
- `can_go` 只需要判断是不是 `Light::Green`，可以用 `matches!`。

# --solution--

```rust
#[derive(Clone, Copy, Debug, PartialEq)]
enum Light {
    Red,
    Yellow,
    Green,
}

fn next(light: Light) -> Light {
    match light {
        Light::Red => Light::Green,
        Light::Green => Light::Yellow,
        Light::Yellow => Light::Red,
    }
}

fn can_go(light: Light) -> bool {
    matches!(light, Light::Green)
}

fn main() {
    for light in [Light::Red, Light::Yellow, Light::Green] {
        let following = next(light);
        let allowed = can_go(light);
        println!("{light:?} -> {following:?} ({allowed})");
    }
}
```
