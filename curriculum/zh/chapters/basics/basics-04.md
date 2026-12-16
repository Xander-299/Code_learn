---
id: basics-04
title: 三科成绩
language: rust
judge: tests
---

# --goal--

实现 `summarize`，对三个 `u32` 分数返回 `(最小值, 最大值, 平均值)`。平均值必须是保留小数的浮点除法，例如 `[4, 7, 2]` 的平均值是 `13.0 / 3.0`。

# --starting-code--

```rust
fn main() {
    let (min, max, average) = summarize([4, 7, 2]);
    println!("{min} {max} {average}");
}

// TODO: 返回三个分数的最小值、最大值与平均值
fn summarize(scores: [u32; 3]) -> (u32, u32, f64) {
    let min = scores[0];
    let max = scores[0];
    let average = (scores[0] + scores[1] + scores[2]) / 3;
    (min, max, average as f64)
}
```

# --tests--

```rust
#[test]
fn finds_minimum_and_maximum() {
    assert_eq!(summarize([4, 7, 2]).0, 2);
    assert_eq!(summarize([4, 7, 2]).1, 7);
}

#[test]
fn average_keeps_fraction() {
    assert_eq!(summarize([4, 7, 2]).2, 13.0 / 3.0);
}

#[test]
fn equal_scores() {
    assert_eq!(summarize([5, 5, 5]), (5, 5, 5.0));
}
```

# --labels--

```yaml
finds_minimum_and_maximum: "[4, 7, 2] 的最小值是 2，最大值是 7"
average_keeps_fraction: 三个数的平均值必须保留小数，不能先做整数除法
equal_scores: 三个分数相同时，最小值、最大值与平均值都等于该分数
```

# --hints--

- 最小值和最大值可以在一次循环里更新。
- 三个 `u32` 直接相除是整数除法；先转成 `f64` 再除以 `3.0`。

# --solution--

```rust
fn main() {
    let (min, max, average) = summarize([4, 7, 2]);
    println!("{min} {max} {average}");
}

fn summarize(scores: [u32; 3]) -> (u32, u32, f64) {
    let mut min = scores[0];
    let mut max = scores[0];
    let mut total = 0;
    for score in scores {
        if score < min {
            min = score;
        }
        if score > max {
            max = score;
        }
        total += score;
    }
    (min, max, f64::from(total) / 3.0)
}
```
