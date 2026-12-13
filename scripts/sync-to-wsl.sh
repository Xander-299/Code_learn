#!/bin/sh
# 把 Windows 侧的工作副本同步到 WSL 原生文件系统，然后就在那边跑命令。
#
# 为什么需要这个脚本：仓库在 /mnt/d（9p 挂载），实测比原生文件系统慢约 26 倍，
# 而且会让测试**间歇性**超时失败。所以编辑留在 Windows（那边工具顺手），
# 运行挪到 WSL 原生盘（那边快且不抖）。
#
# 用法（在 WSL 里）：
#   sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh
#   cd /home/panda/code-learn && pnpm test
set -eu

SRC="${SRC:-/mnt/d/VSCODE/AI_Project/Rust_Teaching}"
DST="${DST:-/home/panda/code-learn}"

if [ ! -d "$SRC" ]; then
  echo "源目录不存在: $SRC" >&2
  exit 1
fi

mkdir -p "$DST"

# 保留 .git（让两边历史一致，git status 才不会全是脏文件），
# 但跳过 node_modules 与构建产物：它们在目标侧已经装好，重传既慢又容易踩 9p 的坑。
tar -C "$SRC" \
  --exclude='./node_modules' \
  --exclude='*/node_modules' \
  --exclude='./dist' \
  --exclude='*/dist' \
  --exclude='./.obsidian' \
  --exclude='*/.obsidian' \
  -cf - . | tar -C "$DST" -xf -

echo "已同步: $SRC -> $DST"
echo "目标侧状态:"
git -C "$DST" status --short --branch || true
