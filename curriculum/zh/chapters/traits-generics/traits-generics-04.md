---
id: traits-generics-04
title: 默认问候
language: rust
judge: tests
---

# --goal--

定义 `Greeter` trait：必需方法 `name(&self) -> String`，默认方法 `greet(&self) -> String` 返回 `"你好，{name}"`。为 `Person` 实现 `name`（取字段 `name`），为 `Robot` 实现 `name`（返回 `R-<id>`）；两者都直接使用默认的 `greet`，不要各自重写。

# --starting-code--

```rust
trait Greeter {
    fn name(&self) -> String;

    // TODO: 用 self.name() 拼出默认问候语
    fn greet(&self) -> String {
        String::from("你好，陌生人")
    }
}

struct Person {
    name: String,
}

struct Robot {
    id: u32,
}

impl Greeter for Person {
    fn name(&self) -> String {
        self.name.clone()
    }
}

impl Greeter for Robot {
    fn name(&self) -> String {
        let id = self.id;
        format!("R-{id}")
    }
}

fn main() {
    let person = Person {
        name: String::from("小林"),
    };
    let robot = Robot { id: 7 };
    println!("{}", person.greet());
    println!("{}", robot.greet());
}
```

# --tests--

```rust
#[test]
fn person_uses_default_greeting() {
    let person = Person {
        name: String::from("小林"),
    };
    assert_eq!(person.greet(), "你好，小林");
}

#[test]
fn robot_uses_default_greeting() {
    let robot = Robot { id: 7 };
    assert_eq!(robot.greet(), "你好，R-7");
}
```

# --labels--

```yaml
person_uses_default_greeting: Person 直接复用默认的 greet，得到 你好，小林
robot_uses_default_greeting: Robot 的 name 是 R-7，默认 greet 得到 你好，R-7
```

# --hints--

- 默认方法里可以调用同一个 trait 的必需方法 `self.name()`。
- 只改 `Greeter::greet` 的默认实现；`Person` 与 `Robot` 都不用写自己的 `greet`。

# --solution--

```rust
trait Greeter {
    fn name(&self) -> String;

    fn greet(&self) -> String {
        let name = self.name();
        format!("你好，{name}")
    }
}

struct Person {
    name: String,
}

struct Robot {
    id: u32,
}

impl Greeter for Person {
    fn name(&self) -> String {
        self.name.clone()
    }
}

impl Greeter for Robot {
    fn name(&self) -> String {
        let id = self.id;
        format!("R-{id}")
    }
}

fn main() {
    let person = Person {
        name: String::from("小林"),
    };
    let robot = Robot { id: 7 };
    println!("{}", person.greet());
    println!("{}", robot.greet());
}
```
