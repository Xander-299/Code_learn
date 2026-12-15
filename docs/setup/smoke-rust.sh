#!/bin/sh
# 工具链镜像的自证：镜像构建、钉死的版本、非 root、断网编译运行、同一容器连编两次、
# 断网跑完规格的那两次 cargo 调用。
#
# 一条命令，退出码 0 即工单 02a 的每一条验收都成立；哪一条不成立就非零退出并指出是哪一条。
#
# 用法（在 WSL 的 Ubuntu 原生盘里；在 /mnt/d 上会被第 2 段拦下——9p 挂载慢约 26 倍）：
#   sh docs/setup/smoke-rust.sh                  # 默认 runc（ADR 0009 的 local 档）
#   RUNTIME=runsc sh docs/setup/smoke-rust.sh    # 只有在你临时注册了 gVisor 时才有意义
set -eu

# 相对路径按仓库根解析，从哪一层目录调用都成立。
cd "$(dirname "$0")/../.."

IMG="${IMG:-code-learn/executor:rust1.83.0-node26.15.0}"
RUNTIME="${RUNTIME:-runc}"
# DOCKERFILE 与下面的 EXPECT_* 不给环境变量覆盖：能覆盖就能把 DOCKERFILE 指到别处、
# 或把 EXPECT_* 调成镜像里实际的值，等于跳过「钉死版本」这条断言。
DOCKERFILE="infra/executor-image/Dockerfile"
# 钉死的值：改这两个数就是一次显式升级，见 infra/executor-image/README.md。
EXPECT_RUSTC="1.83.0"
EXPECT_NODE="v26.15.0"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

# 冒烟容器一律断网启动：既不依赖网络，也顺手证明「断网也能干活」。
run() {
  docker run --rm --runtime="$RUNTIME" --network=none "$IMG" "$@"
}

echo "=== 1. 版本钉在文件里，不跟随 latest ==="
grep -E '^(FROM rust:|COPY --from=node:)' "$DOCKERFILE" ||
  fail "第 1 段：在 $DOCKERFILE 里找不到 rust/node 的基础镜像行"
grep -Eq '^FROM rust:1\.83' "$DOCKERFILE" ||
  fail "第 1 段：rust 基础镜像没有钉到 1.83（期望 FROM rust:1.83...）"
grep -Eq '^COPY --from=node:[0-9]+\.[0-9]+\.[0-9]+' "$DOCKERFILE" ||
  fail "第 1 段：node 基础镜像没有钉全 semver（期望 node:<数字>.<数字>.<数字>...）"
case "$IMG" in
  *"rust${EXPECT_RUSTC}"*) ;;
  *) fail "第 1 段：镜像 tag 里的 rust 版本不是钉死的 $EXPECT_RUSTC：$IMG" ;;
esac
case "$IMG" in
  *"node${EXPECT_NODE#v}"*) ;;
  *) fail "第 1 段：镜像 tag 里的 node 版本不是钉死的 $EXPECT_NODE：$IMG" ;;
esac

