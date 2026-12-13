#!/bin/sh
# 执行器开工前提的冒烟验证：确认「gVisor + 真实 rustc」这条链在本机成立。
# 用法（在 WSL 的 Ubuntu 里）：sh /mnt/d/.../docs/setup/smoke-rust.sh
set -eu

IMG="${IMG:-rust:1.83-slim-bookworm}"
RUNTIME="${RUNTIME:-runsc}"

echo "=== 1. gVisor 里的 rustc 版本 ==="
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

echo "=== 4. 隔离确认：容器内应看不到网络、且是 gVisor 的沙箱 ==="
docker run --rm --runtime="$RUNTIME" --network=none "$IMG" sh -c 'ip addr 2>/dev/null || echo "no ip tool"; cat /proc/self/status | grep -E "^CapEff" || true'

echo "=== 冒烟通过 ==="
