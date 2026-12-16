---
id: traits-generics-02
title: 点名
language: rust
judge: tests
---

# --goal--

定义 trait `Named` 的 `fn name(&self) -> &str`，为 `Dog` 与 `Cat` 实现它。再实现 `fn roll_call(animals: &[&dyn Named]) -> Vec<String>`，按顺序收集每个名字；空切片返回空 Vec。`&dyn Named` 让不同类型能装进同一个切片。

# --starting-code--

```rust
trait Named {
    fn name(&self) -> &str;
}

struct Dog;
struct Cat;

impl Named for Dog {
    fn name(&self) -> &str {
        "旺财"
    }
}

// TODO: 为 Cat 实现 Named，返回 "咪咪"
impl Named for Cat {
    fn name(&self) -> &str {
        ""
    }
}

// TODO: 通过 trait 对象按顺序收集名字
fn roll_call(animals: &[&dyn Named]) -> Vec<String> {
    Vec::new()
}

fn main() {
    let dog = Dog;
    let cat = Cat;
    let animals: Vec<&dyn Named> = vec![&dog, &cat];
    println!("{:?}", roll_call(&animals));
}
```

# --tests--

```rust
#[test]
fn calls_through_trait_objects() {
    let dog = Dog;
    let cat = Cat;
    let animals: Vec<&dyn Named> = vec![&dog, &cat];
    assert_eq!(roll_call(&animals), vec!["旺财", "咪咪"]);
}

#[test]
fn empty_roll_call_is_empty() {
    let animals: Vec<&dyn Named> = Vec::new();
    assert_eq!(roll_call(&animals), Vec::<String>::new());
}
```

# --labels--

```yaml
calls_through_trait_objects: 通过 &dyn Named 按顺序收集 Dog 与 Cat 的名字
empty_roll_call_is_empty: 空切片点名应返回空 Vec
```

# --hints--

- `impl Named for Cat` 里返回 `"咪咪"`。
- `animals` 的元素是 trait 对象引用；调用 `name()` 后用 `to_string()` 变成 `String`，按顺序放进结果列表。

# --solution--

```rust
trait Named {
    fn name(&self) -> &str;
}

struct Dog;
struct Cat;

impl Named for Dog {
    fn name(&self) -> &str {
        "旺财"
    }
}

impl Named for Cat {
    fn name(&self) -> &str {
        "咪咪"
    }
}

fn roll_call(animals: &[&dyn Named]) -> Vec<String> {
    let mut names = Vec::new();
    for animal in animals {
        names.push(animal.name().to_string());
    }
    names
}

fn main() {
    let dog = Dog;
    let cat = Cat;
    let animals: Vec<&dyn Named> = vec![&dog, &cat];
    println!("{:?}", roll_call(&animals));
}
```
