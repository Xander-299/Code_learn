# 规格：Rust 练习场

这份文档把 `GLOSSARY.md` 与 `docs/adr/` 里的决策收敛成一份能照着写代码的东西。**术语以小写粗体标注的词为准，含义都定义在 [GLOSSARY.md](../GLOSSARY.md)**；本文不重新定义它们。

凡是本文与 ADR 冲突，以 ADR 为准——ADR 记录的是「为什么」，本文记录的是「是什么」。

---

## 1. 目标与非目标

**目标**：一个让**已经会编程**的**开发者**通过动手写代码来学 Rust 的网站。核心循环是：读一个**Exercise** 的目标 → 改代码 → 点运行 → 看**Feedback** → 再改。

**非目标**（首版明确不做，且原因已知）：

| 不做 | 原因 |
|---|---|
| 账号注册与云端进度 | 会拉长一到两倍时间线，且与「学员能不能学会」这个假设无关。进度先在浏览器本地 |
| 多语言 | Rust 是这门生意里最难的一块，先把它打通。模型留了 `language` 字段 |
| LLM 教练 | 它依赖前两项已产出的结构化信息，顺序反了会做出一个「什么都夸你」的机器人 |
| 逐行执行可视化 | 成本极高（每门语言要写探针），且替代不了真实编译器的反馈 |
| 长篇讲解 | 讲解由**目标**与**Hint**承担。受众是会写代码的人 |
| 后台 CMS | 题库就是仓库（[ADR 0004](./adr/0004-curriculum-is-the-repository.md)） |
| 输出比对式判定 | 只判定**注入测试**（[ADR 0006](./adr/0006-single-file-bin-crate-with-injected-tests.md)） |

---

## 2. 核心循环的时序

```
浏览器                    Node 后端                    gVisor worker
   │  POST /api/run           │                              │
   ├─────────────────────────>│                              │
   │                          │  注入测试、转发代码           │
   │                          ├─────────────────────────────>│
   │                          │                              │  cargo test __hidden_tests
   │                          │         Feedback             │  （30s 上限，超时即杀）
   │                          │<─────────────────────────────┤
   │        Feedback          │                              │
   │<─────────────────────────┤                              │
```

**同步接口**，单次最长 30 秒（[ADR 0008](#) 未编号的决策见 §9）。浏览器在这段时间内只等一个响应。

---

## 3. 题库格式

### 3.1 目录

```
curriculum/
└── zh/
    ├── index.yaml
    └── chapters/
        └── basics/
            ├── basics-01.md
            └── basics-02.md
```

文件名只用 ASCII（`<exercise-id>.md`），**顺序与分组不在文件名里**，由 `index.yaml` 定义。
题库文件只认 `chapters/` 下的 `.md`（递归）；`index.yaml` 与 `chapters/` 之外的文件不参与加载。

### 3.2 索引

```yaml
chapters:
  - id: basics
    title: 变量与类型
    exercises: [basics-01, basics-02, basics-03]
  - id: ownership
    title: 所有权与借用
    exercises: [ownership-01, ownership-02]
```

规则：

- `exercises` 是**数组，数组顺序即学习顺序**。
- 章节顺序即 `chapters` 数组顺序。
- **每个** `id` 必须在磁盘上恰好有一个对应文件，每个文件必须被恰好引用一次（门禁 G1）。
- **Chapter 没有解锁规则**：顺序只表达推荐顺序。

### 3.3 一个 Exercise 文件

```md
---
id: basics-01
title: 数单词
language: rust
judge: tests
---

# --goal--

实现 `count_words`，返回 `text` 中按空白切分出的单词个数。

注意 `"  a   b "` 应该返回 2，而不是 5。

# --starting-code--

```rust
fn main() {
    println!("{}", count_words("hello rust world"));
}

// TODO: 让它编译并通过测试
fn count_words(text: &str) -> usize {
    0
}
```

# --tests--

```rust
#[test]
fn counts_three_words() {
    assert_eq!(count_words("hello rust world"), 3);
}

#[test]
fn collapses_runs_of_whitespace() {
    assert_eq!(count_words("  a   b "), 2);
}
```

# --labels--

```yaml
counts_three_words: 三个单词按空白切开，应返回 3
collapses_runs_of_whitespace: 多个连续空格只算一个分隔，首尾空白不算单词
```

# --hints--

- `str::split_whitespace` 已经替你把连续空白和首尾空白处理好了。
- 如果先 `chars()` 再手写状态机，会错过这一节的重点。

# --solution--

```rust
fn main() {
    println!("{}", count_words("hello rust world"));
}

fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}
```


### 3.4 字段规则

| 字段 | 规则 |
|---|---|
| `id` | 全局唯一，等于文件名去掉 `.md` |
| `title` | 人读标题，会显示在章节导航里 |
| `language` | 首版恒为 `rust`；它是未来多语言的落点，不是装饰 |
| `judge` | `tests` 或 `compile`。前者需要 `--tests--` 与 `--labels--`；后者两者都不许出现 |
| `--goal--` | Markdown，**不超过 200 字**。它承担讲解职责，必须说清「做什么」和「边界情况」 |
| `--starting-code--` | 单个 Rust 文件，必须含 `fn main()`，必须以 `// TODO` 标注待改处 |
| `--tests--` | 仅 `judge: tests`。一个或多个 `#[test]`，会被注入到学员代码**末尾之后**，学员看不到 |
| `--labels--` | 仅 `judge: tests`。YAML 映射：测试函数名 → **Test Label**，与 `--tests--` 双向一一对应 |
| `--hints--` | Markdown 列表，0–3 条。**每条非空**；不出现可直接抄的完整答案 |
| `--solution--` | 即 **Reference Solution**。它同时是学员通过后看到的 **Sample Solution**（文案上标注「这只是其中一种写法」） |

