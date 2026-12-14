// 样例：编译失败（E0308 类型不匹配）。
//
// 这个文件就是沙箱里被编译的那个文件：学员源码在前，Hidden Test 以
// `mod __hidden_tests` 追加在末尾（ADR 0006 的注入方式）。所以学员看到的行号不变。
fn answer() -> i32 {
    "forty-two"
}

fn main() {
    println!("{}", answer());
}

mod __hidden_tests {
    use super::*;

    #[test]
    fn returns_42() {
        assert_eq!(answer(), 42);
    }
}
