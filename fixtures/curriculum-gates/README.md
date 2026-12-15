# 题库门禁违规语料

这些是**人工编写的最小违规语料**，不是工具链录制输出。每个目录是一份能独立交给门禁的题库根目录；它故意违反一条门禁，用来证明该门禁确实会变红。`cases.json` 记录每个样本期望出现的失败项（Exercise、具体条目与消息片段）。

| 目录 | 门禁 | 故意违规之处 |
|---|---|---|
| `g1-orphan/` | G1 | 索引引用了不存在的 `missing-01`；`chapters/basics/orphan-01.md` 没有被 `index.yaml` 引用 |
| `g2-reference-fails/` | G2 | Reference Solution 的 `add` 返回 `a + b + 1`，通不过自己的 Hidden Test |
| `g3-judge-mismatch/` | G3 | 一道 `judge: compile` 带着 `--tests--` 与 `--labels--`；另一道 `judge: compile` 只带 `--labels--`；一道 `judge: tests` 缺少 `--labels--` |
| `g4-label-mismatch/` | G4 | 一条 `#[test]` 没有 Test Label；一条 Test Label 指向不存在的 `#[test]` |
| `g5-empty-hint/` | G5 | 第一条 Hint 是空列表项 |
| `g6-starting-code-solved/` | G6 | 一份 Starting Code 原样抄了 Reference Solution 的正文；一份改名并改空白后抄了正文；另一份 Starting Code 已经能通过判定 |
| `g7-reference-quality/` | G7 | 一份 Reference Solution 未通过 `cargo fmt --check`；另一份触发 `cargo clippy -- -D warnings` |

## 工具链

执行类门禁（G2 / G6 / G7）只使用锁定镜像
`code-learn/executor:rust1.83.0-node26.15.0`（`rustc 1.83.0`，见
`infra/executor-image/README.md`）与 `runc`。静态门禁只读 Markdown 与 YAML，不调用宿主上的
Rust 工具链。

## 怎么运行

在 WSL 原生盘同步并跑全量测试：

```sh
wsl -d Ubuntu -e sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh
wsl -d Ubuntu -e sh -lc 'cd /home/panda/code-learn && pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.test.ts src/curriculum/gates.integration.test.ts'
```

`src/curriculum/gates.test.ts` 逐条读取 `cases.json`，对静态门禁断言目标门禁变红；执行类
门禁由 `src/curriculum/gates.integration.test.ts` 在真实锁定镜像里逐条复现。也可以把单个
样本交给完整命令观察输出：

```sh
pnpm --filter @code-learn/server verify:curriculum -- --root ../../fixtures/curriculum-gates/g1-orphan
```

## 重录

不需要重录：语料是手写输入，期望结果在 `cases.json`。若门禁规则或锁定镜像升级，修改语料与
期望时必须在同一改动里重新跑上面的测试，确认每个样本仍能让对应门禁变红。
