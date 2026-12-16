---
id: traits-generics-03
title: 泛型栈
language: rust
judge: tests
---

# --goal--

补全泛型 `Stack<T>`：`push` 把值放到栈顶，`pop` 移除并返回栈顶，空栈返回 `None`（后进先出）。起始代码的 `impl` 缺少泛型参数。

# --starting-code--

```rust
struct Stack<T> {
    items: Vec<T>,
}

// TODO: 给 impl 加上泛型参数，并实现 new / push / pop
impl Stack<T> {
    fn new() -> Self {
        Self { items: Vec::new() }
    }

    fn push(&mut self, item: T) {
        self.items.push(item);
    }

    fn pop(&mut self) -> Option<T> {
        None
    }
}

fn main() {
    let mut stack = Stack::new();
    stack.push(1);
    println!("{:?}", stack.pop());
}
```

# --tests--

```rust
#[test]
fn pops_in_last_in_first_out_order() {
    let mut stack = Stack::new();
    stack.push("a");
    stack.push("b");
    assert_eq!(stack.pop(), Some("b"));
    assert_eq!(stack.pop(), Some("a"));
}

#[test]
fn empty_stack_pops_none() {
    let mut stack: Stack<i32> = Stack::new();
    assert_eq!(stack.pop(), None);
}
```

# --labels--

```yaml
pops_in_last_in_first_out_order: 后压入的元素先弹出，栈的顺序是后进先出
empty_stack_pops_none: 空栈弹出时返回 None
```

# --hints--

- `impl<T> Stack<T>` 中的 `T` 要在 `impl` 后声明。
- `Vec::pop()` 正好返回 `Option<T>`，空时就是 `None`。

# --solution--

```rust
struct Stack<T> {
    items: Vec<T>,
}

impl<T> Stack<T> {
    fn new() -> Self {
        Self { items: Vec::new() }
    }

    fn push(&mut self, item: T) {
        self.items.push(item);
    }

    fn pop(&mut self) -> Option<T> {
        self.items.pop()
    }
}

fn main() {
    let mut stack = Stack::new();
    stack.push("a");
    stack.push("b");
    let first = stack.pop();
    let second = stack.pop();
    let empty = stack.pop();
    println!("{first:?} {second:?} {empty:?}");
}
```