echo "=== 2. 在 WSL 原生盘上构建镜像（context: $(dirname "$DOCKERFILE")） ==="
# AGENTS.md：不要在 /mnt/d 上构建（9p 挂载实测慢约 26 倍，还会让测试间歇性超时）。
# 上面那句 cd 会落到仓库根，所以从 /mnt/d 调用时这里就是 /mnt/d。
case "$(pwd -P)" in
  /mnt/*)
    fail "第 2 段：在 9p 挂载（$(pwd -P)）上构建会慢约 26 倍，先同步到 WSL 原生盘：sh scripts/sync-to-wsl.sh"
    ;;
esac
docker build -t "$IMG" "$(dirname "$DOCKERFILE")" || fail "第 2 段：镜像构建失败（看上面的构建输出）"
docker image inspect "$IMG" --format '镜像: {{.RepoTags}} 大小: {{.Size}} 字节'

echo "=== 3. 工具链版本 ==="
# 赋值里的失败会被 set -e 静默吃掉，所以四处都接一个 fail，让「第 3 段」出现在报错里。
got_rustc=$(run rustc --version) ||
  fail "第 3 段：容器里取不到 rustc --version（镜像没构建成功，或镜像里没有 rustc）"
case "$got_rustc" in
  "rustc $EXPECT_RUSTC"*) ;;
  *) fail "第 3 段：rustc 不是钉死的 $EXPECT_RUSTC：$got_rustc" ;;
esac
got_node=$(run node --version) ||
  fail "第 3 段：容器里取不到 node --version（镜像里没拷进 node）"
[ "$got_node" = "$EXPECT_NODE" ] || fail "第 3 段：node 不是钉死的 $EXPECT_NODE：$got_node"
got_js=$(run node -e 'console.log("node can run a script")') ||
  fail "第 3 段：容器里的 node 起不来（跑不了脚本）"
[ "$got_js" = "node can run a script" ] || fail "第 3 段：node 跑得起 --version 但跑不起脚本：$got_js"
echo "rustc: $got_rustc"
echo "node:  $got_node（$got_js）"

echo "=== 4. 非 root 运行，构建目录 /work 对该用户可写 ==="
identity=$(run sh -c 'echo "$(id -u) $(id -un) $(id -gn)"') ||
  fail "第 4 段：容器里取不到 uid/用户/组（镜像起不来？）"
uid=${identity%% *}
[ "$uid" != "0" ] || fail "第 4 段：容器以 root 跑起来了（uid=0）"
run sh -c 'set -eu; test -w /work; touch /work/.smoke && rm /work/.smoke' ||
  fail "第 4 段：/work 对非 root 用户不可写"
echo "uid/用户/组: $identity"
echo "/work: $(run sh -c 'ls -ld /work')，可写 ✓"

echo "=== 5. 断网状态下编译并运行一个 Rust 程序 ==="
out=$(run sh -c '
set -eu
mkdir -p /work/smoke && cd /work/smoke
cat > main.rs <<EOF
fn main() {
    println!("ok");
}
EOF
rustc main.rs -o prog
./prog
') || fail "第 5 段：断网编译或运行失败（见上面的输出）"
[ "$out" = "ok" ] || fail "第 5 段：断网编译运行的输出不对：$out"
echo "程序输出: $out（网络: none）"

echo "=== 6. 同一容器内连编两次（只证明同一容器内能连编；跨 Run 保留属工单 02f） ==="
twice=$(run sh -c '
set -eu
mkdir -p /work/incremental && cd /work/incremental
cat > main.rs <<EOF
fn main() {
    println!("ok");
}
EOF
for i in 1 2; do
  t0=$(date +%s%N)
  rustc main.rs -o prog
  t1=$(date +%s%N)
  echo "compile #$i: $(( (t1 - t0) / 1000000 )) ms"
done
./prog
') || fail "第 6 段：同一容器内连编两次失败"
echo "$twice" | grep -Eq '^compile #2:' || fail "第 6 段：第二次编译没有跑起来"
echo "$twice"

echo "=== 7. 断网跑规格的那两次 cargo 调用（先 --no-run 编译，再 --offline 跑测试） ==="
# 规格「编译与运行必须分两次调用」：这两条是 02b–02f 都要踩的路，所以必须由自证命令兜着，
# 而不是只由 fixtures/executor/record.sh 兜着。判据：两次调用退出码都是 0、JSON 流里有
# build-finished 的 success:true、第 2 次调用真的跑到了 libtest。
# CARGO_HOME 沿用基础镜像的 /usr/local/cargo，这里顺手把它的可写性打出来（不当作断言）。
cargo_out=$(run sh -c '
set -eu
mkdir -p /work/cargo/src && cd /work/cargo
cat > Cargo.toml <<EOF
[package]
name = "exercise"
version = "0.1.0"
edition = "2021"

[[bin]]
name = "exercise"
path = "src/main.rs"
EOF
cat > src/main.rs <<EOF
fn main() {
    println!("ok");
}
EOF
home="${CARGO_HOME:-/usr/local/cargo}"
if [ -w "$home" ]; then
  echo "CARGO_HOME: $home（可写）"
else
  echo "CARGO_HOME: $home（只读）"
fi
set +e
cargo test --no-run --message-format=json > compile.json
compile_code=$?
cargo test --offline -- --test-threads=1 __hidden_tests > run.txt
run_code=$?
set -e
echo "compile exit: $compile_code"
echo "run exit: $run_code"
cat run.txt
[ "$compile_code" -eq 0 ] || exit 1
[ "$run_code" -eq 0 ] || exit 1
grep -q "\"success\":true" compile.json
') || fail "第 7 段：断网下 cargo 的两次调用没过（退出码非 0，或 JSON 流里没有 build-finished 的 success:true）"

echo "$cargo_out" | grep -Eq '^compile exit: 0$' ||
  fail "第 7 段：cargo test --no-run --message-format=json 的退出码不是 0（见上面的输出）"
echo "$cargo_out" | grep -Eq '^run exit: 0$' ||
  fail "第 7 段：cargo test --offline -- --test-threads=1 的退出码不是 0（见上面的输出）"
echo "$cargo_out" | grep -q 'running 0 tests' ||
  fail "第 7 段：第 2 次调用没跑到 libtest（输出里没有 running 0 tests）"
echo "$cargo_out" | grep -E '^(CARGO_HOME|compile exit|run exit):'

echo "=== 8. 隔离现状（仅供参考，不是断言；上限与加固的证明在 packages/executor/src/driver.test.ts，工单 02e） ==="
# 这一段不是断言，但容器起不来的话同样不能静默退出——头注释承诺「指出是哪一条」。
isolation=$(run sh -c 'ip addr 2>/dev/null || echo "no ip tool"; grep -E "^CapEff" /proc/self/status || true') ||
  fail "第 8 段：隔离现状那一段取不到输出（容器起不来？见上面的输出）"
echo "$isolation"

echo "=== 自证通过（image=$IMG, runtime=$RUNTIME） ==="
