---
id: structs-enums-01
title: 矩形
language: rust
judge: tests
---

# --goal--

为 `Rect` 实现 `area(&self) -> u32` 与 `perimeter(&self) -> u32`，分别返回面积与周长；调用后矩形还必须可以继续使用。起始代码把 `self` 按值取走，会编译失败。

# --starting-code--

```rust
struct Rect {
    width: u32,
    height: u32,
}

// TODO: 让两个方法只借用矩形，并算出正确的面积与周长
impl Rect {
    fn area(self) -> u32 {
        self.width * self.height
    }

    fn perimeter(self) -> u32 {
        2 * (self.width + self.height)
    }
}

fn main() {
    let rect = Rect {
        width: 3,
        height: 4,
    };
    println!("{} {}", rect.area(), rect.perimeter());
}
```

# --tests--

```rust
#[test]
fn computes_area() {
    let rect = Rect { width: 3, height: 4 };
    assert_eq!(rect.area(), 12);
}

#[test]
fn computes_perimeter() {
    let rect = Rect { width: 3, height: 4 };
    assert_eq!(rect.perimeter(), 14);
}

#[test]
fn keeps_rect_usable() {
    let rect = Rect { width: 3, height: 4 };
    assert_eq!(rect.area(), 12);
    assert_eq!(rect.perimeter(), 14);
}

#[test]
fn zero_sized_rect() {
    let rect = Rect { width: 0, height: 5 };
    assert_eq!(rect.area(), 0);
    assert_eq!(rect.perimeter(), 10);
}
```

# --labels--

```yaml
computes_area: 3×4 的矩形面积应为 12
computes_perimeter: 3×4 的矩形周长应为 14
keeps_rect_usable: 调用 area 之后还能继续调用 perimeter，矩形没有被移走
zero_sized_rect: 宽为 0 的矩形面积是 0，周长是 10
```

# --hints--

- 方法签名的第一个参数是 `&self` 时只借用；`self` 会把矩形移进方法。
- 面积是宽乘高，周长是两倍的宽加高。

# --solution--

```rust
struct Rect {
    width: u32,
    height: u32,
}

impl Rect {
    fn area(&self) -> u32 {
        self.width * self.height
    }

    fn perimeter(&self) -> u32 {
        2 * (self.width + self.height)
    }
}

fn main() {
    let rect = Rect {
        width: 3,
        height: 4,
    };
    println!("{} {}", rect.area(), rect.perimeter());
}
```
