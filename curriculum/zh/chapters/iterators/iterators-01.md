---
id: iterators-01
title: 偶数平方和
language: rust
judge: tests
---

# --goal--

用迭代器实现 `sum_even_squares`：把 `numbers` 中所有偶数的平方相加，奇数忽略（负数也按偶数判断），空切片返回 0。

# --starting-code--

```rust
fn main() {
    let total = sum_even_squares(&[1, 2, 3, 4]);
    println!("{total}");
}

// TODO: 用迭代器链求所有偶数的平方和
fn sum_even_squares(numbers: &[i32]) -> i32 {
    let mut total = 0;
    for &number in numbers {
        if number % 2 == 0 {
            total += number;
        }
    }
    total
}
```

# --tests--

```rust
#[test]
fn sums_squares_of_even_numbers() {
    assert_eq!(sum_even_squares(&[1, 2, 3, 4]), 20);
}

#[test]
fn ignores_odd_and_negative_odd_numbers() {
    assert_eq!(sum_even_squares(&[-3, -2, 5, 6]), 40);
}

#[test]
fn empty_slice_returns_zero() {
    assert_eq!(sum_even_squares(&[]), 0);
}
```

# --labels--

```yaml
sums_squares_of_even_numbers: 1、2、3、4 中偶数平方和为 4 加 16，等于 20
ignores_odd_and_negative_odd_numbers: 负偶数也要平方，奇数忽略
empty_slice_returns_zero: 空切片没有可累加的数，返回 0
```

# --hints--

- `iter()`、`filter()`、`map()` 与 `sum()` 可以串成一条链。
- 判断偶数用 `number % 2 == 0`，平方用 `number * number`。

# --solution--

```rust
fn main() {
    let total = sum_even_squares(&[1, 2, 3, 4]);
    println!("{total}");
}

fn sum_even_squares(numbers: &[i32]) -> i32 {
    numbers
        .iter()
        .copied()
        .filter(|n| n % 2 == 0)
        .map(|n| n * n)
        .sum()
}
```