---

## 4. 门禁（CI）

一条命令：`pnpm verify:curriculum`。七条断言，任何一条失败即红：

| # | 断言 |
|---|---|
| **G1** | 索引与磁盘**双向**一致：无孤儿文件，无指向不存在文件的条目，无重复引用 |
| **G2** | 每个 **Reference Solution** 通过它自己的判定：`tests` 型全绿，`compile` 型编译通过（在锁定版本的沙箱镜像里跑） |
| **G3** | 判定方式声明与文件内容**双向**匹配：`judge: tests` ⇔ 有 `--tests--` 与 `--labels--`；`judge: compile` ⇔ 两者皆无 |
| **G4** | 每个 `#[test]` 都有 **Test Label**，每条 Test Label 都指向存在的测试 |
| **G5** | 每条 **Hint** 非空 |
| **G6** | `--starting-code--` 处于**未解**状态：Reference Solution 的正文不得出现在起始代码里，且起始代码必须**不能**通过判定 |
| **G7** | Reference Solution 通过 `cargo clippy -- -D warnings` 与 `cargo fmt --check` |

G2 和 G6 是这套门禁真正治病的两条：没有它们，你改了测试忘了改参考解、或某题从第一天就无解，而这类错误**只有在学员面前才暴露**。

---

## 5. Run 协议

### 5.1 请求

```http
POST /api/run
Content-Type: application/json
```

```json
{
  "exerciseId": "basics-01",
  "code": "fn main() { … }",
  "learnerId": "1f0c…-uuid-from-localstorage"
}
```

约束：`code` ≤ 64 KiB；`learnerId` 由前端生成并持久化，服务端**只用于限流与缓存归属**，不建用户表。
`exerciseId` 必须在题库中存在；不存在时返回 HTTP 404 `{ "error": "exercise_not_found" }`，不调用执行器。

### 5.2 响应

```json
{
  "runId": "8d2f…",
  "status": "test_failed",
  "diagnostics": [
    {
      "level": "error",
      "code": "E0308",
      "message": "mismatched types",
      "rendered": "error[E0308]: mismatched types\n --> src/main.rs:6:5\n …",
      "spans": [{ "lineStart": 6, "columnStart": 5, "lineEnd": 6, "columnEnd": 24 }]
    }
  ],
  "stdout": "",
  "stderr": "",
  "tests": [
    { "name": "counts_three_words", "label": "三个单词按空白切开，应返回 3", "status": "passed" },
    { "name": "collapses_runs_of_whitespace", "label": "多个连续空格只算一个分隔，首尾空白不算单词", "status": "failed", "panic": "assertion `left == right` failed\n  left: 3\n right: 2" }
  ],
  "truncated": { "stdout": false, "stderr": false },
  "durationMs": 812,
  "toolchain": "rustc 1.83.0"
}
```

`status` 取值与含义：

| status | 何时 | 学员看到什么 |
|---|---|---|
| `passed` | 全部测试通过 | 「通过」+ **Sample Solution**（响应里附带 `sampleSolution` 字段） |
| `compile_error` | 编译失败 | `diagnostics` 的 `rendered` 原文，可点行号跳编辑器 |
| `test_failed` | 编译通过、有测试失败 | 失败测试的 **Test Label** 与 panic 文本 |
| `test_error` | 编译通过、测试进程崩溃或无法解析输出 | 「运行环境出错，这不是你的问题」 |
| `timeout` | 撞上编译或运行上限 | 「超过 30 秒上限」+ 建议检查是否有无限循环或死锁 |
| `quota` | 触发限流 | 「稍后再试」 |

