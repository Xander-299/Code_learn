# 执行器输出的样例（02a 录制，02b 使用）

三份**真的** cargo / libtest 输出，供 02b 的解析缝测试当输入。它们不是手写的，是 `record.sh` 在工具链镜像里录下来的，所以「解析器认得的形状」和「真编译器吐出的形状」不会各说各话。

## 录的是什么

**Execution Sandbox** 里被编译的文件就是 `cases/*/main.rs`：**Learner** 的源码在前，**Hidden Test** 以 `mod __hidden_tests { use super::*; … }` 追加在末尾（ADR 0006 的注入方式，因此学员看到的行号不变）。运行阶段只跑 `__hidden_tests` 这一组，所以输出里的测试名都带这个前缀。

crate 形状由 `record.sh` 生成，固定为：

```toml
[package]
name = "exercise"
version = "0.1.0"
edition = "2021"

[[bin]]
name = "exercise"
path = "src/main.rs"
```

## 三份样例

| 文件 | 录制命令（容器内，工作目录 `/work/proj`） | 退出码 | 02b 应该从中得到 |
|---|---|---|---|
| `compile-error.cargo-test-no-run.jsonl` | `cargo test --no-run --message-format=json` | 101 | `compile_error`，一条 **Diagnostic** 带 `E0308`、级别 `error`、`src/main.rs:6:5` 与编译器原文 |
| `tests-all-green.cargo-test.txt` | `cargo test --offline -- --test-threads=1 __hidden_tests` | 0 | `passed`，两条 **Hidden Test** 名字与通过状态 |
| `tests-failed.cargo-test.txt` | `cargo test --offline -- --test-threads=1 __hidden_tests` | 101 | `test_failed`，指出 `__hidden_tests::doubles_negative_numbers`，并带 panic 文本 |

两份文本样例是**第 2 次调用**的 stdout：libtest 把测试行与 `---- <名字> stdout ----` panic 段写在 stdout。stderr 里是 cargo 的进度行（`Compiling` / `Finished` / `Running`），解析器不读它，所以没有存档。

`compile-error` 那份是**第 1 次调用**的 stdout：一行一个 JSON 事件，依次是 `compiler-message`（**Diagnostic**）、`failure-note`、`build-finished`。

## 录制时的工具链

| 项 | 值 |
|---|---|
| 镜像 | `code-learn/executor:rust1.83.0-node26.15.0`（[`infra/executor-image`](../../infra/executor-image/Dockerfile)） |
| `rustc` | `rustc 1.83.0 (90b35a623 2024-11-26)` |
| `cargo` | `cargo 1.83.0 (5ffbef321 2024-10-29)` |
| `node` | `v26.15.0` |
| 容器 runtime | `runc`（ADR 0009 的 `local` 档） |
| 网络 | `--network=none` |
| 录制时间 | 2026-12-14 |

版本钉在 ADR 0005 的那一个 stable 上；升级是一次显式动作（[`infra/executor-image/README.md`](../../infra/executor-image/README.md) 里写着步骤），届时这三份样例要重录。

## 重录

```sh
sh docs/setup/smoke-rust.sh      # 先确认镜像本身成立
sh fixtures/executor/record.sh   # 重录三份样例，并当场核对形状
```

`record.sh` 会打印每一份的退出码，并把表里的声称变成断言：三份的退出码就是 **101 / 0 / 101**；编译失败样例带 `E0308`，且**primary span**（`"is_primary":true` 那个 span 对象，不是随便某个 span）在第 6 行第 5 列、rendered 里指向 `src/main.rs:6:5`；全绿样例里有 `test result: ok.`；失败样例里有 `test result: FAILED` 与 panic 段。断言不成立就非零退出——那说明工具链换了或样例漂移了，样例需要重看。

脚本从 stdin 把源码送进容器，**不挂宿主目录**（ADR 0009 的第二条代价：自用场景最现实的风险是自己写的 bug 删掉真实文件）。

## 这里故意没有的

- **`test_error` 的样例**（解析不了的输出、进程被信号杀死）。那是 02b 要自己造的，不是真编译器能吐出来的东西。
- **超时与截断的样例**。那是 02e 的事。
- **依赖外部 crate 的样例**。本项目的**Exercise** 只用标准库（ADR 0006），离线、无依赖是常态，不该给解析器喂一个它永远不会遇到的形状。
