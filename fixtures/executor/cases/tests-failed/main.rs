// 样例：编译通过、测试失败。
//
// 这个文件就是沙箱里被编译的那个文件：学员源码在前，Hidden Test 以
// `mod __hidden_tests` 追加在末尾（ADR 0006 的注入方式）。
//
// 学员的 bug 在负数分支：double(-3) 得到 6，而 Hidden Test 要求 -6。
fn double(x: i32) -> i32 {
    if x < 0 {
        -(x * 2)
    } else {
        x * 2
    }
}

fn main() {
    println!("{}", double(21));
}

mod __hidden_tests {
    use super::*;

    #[test]
    fn doubles_small_numbers() {
        assert_eq!(double(2), 4);
    }

    #[test]
    fn doubles_negative_numbers() {
        assert_eq!(double(-3), -6);
    }
}