**`test_error` 必须与 `test_failed` 严格分开**：前者是我们的 bug，后者是学员的问题。把它们混成一种状态，学员会为自己的正确代码道歉。

**`judge: tests` 的诊断不得泄露注入的 Hidden Test**：服务端只保留所有 span 以及 `rendered` 中出现的 `src/main.rs` 行号都落在学员源码行数之内的 Diagnostic（没有位置引用的构建级诊断可以保留）。只指向注入模块的编译失败仍是 `compile_error`，不冒充平台错误；过滤后没有可见 Diagnostic 时，反馈面板给出通用提示，请学员对照 Goal 检查函数名、参数与返回类型，不展示隐藏测试内容。`judge: compile` 不注入测试，不做这项过滤。

**Sample Solution 只通过响应附带，不设单独端点**——「通过了」这个事实由服务端在一次 Run 里刚刚亲自判定过，不需要额外的自证或存储。

### 5.3 其余端点

| 端点 | 用途 |
|---|---|
| `GET /api/curriculum` | 章节与题目列表（id、title、章节归属）。不含测试与解答 |
| `GET /api/exercises/:id` | `goal`、`startingCode`、`hints`。不含 `tests`、`labels`（labels 只随 `Feedback` 出现）、`solution` |

`GET /api/curriculum` 的响应：

```json
{
  "chapters": [
    {
      "id": "basics",
      "title": "变量与类型",
      "exercises": [
        { "id": "basics-01", "title": "数单词" },
        { "id": "basics-02", "title": "温度转换" }
      ]
    }
  ]
}
```

`GET /api/exercises/:id` 的响应（除 `goal`、`startingCode`、`hints` 外还带 `id`、`title`、`language`、`judge` 这些元数据；绝不带 `tests`、`labels`、`solution`）：

```json
{
  "id": "basics-01",
  "title": "数单词",
  "language": "rust",
  "judge": "tests",
  "goal": "…",
  "startingCode": "fn main() { … }",
  "hints": ["…"]
}
```

`GET /api/exercises/:id` 遇到不存在的 id 返回 HTTP 404 `{ "error": "exercise_not_found" }`。

**`--tests--`、`--labels--`、`--solution--` 永不出现在任何 GET 响应里**——这是 freeCodeCamp 那条「隐藏测试随页面发给学员」的反面做法。

---

## 6. 执行器

一个 Node 进程，spawn 一个 gVisor 容器并通过 **JSON Lines over stdin/stdout** 通信。它不监听网络端口。

### 6.1 生命周期

- **每个 `learnerId` 一个 worker**，不是每次 Run 一个。空闲 60 秒回收（可调）。
- Run 之间**重置的是源码，不是磁盘**：重写 `src/main.rs`（学员代码 + 追加的测试模块），`target/` 保留。
- 保留 `target/` 的理由：它是增量编译状态，也是「连点三次运行」变快的原因。因为 worker 是**每学员**一个，保留的产物只属于该学员自己，不构成跨租户泄漏。
- 回收策略是参数，不是常量：60 秒省内存但丢缓存，调大省缓存但吃内存。先给 60，有真实数据再动。

### 6.2 一次 Run 的内部动作

1. 在 worker 的工作目录里写 `Cargo.toml`（固定内容，无依赖）与 `src/main.rs`。
2. `judge: tests`：把 `--tests--` 包进 `mod __hidden_tests { use super::*; … }`，**追加到 `src/main.rs` 末尾**。学员代码的行号因此完全不变。`judge: compile`：不注入任何测试（请求里的 `tests` 为 `null`）。
3. `judge: tests`：先跑 `cargo test --no-run --message-format=json` 只做编译，诊断从这个调用的 JSON 流里取；编译成功后再跑 `cargo test --offline -- --test-threads=1 --show-output __hidden_tests`，只跑我们那个模块——学员自己写的 `#[test]` 不参与判定。`judge: compile`：只跑 `cargo build --message-format=json`（ADR 0008），编译成功即 `passed`，不进入运行阶段。
4. 编译与运行分两个预算（见下表）。超时先 `SIGTERM`，宽限后 `SIGKILL`。
5. 解析 `cargo` 的 `--message-format=json` 输出：结构化数据驱动 UI，同时保留每条的 `rendered` 字段作为原文视图。
6. 按测试函数名把结果与 **Test Label** 对上，返回 `Feedback`。

