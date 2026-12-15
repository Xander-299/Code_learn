#!/bin/sh
# 录制 fixtures/executor/ 下的四份原始输出（工单 02a），并由真输出派生三份事故形状（工单 02b）。
#
# 为什么要有这个脚本：02b 的解析缝测试吃的是**真** cargo / libtest 输出，
# 所以这些样例必须能一条命令重新录出来，并当场核对它们确实长成了解析器要吃的那个形状；
# 否则它们只是一堆来路不明的文本。
#
# 用法（在 WSL 的 Ubuntu 里；镜像先按 infra/executor-image 构建好）：
#   sh fixtures/executor/record.sh
set -eu
cd "$(dirname "$0")"

IMG="${IMG:-code-learn/executor:rust1.83.0-node26.15.0}"
RUNTIME="${RUNTIME:-runc}"

# record() 把容器的退出码放这里，交给调用方断言（退出码本身是样例的一部分）。
LAST_EXIT=0

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

# ADR 0006 的 crate 形状：一个单文件 bin crate，Hidden Test 追加在 main.rs 末尾。
CARGO_TOML='[package]
name = "exercise"
version = "0.1.0"
edition = "2021"

[[bin]]
name = "exercise"
path = "src/main.rs"'

emit_script() {
  case_name=$1
  step=$2
  printf 'set -eu\nmkdir -p /work/proj/src\ncd /work/proj\n'
  printf "cat > Cargo.toml <<'TOML'\n%s\nTOML\n" "$CARGO_TOML"
  printf "cat > src/main.rs <<'RS'\n"
  cat "cases/$case_name/main.rs"
  printf 'RS\n'
  case "$step" in
    # 规格「编译与运行必须分两次调用」的两次调用。诊断只从第一次的 stdout 里取。
    no-run) printf 'cargo test --no-run --message-format=json\n' ;;
    tests) printf 'cargo test --offline -- --test-threads=1 __hidden_tests\n' ;;
    *) echo "未知阶段: $step" >&2; exit 2 ;;
  esac
}

# 脚本从 stdin 进容器，不挂宿主目录（ADR 0009 明令不把宿主机目录挂进 Execution Sandbox）。
# 退出码放进 LAST_EXIT 而不是 return：record 自己不返回非零，set -e 才不会在断言之前收工。
record() {
  case_name=$1
  step=$2
  out=$3
  # 退出码本身是样例的一部分（编译失败与测试失败都是 101），所以这里临时关掉 -e。
  set +e
  emit_script "$case_name" "$step" |
    docker run -i --rm --runtime="$RUNTIME" --network=none "$IMG" sh -s \
      >"$out" 2>/dev/null
  LAST_EXIT=$?
  set -e
  echo "    $case_name -> $out（退出码 $LAST_EXIT）"
}

echo "=== 录制工具链 ==="
docker run --rm --runtime="$RUNTIME" --network=none "$IMG" sh -c 'rustc --version; cargo --version; node --version'

# 下面每处的断言都以 fixtures/executor/README.md「四份样例」表为准：
# 退出码 101 / 0 / 0 / 101，编译失败那条的 primary span 是 src/main.rs:6:5。
#
# 「primary span」不能只用 `grep '"line_start":6'` 断言：一份 E0308 里通常不止一个 span
# （fn 签名那一处也在），字面写法即使把错行往下挪一行仍然为真，红不了。所以这里锚住
# `"is_primary":true` 那个 span 对象本身（键是字母序：line_end 在 line_start 前、
# column 对在 is_primary 前），再核一遍 rendered 里人读的那个位置。
echo "=== 1. 编译失败 ==="
record compile-error no-run compile-error.cargo-test-no-run.jsonl
[ "$LAST_EXIT" -eq 101 ] ||
  fail "编译失败样例的退出码不是 101：$LAST_EXIT（README 的表里写的是 101）"
grep -q '"E0308"' compile-error.cargo-test-no-run.jsonl ||
  fail "录下来的 JSON 里没有 E0308"
