# 执行器输出的样例（02a 录制，02b 使用）

四份**真的** cargo / libtest 输出，供 02b 的解析缝测试当输入。它们不是手写的，是 `record.sh` 在工具链镜像里录下来的，所以「解析器认得的形状」和「真编译器吐出的形状」不会各说各话。

## 录的是什么

> 录这四份时（02a）运行阶段还没有 `--show-output`；07 起运行命令带该参数，libtest 会在测试行后多出 `successes:` 段并捕获学员打印内容。四份录制保持原样，解析器同时接受两种形状，新形状由 `packages/executor/src/parseLibtest.test.ts` 与 `apps/server/src/run/realExecutor.integration.test.ts` 覆盖。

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

## 四份样例

| 文件 | 录制命令（容器内，工作目录 `/work/proj`） | 退出码 | 02b 应该从中得到 |
|---|---|---|---|
| `compile-error.cargo-test-no-run.jsonl` | `cargo test --no-run --message-format=json` | 101 | `compile_error`，一条 **Diagnostic** 带 `E0308`、级别 `error`、`src/main.rs:6:5` 与编译器原文 |
| `tests-all-green.cargo-test-no-run.jsonl` | `cargo test --no-run --message-format=json` | 0 | 编译通过：`build-finished success:true`，另有一条 `compiler-artifact`，没有 **Diagnostic** |
| `tests-all-green.cargo-test.txt` | `cargo test --offline -- --test-threads=1 __hidden_tests` | 0 | `passed`，两条 **Hidden Test** 名字与通过状态 |
| `tests-failed.cargo-test.txt` | `cargo test --offline -- --test-threads=1 __hidden_tests` | 101 | `test_failed`，指出 `__hidden_tests::doubles_negative_numbers`，并带 panic 文本 |

两份文本样例是**第 2 次调用**的 stdout：libtest 把测试行与 `---- <名字> stdout ----` panic 段写在 stdout。stderr 里是 cargo 的进度行（`Compiling` / `Finished` / `Running`），解析器不读它，所以没有存档。

`compile-error` 那份是**第 1 次调用**的 stdout：一行一个 JSON 事件，依次是 `compiler-message`（**Diagnostic**）、`failure-note`、`build-finished`。

`tests-all-green.cargo-test-no-run.jsonl` 是同一组源码在第 1 次调用里的 stdout，录它是为了让解析缝的「编译成功」这一半也有真输出兜着——只对着合成事件测，等于测我们自己的假设。

## 02b 造的 `test_error` 样例

真编译器吐不出「解析不了」这种东西，所以下面三份是**由真输出派生**的：内容取自上面那三份录制，
只做一件事——把它弄坏成真实事故会弄成的样子。它们存在的理由是「`test_error` 绝不能被猜成 `test_failed`」，
而那需要一份能让解析器失败的输入。

| 文件 | 怎么来的 | 02b 应该从中得到 |
|---|---|---|
| `tests-killed.cargo-test.txt` | `tests-all-green.cargo-test.txt` 的前三行（`head -3`），**砍掉汇总行**：测试进程在跑到一半时被 `SIGKILL` | `test_error`——没有 `test result:` 就不要猜还剩几条通过 |
| `tests-corrupt.cargo-test.txt` | `tests-all-green` 的第 4 行去掉行尾的 ` ok`（`awk` 去判定词），后面照样带汇总行 | `test_error`——半行不是任何一条 libtest 的行 |
| `compile-truncated.cargo-test-no-run.jsonl` | `compile-error` 的**第 1 行原样** + 第 2 行只留前 66 个字符（`cut -c1-66`）：一行 JSON 被切断的样子 | `test_error`——半截 JSON 不能当成一条 **Diagnostic** |

三份派生命令就在 `record.sh` 的第 5 段里，重录时一起重新派生，所以「怎么弄坏的」是可复跑的而不是手抄的。§6.3 的 256 KiB 上限是 02e 在执行器里施加的（验证在 `packages/executor/src/driver.test.ts` 的协议缝用例），这三份只演示**形状**（截断点在这里是第 2 行第 66 个字符，不是那个上限的真实位置）。

这三份不随工具链升级重录：它们是事故形状，不是工具链形状；真输出重录后派生结果自然跟着变。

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

版本钉在 ADR 0005 的那一个 stable 上；升级是一次显式动作（[`infra/executor-image/README.md`](../../infra/executor-image/README.md) 里写着步骤），届时这四份样例要重录，派生三份跟着重新派生。

## 重录

```sh
sh docs/setup/smoke-rust.sh      # 先确认镜像本身成立
sh fixtures/executor/record.sh   # 重录四份样例、重新派生三份事故形状，并当场核对形状
```

`record.sh` 会打印每一份的退出码，并把表里的声称变成断言：四份的退出码就是 **101 / 0 / 0 / 101**；编译失败样例带 `E0308`，且**primary span**（`"is_primary":true` 那个 span 对象，不是随便某个 span）在第 6 行第 5 列、rendered 里指向 `src/main.rs:6:5`；编译成功样例里有 `"success":true` 与 `compiler-artifact`；全绿样例里有 `test result: ok.`；失败样例里有 `test result: FAILED` 与 panic 段。断言不成立就非零退出——那说明工具链换了或样例漂移了，样例需要重看。

脚本从 stdin 把源码送进容器，**不挂宿主目录**（ADR 0009 的第二条代价：自用场景最现实的风险是自己写的 bug 删掉真实文件）。

## 这里故意没有的

- **真录的 `test_error` 样例**（解析不了的输出、进程被信号杀死）。真编译器吐不出来，上面「02b 造的 `test_error` 样例」那三份是由真输出派生的事故形状。
- **超时与字节上限的实测样例**。它们是行为、不是输出形状，放不进录制的夹具；复跑验证在 `packages/executor/src/driver.test.ts` 的 02e 用例里。`compile-truncated` 只演示「输出被切断」这个形状，不是 256 KiB 上限的实测，也不是超时。
- **依赖外部 crate 的样例**。本项目的**Exercise** 只用标准库（ADR 0006），离线、无依赖是常态，不该给解析器喂一个它永远不会遇到的形状。