**学员标准输出的来源**：`judge: tests` 的运行阶段带 `--show-output`，解析器从 libtest 的 `successes:` / `failures:` 段取出测试执行期间学员代码 `println!` / `eprintln!` 的内容（libtest 捕获时合并为一路），按测试顺序写入 `Feedback.stdout`；测试行、cargo 进度行与 panic 壳都不进入 `stdout`。`fn main()` 不会被 `cargo test` 执行，`judge: compile` 不进入运行阶段，因此这两类代码里的 `println!` 不产生 `stdout`。

**学员大段输出仍不拖垮判定**：运行阶段 worker 按 libtest 结构收集 stdout，单条 stdout 的总保留量不超过 256 KiB（骨架最多 7/8，失败测试 panic 合计最多 1/16，学员段体最多 1/16）；一次 Run 最多接受 256 条 **Hidden Test**，且单条测试的全名（含模块前缀，按 UTF-8 字节）不超过 128 字节；超出规模按平台/题库错误处理。测试行、段标题、`successes:` / `failures:` 关闭行与名单、汇总行等骨架全保留；关闭行必须在段体结束后与测试行完全对应的名单及终止行一起确认，且候选关闭块本身也受字节预算约束；写在段体里的伪造已知测试名标题、关闭块、裸汇总行与段体外的伪造 `running N tests` 行不能消耗骨架预算、不能重置 panic 预算，汇总行只有直到流尾仍无更多非空内容才算真实；首次结果区开始后不再接受新的测试行。学员段体（`---- <名字> stdout ----` 中 panic 头之前的内容）超出段体预算只丢段体并置 `truncated.stdout: true`；失败测试的 panic 正文超限时保留 panic 头与已到正文并追加「已截断」标记。超出预算仍继续读流，所以无论多少条测试打印大段内容，都不会截掉后方测试的 panic 或汇总行。未结束的超长行也按字节切块，收集器缓冲有界。解析完成后，学员可见的 `Feedback.stdout` 再按 UTF-8 字节裁到 256 KiB 以内；判定仍来自完整骨架，不因学员打印超过可见上限落 `test_error`。

### 6.3 资源上限

| 项 | 编译阶段 | 运行阶段 |
|---|---|---|
| wall-clock | 30 s | 5 s |
| CPU | 20 s | 2 s |
| 内存 | 2 GiB | 512 MiB |
| pids | 512 | 512 |
| 网络 | 无 | 无 |
| 单流输出截断 | 256 KiB | 256 KiB |

`judge: compile` 的 `cargo build` 沿用同一组编译阶段预算（30 s 墙钟 / 20 s CPU / 2 GiB），没有运行阶段。

2 GiB 是编译阶段的下限，不是宽裕值：`rustc` 之后还要跑链接器，512 MiB 只够 hello-world。详见 [code-execution-substrates.md](./research/code-execution-substrates.md)。

### 6.4 加固不变量

以下每一条都不可协商（来源同上）：

- 无网络；`--cap-drop=ALL`；只读根文件系统，仅构建目录（`/work`）与 `/tmp` 可写且有配额。
- OOM 分数偏向杀沙箱而不是宿主。
- **harness 永远不通过可被学员控制的路径写文件**，写之前拒绝符号链接。Judge0 ≤ 1.13.0 的两个 CVSS 10.0 逃逸都出在这条路径上。

---

## 7. 前端

**React + Vite + CodeMirror 6**。三栏同屏：左（**目标** + 可折叠**Hint** + 章节导航）、中（编辑器）、右（**Feedback**）。

- **草稿**：每个 Exercise 一份，键 `draft:<exerciseId>`，存 localStorage。切换题目再切回来，代码还在。
- **进度**：键 `progress:<learnerId>`，值是 `{ exerciseId: 'passed' | 'attempted' }`。Learner 代码的 `compile_error` / `test_failed` / `timeout` 记 `attempted`，平台错误 `test_error` 与 `quota` 不改进度；`passed` 是完成态，不被之后的失败降级。它只是**上次结果的缓存**，不是权威状态——权威状态是「重跑一次」。UI 不因它做任何门禁。
- **编辑器**：单文件、500 行以内、Rust 语法高亮。不引入语言服务。
- **Sample Solution**：只在 `status: passed` 且响应带 `sampleSolution` 时在右栏展示，始终标注「这只是其中一种写法」；未通过的响应不带该字段，面板也不展示。
- **Feedback 渲染**：默认显示每条 diagnostic 的 `rendered` 原文，源码位置可点击跳编辑器并高亮；测试区按 Test Label 逐条列出，失败项展示期望值与实际值（来自 `left:` / `right:`）以及 panic 正文（不展示 harness 的 thread/注入模块外壳）；学员的 `stdout` 可见，只在非空时渲染「标准输出」区块，任一截断标记为真时提示这次 Run 的输出超过上限、反馈内容可能不完整（不声称学员打印了多少）；`eprintln!` 被 libtest 合并进 `Feedback.stdout`，`Feedback.stderr` 仍为空串，只有非空时才显示「标准错误」区块；六种状态各有明确标题与说明，平台错误与学员代码失败使用不同措辞与视觉语气，`timeout` 说明编译或运行超过时间上限并指出死循环或死锁的可能，`passed` 即使没有测试项也显示「通过」。

