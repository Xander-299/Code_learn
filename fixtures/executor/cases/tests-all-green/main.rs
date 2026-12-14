// 样例：Hidden Test 全绿。
//
// 这个文件就是沙箱里被编译的那个文件：学员源码在前，Hidden Test 以
// `mod __hidden_tests` 追加在末尾（ADR 0006 的注入方式）。
fn double(x: i32) -> i32 {
    x * 2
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
