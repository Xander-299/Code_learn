---
id: structs-enums-04
title: 图形面积
language: rust
judge: tests
---

# --goal--

实现 `area`：`Shape::Circle(r)` 的面积是 `π·r²`（π 取 `std::f64::consts::PI`），`Shape::Rectangle { width, height }` 的面积是 `width * height`。必须用 `match` 解构。

# --starting-code--

```rust
#[derive(Clone, Copy, Debug, PartialEq)]
enum Shape {
    Circle(f64),
    Rectangle { width: f64, height: f64 },
}

// TODO: 用 match 解构两种 Shape，并补全面积公式
fn area(shape: Shape) -> f64 {
    match shape {
        Shape::Circle(radius) => radius,
    }
}

fn main() {
    println!("{}", area(Shape::Circle(2.0)));
}
```

# --tests--

```rust
#[test]
fn circle_area_uses_radius_squared() {
    let expected = std::f64::consts::PI * 2.0 * 2.0;
    assert!((area(Shape::Circle(2.0)) - expected).abs() < 1e-9);
}

#[test]
fn rectangle_area_uses_both_fields() {
    let rect = Shape::Rectangle {
        width: 3.0,
        height: 4.5,
    };
    assert_eq!(area(rect), 13.5);
}
```

# --labels--

```yaml
circle_area_uses_radius_squared: 半径 2 的圆面积是 π 乘 2 的平方
rectangle_area_uses_both_fields: 宽 3.0、高 4.5 的矩形面积是 13.5
```

# --hints--

- `Shape::Rectangle { width, height }` 可以在 `match` 臂里直接解构出两个字段。
- `Shape::Circle` 里的 `f64` 是半径；圆面积用 `std::f64::consts::PI`。

# --solution--

```rust
#[derive(Clone, Copy, Debug, PartialEq)]
enum Shape {
    Circle(f64),
    Rectangle { width: f64, height: f64 },
}

fn area(shape: Shape) -> f64 {
    match shape {
        Shape::Circle(radius) => std::f64::consts::PI * radius * radius,
        Shape::Rectangle { width, height } => width * height,
    }
}

fn main() {
    let circle = Shape::Circle(2.0);
    let rectangle = Shape::Rectangle {
        width: 3.0,
        height: 4.5,
    };
    println!("{} {}", area(circle), area(rectangle));
}
```