---

## 8. 部署

**单台 Linux 主机**，三个部件，**三个独立进程、两个独立系统用户**：

| 部件 | 用户 | 说明 |
|---|---|---|
| `web`（静态资源 + API） | `app` | 对外唯一入口 |
| `runner` | `runner` | 唯一把学员代码交给 **Execution Sandbox** 并启动编译器的进程，只与 `web` 通过 unix socket 通信 |
| 运行时 | — | `runsc` 已注册为容器 runtime；这是选单机而非托管平台的硬约束 |

`web` 是唯一对外的应用层入口；公网连接先经同一台主机上的 TLS 反向代理，代理只把它转到 loopback 上的 `web`（同一进程同源提供静态资源与 API）。`runner` 是唯一把这些代码送进 **Execution Sandbox** 并启动容器/编译器的进程；按 §5.1，`web` 仍会接收并转发 Run 请求里的 `code`，但它没有 Docker、编译执行路径或执行器权限。

反向代理的读超时**必须大于 30 秒**，否则请求会先被代理掐断，学员看到无法解释的失败。

前端与服务端同源部署；限流按 `learnerId` 每分钟 10 次，超出**排队而非拒绝**。

---

## 9. 里程碑

顺序按「最危险的东西先做」，不按「最容易看见的」。

| # | 内容 | 完成判据 |
|---|---|---|
| **M1** | 执行器：镜像 + gVisor + worker JSON-lines | 手工喂一段代码，返回一份完整 `Feedback`；记录**冷编译**与**热编译**的真实耗时 |
| **M2** | 题库骨架：`index.yaml` + 3 道题 + `verify:curriculum` 七条门禁 | 门禁全绿，且**故意改坏一条**能让它变红（否则门禁是装饰） |
| **M3** | API + 前端三栏 | 浏览器里完整跑通一道题：改、跑、看到诊断、看到测试失败、改对、看到 Sample Solution |
| **M4** | 补到 30 道题 / 6 章 | 门禁全绿；每道题的种子代码都必须编译失败或测试失败 |
| **M5** | 打磨：限流、超时、截断、`test_error` 分类、错误的边界情况 | 一个恶意提交（fork 炸弹、死循环、巨量输出）不会伤害服务 |

M1 的耗时数字决定 M5 的容量结论——如果热编译是 1 秒，单 worker 就够一个小圈子用；如果热编译也是 3 秒，你需要先解决缓存再谈容量。

---

## 10. 决策索引

| 决策 | 记录 |
|---|---|
| 只教 Rust，模型按多语言设计 | [ADR 0001](./adr/0001-rust-first-multi-language-model.md) |
| 服务端跑真实 `rustc`/`cargo` | [ADR 0002](./adr/0002-real-toolchain-in-server-sandbox.md) |
| gVisor + 常驻 worker | [ADR 0003](./adr/0003-gvisor-runtime-and-warm-workers.md) |
| 题库即仓库，顺序由索引定 | [ADR 0004](./adr/0004-curriculum-is-the-repository.md) |
| 锁定 stable 版本 | [ADR 0005](./adr/0005-pinned-stable-toolchain.md) |
| 单文件 bin crate + 追加注入测试 | [ADR 0006](./adr/0006-single-file-bin-crate-with-injected-tests.md) |
| 后端 TypeScript/Node | [ADR 0007](./adr/0007-typescript-backend.md) |
| 同步 30 秒接口 | 本文 §2、§5（可逆，故不单独立 ADR） |

---

## 11. 未决

这几条我没有替你决定，它们**不影响动手**，但在做 M3 之前要有答案：

1. ~~界面与题目用中文还是英文？~~ **已定：首版中文**，题库按 `curriculum/zh/` 分层，将来加英文版不动路径。
2. **是否对外公开部署？** 影响限流强度与是否需要更强的滥用防护；不影响架构。
3. **`target/` 保留与 worker 空闲回收的具体数值**。等 M1 的实测数字。