grep -Eq '"is_primary":true[^}]*"line_end":6,"line_start":6' compile-error.cargo-test-no-run.jsonl ||
  fail "编译失败样例的 primary span 不在第 6 行（README 的表里写的是 src/main.rs:6:5）"
grep -Eq '"column_end":[0-9]+,"column_start":5[^}]*"is_primary":true' compile-error.cargo-test-no-run.jsonl ||
  fail "编译失败样例的 primary span 不在第 5 列（README 的表里写的是 src/main.rs:6:5）"
grep -q 'src/main.rs:6:5' compile-error.cargo-test-no-run.jsonl ||
  fail "编译失败样例的 rendered 里没有 src/main.rs:6:5（编译器原文指向的位置变了）"
echo "ok：退出码 101，JSON 流里有 E0308，primary span 是 6:5"

echo "=== 2. 测试全绿 ==="
record tests-all-green tests tests-all-green.cargo-test.txt
[ "$LAST_EXIT" -eq 0 ] ||
  fail "全绿样例的退出码不是 0：$LAST_EXIT（README 的表里写的是 0）"
grep -q 'test result: ok\.' tests-all-green.cargo-test.txt ||
  fail "全绿样例里没有 test result: ok"
echo "ok：退出码 0，test result: ok"

echo "=== 3. 测试失败 ==="
record tests-failed tests tests-failed.cargo-test.txt
[ "$LAST_EXIT" -eq 101 ] ||
  fail "失败样例的退出码不是 101：$LAST_EXIT（README 的表里写的是 101）"
grep -q 'test result: FAILED' tests-failed.cargo-test.txt ||
  fail "失败样例里没有 test result: FAILED"
grep -q -- '---- __hidden_tests::doubles_negative_numbers stdout ----' tests-failed.cargo-test.txt ||
  fail "失败样例里没有失败测试的 panic 段"
echo "ok：退出码 101，test result: FAILED，且带 panic 段"

echo "=== 4. 编译成功（全绿那组源码的编译阶段） ==="
# 02b 的编译解析器要一条「编译成功」的真 JSON 流：`ok` 分支只对着合成事件测过，
# 真输出里到底有哪些事件（`compiler-artifact` 在不在、字段长什么样）没人知道。
record tests-all-green no-run tests-all-green.cargo-test-no-run.jsonl
[ "$LAST_EXIT" -eq 0 ] ||
  fail "编译成功样例的退出码不是 0：$LAST_EXIT（README 的表里写的是 0）"
grep -q '"success":true' tests-all-green.cargo-test-no-run.jsonl ||
  fail "编译成功样例里没有 build-finished success:true"
grep -q '"reason":"compiler-artifact"' tests-all-green.cargo-test-no-run.jsonl ||
  fail "编译成功样例里没有 compiler-artifact 事件（成功编译的形状与预期不同）"
echo "ok：退出码 0，build-finished success:true，带 compiler-artifact"

echo "=== 5. 由真输出派生三份事故形状（不是真录制，见 README 那一节） ==="
# 为什么要派生而不是再录一遍：这三份要的是「解析不了」，真编译器吐不出来。派生保证
# 内容来自真输出、且截断点可复现，而不是手抄一段看起来像的文本。
head -3 tests-all-green.cargo-test.txt >tests-killed.cargo-test.txt
awk 'NR == 4 { sub(/ ok$/, "") } { print }' tests-all-green.cargo-test.txt >tests-corrupt.cargo-test.txt
head -1 compile-error.cargo-test-no-run.jsonl >compile-truncated.cargo-test-no-run.jsonl
sed -n '2p' compile-error.cargo-test-no-run.jsonl | cut -c1-66 >>compile-truncated.cargo-test-no-run.jsonl
echo "ok：tests-killed（缺汇总行）、tests-corrupt（半行）、compile-truncated（半截 JSON）"

echo "=== 录完了 ==="
wc -l *.jsonl *.txt
