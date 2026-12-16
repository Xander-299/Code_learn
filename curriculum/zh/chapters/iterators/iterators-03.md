---
id: iterators-03
title: 倒计时迭代器
language: rust
judge: tests
---

# --goal--

为 `Countdown` 实现 `Iterator`：从 `starting_at` 给的值开始倒数到 1，然后返回 `None`；0 不产出任何值。实现后它能配合 `collect`、`filter`、`sum` 使用。

# --starting-code--

```rust
struct Countdown {
    next: u32,
}

impl Countdown {
    fn starting_at(start: u32) -> Self {
        Self { next: start }
    }
}

impl Iterator for Countdown {
    type Item = u32;

    // TODO: 每次返回当前值并减一；到 0 后返回 None
    fn next(&mut self) -> Option<u32> {
        None
    }
}

fn main() {
    let values: Vec<u32> = Countdown::starting_at(3).collect();
    println!("{values:?}");
}
```

# --tests--

```rust
#[test]
fn counts_down_to_one() {
    let values: Vec<u32> = Countdown::starting_at(3).collect();
    assert_eq!(values, vec![3, 2, 1]);
}

#[test]
fn used_by_iterator_adapters() {
    let sum: u32 = Countdown::starting_at(4).filter(|n| *n % 2 == 0).sum();
    assert_eq!(sum, 6);
}

#[test]
fn zero_yields_nothing() {
    assert_eq!(Countdown::starting_at(0).count(), 0);
}
```

# --labels--

```yaml
counts_down_to_one: 从 3 开始应依次产出 3、2、1
used_by_iterator_adapters: 实现 Iterator 后能配合 filter 与 sum，偶数 4 与 2 的和是 6
zero_yields_nothing: 从 0 开始不产出任何元素
```

# --hints--

- `next` 每次返回当前值，然后把 `self.next` 减一。
- 当前值为 0 时要返回 `None`，不要再减。

# --solution--

```rust
struct Countdown {
    next: u32,
}

impl Countdown {
    fn starting_at(start: u32) -> Self {
        Self { next: start }
    }
}

impl Iterator for Countdown {
    type Item = u32;

    fn next(&mut self) -> Option<u32> {
        if self.next == 0 {
            return None;
        }
        let current = self.next;
        self.next -= 1;
        Some(current)
    }
}

fn main() {
    let values: Vec<u32> = Countdown::starting_at(3).collect();
    println!("{values:?}");
}
```
