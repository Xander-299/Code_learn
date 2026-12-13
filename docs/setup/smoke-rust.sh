#!/bin/sh
# 执行器开工前提的冒烟验证：确认「隔离容器 + 真实 rustc」这条链在本机成立。
#
# 用法（在 WSL 的 Ubuntu 里）：
#   sh docs/setup/smoke-rust.sh                  # 默认用 runc（ADR 0009 的 local 档）
#   RUNTIME=runsc sh docs/setup/smoke-rust.sh    # 只有在你临时注册了 gVisor 时才有意义
set -eu

IMG="${IMG:-rust:1.83-slim-bookworm}"
RUNTIME="${RUNTIME:-runc}"

echo "=== 1. 运行时 $RUNTIME 里的 rustc 版本 ==="
docker run --rm --runtime="$RUNTIME" --network=none "$IMG" rustc --version

echo "=== 2. 编译并运行一个程序（含耗时） ==="
docker run --rm --runtime="$RUNTIME" --network=none "$IMG" bash -c '
set -eu
mkdir -p /tmp/w && cd /tmp/w
cat > main.rs <<EOF
fn main() {
    println!("ok");
}
EOF
t0=$(date +%s%N)
rustc main.rs -o prog
t1=$(date +%s%N)
echo "cold compile: $(( (t1 - t0) / 1000000 )) ms"
./prog
'

echo "=== 3. 同一容器内连编两次（看第二次是否更快） ==="
docker run --rm --runtime="$RUNTIME" --network=none "$IMG" bash -c '
set -eu
mkdir -p /tmp/w && cd /tmp/w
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
'

echo "=== 4. 隔离确认：容器内应看不到网络工具，且能力已被裁剪 ==="
docker run --rm --runtime="$RUNTIME" --network=none "$IMG" sh -c 'ip addr 2>/dev/null || echo "no ip tool"; grep -E "^CapEff" /proc/self/status || true'

echo "=== 冒烟通过（runtime=$RUNTIME） ==="
