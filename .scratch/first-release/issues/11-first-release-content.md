# 11: 首版内容：6 章 30 题

**What to build:** 30 道真实题目上线，覆盖六个 Chapter：变量与类型、所有权与借用、结构体与枚举加模式匹配、`Result` 与问号操作符、trait 与泛型、迭代器与闭包。

这是内容工作，不是代码工作。它的成功标准是**门禁全绿**，而不是「写完了 30 个文件」。

**Blocked by:** 06, 09

**Status:** ready-for-human

- [x] 六个 **Chapter**、30 道 **Exercise**，顺序由索引定义 —— 怎么验证：`pnpm verify:curriculum` 的 `✓ G1 索引与磁盘双向一致` 通过；下面的加载器命令输出 `chapters=6 exercises=30`，逐章按 `index.yaml` 顺序列出每章 5 个 id（见 Comments「内容清单」）。
- [x] 每道题有：不超过 200 字的 **Goal**（承担全部讲解职责）、**Starting Code**、按需的 **Hint**、**Reference Solution** —— 怎么验证：`pnpm verify:curriculum` 的 G2 / G5 通过；加载器命令输出 `maxGoal=187 goalsOver200=0 withHints=30 maxHints=2`；`pnpm test` 的 `src/curriculum/loader.test.ts (26 tests)` 覆盖 Goal ≤ 200 字、`fn main()` 与 `// TODO` 为必需项。
- [x] `judge: tests` 的题，每条测试都有中文 **Test Label** —— 怎么验证：`pnpm verify:curriculum` 的 `✓ G4 Hidden Test 与 Test Label 双向匹配` 通过；加载器命令输出 `tests=25 compile=5 labels=68 nonChineseLabels=0`。
- [x] 每道题的 **Starting Code** 都不能通过判定（题目不是白送的） —— 怎么验证：`pnpm verify:curriculum` 的 `✓ G6 Starting Code 未解` 通过（30 道题逐题在锁定镜像里判定，状态只会是 `compile_error` 或 `test_failed`，且正文不含 Reference Solution 的 token 序列）。
- [x] 全部通过七条门禁 —— 怎么验证：`pnpm verify:curriculum` 退出码 0，输出 `✓ G1` 至 `✓ G7` 与 `结果：7 条通过，0 条失败，0 条未执行`。
- [x] 每道题至少覆盖一种该章特有的失败模式，而不是换个数字重复同一题 —— 怎么验证：逐题对照 Comments「每道题的章特有失败模式」；可复跑的清单与判定结果来自上面的加载器命令（30 个 id）和 `pnpm verify:curriculum` 的 G2 / G6。

## Comments

### 2026-12-16 交付（实现者记录）

**做了什么**

- 题库补齐到 6 个 **Chapter**、30 道 **Exercise**：`curriculum/zh/index.yaml` 用数组顺序定义章节与题目（每章 5 题）。保留 05 已交付的 `basics-01`、`basics-02`、`ownership-01`，新增 27 个 Exercise 文件；新增文件落在 `curriculum/zh/chapters/<chapter>/<exercise-id>.md`。
- 判定方式：25 道 `judge: tests`（68 条 Hidden Test，全部带中文 Test Label），5 道 `judge: compile`（每章至多 1 道编译修正题：`basics-05` 整数字面量范围、`structs-enums-05` 从共享借用中移出 `String`、`results-05` `?` 需要 `Result` 返回类型、`traits-generics-05` 缺 `Display` bound、`iterators-05` `move` 闭包夺走所有权）。按 ADR 0008，编译修正题的判定者就是编译器。
- 每道 Exercise 都有 Goal（最长 143 字）、Starting Code（含 `fn main()` 与 `// TODO`）、1–2 条 Hint、Reference Solution；25 道 tests 型的 68 条 Hidden Test 与 68 条 Test Label 双向一一对应，全部为中文。
- 每道题的 Hint 只给方向，不给可直接抄的完整代码；Goal 说清做什么与边界情况。
- 除一个测试超时常量外没有改生产代码：`apps/server/src/curriculum/gates.integration.test.ts` 的 `TEST_TIMEOUT` 从 120 s 提到 300 s（见偏离 1）。

**每道题的章特有失败模式**

**变量与类型（basics）**

- `basics-01` 数单词（tests）：按空白切分，连续空白不能按字符数算（05 的种子题，保留）。
- `basics-02` 温度转换（tests）：`f64` 公式与整数/浮点字面量（05 的种子题，保留）。
- `basics-03` 数字累加（tests）：`let` 默认不可变导致赋值编译失败；包含 `1..=count` 的 0 边界。
- `basics-04` 三科成绩（tests）：数组/元组返回类型，循环维护 min/max，`u32` 整数除法会截断平均值。
- `basics-05` 两小时半（compile）：`u8` 装不下 `3600` 字面量，需要显式 `u32::from` 宽化。

**所有权与借用（ownership）**

- `ownership-01` 最长单词（tests）：返回的 `&str` 借用输入，长度相同时先出现的胜出，空输入（05 的种子题，保留）。
- `ownership-02` 单词总长度（tests）：`Vec<String>` 按值传参会 move，签名要改成 `&[String]`，调用方之后仍可用。
- `ownership-03` 原地翻倍（tests）：通过 `iter()` 拿到共享引用不能写，必须遍历 `&mut [i32]`。
- `ownership-04` 第一个单词（tests）：返回局部 `String` 的引用会编译失败，`&str` 只能借用调用方的 `text`。
- `ownership-05` 首字母大写（tests）：只读借用输入、返回新分配的 `Vec<String>`，只处理 ASCII 小写首字母，空串保留。

**结构体、枚举与模式匹配（structs-enums）**

- `structs-enums-01` 矩形（tests）：方法接收者写成 `self` 会把矩形移走，要改成 `&self` 才能连续调用。
- `structs-enums-02` 信号灯（tests）：`match` 必须覆盖所有枚举值，循环红→绿→黄→红；`can_go` 只认绿灯。
- `structs-enums-03` 第一个负数（tests）：返回 `Option<usize>` 的下标而不是元素值，找不到与空切片都返回 `None`。
- `structs-enums-04` 图形面积（tests）：带数据的枚举（元组变体与结构体变体）在 `match` 里解构，圆面积用 `std::f64::consts::PI`。
- `structs-enums-05` 令牌转文本（compile）：对 `&Token` 做 `match` 时不能 `match *token` 把 `String` 移出共享借用，要靠引用匹配。

**Result 与问号操作符（results）**

- `results-01` 解析正整数（tests）：`parse()` 返回 `Result`，失败与 0 都是 `Err`，不能 `unwrap()` panic。
- `results-02` 两个数字相加（tests）：用 `?` 传播解析错误，并把解析错误类型转成 `String`。
- `results-03` 带类型的除法（tests）：自定义 `CalcError`，把解析错误映射成 `InvalidNumber`，分母为 0 返回 `DivisionByZero`。
- `results-04` 逗号分隔的数字（tests）：在循环里用 `?` 做到全有或全无，`trim()` 处理两侧空白，空文本/空段无效。
- `results-05` 在 main 里用问号（compile）：`?` 只能用于返回 `Result`/`Option` 的函数，要改 `main` 的返回类型。

**trait 与泛型（traits-generics）**

- `traits-generics-01` 泛型最大值（tests）：泛型函数缺 `PartialOrd + Copy` bound，切片为空返回 `None`。
- `traits-generics-02` 点名（tests）：trait 对象 `&dyn Named` 让 Dog 与 Cat 进同一列表，按 trait 方法动态分发收集名字。
- `traits-generics-03` 泛型栈（tests）：`impl<T> Stack<T>` 缺泛型参数，`pop` 返回 `Option<T>`，空栈 `None`。
- `traits-generics-04` 默认问候（tests）：trait 默认方法 `greet` 调用必需方法 `name`，`Person` 与 `Robot` 只实现 `name`，共享默认实现。
- `traits-generics-05` 打印两次（compile）：`println!` 需要 `std::fmt::Display` bound，不能退化成只接受 `&str`。

**迭代器与闭包（iterators）**

- `iterators-01` 偶数平方和（tests）：迭代器链 `filter` + `map` + `sum`，起始代码只求和没有平方。
- `iterators-02` 加法闭包（tests）：返回的闭包比局部变量活得久，必须用 `move` 按值捕获，并保持 `Fn` 可多次调用。
- `iterators-03` 倒计时迭代器（tests）：为自定义类型实现 `Iterator`（`Item` 与 `next`），0 不产出元素。
- `iterators-04` 计数器闭包（tests）：`FnMut` 闭包把可变状态移进去，先返回当前值再加一，多个闭包互不影响。
- `iterators-05` 借用名字的闭包（compile）：`move` 闭包拿走 `String` 后不能再用，要改成按引用捕获。

**偏离规格 / 字面的地方（点名）**

1. **改了一个测试超时常量（唯一的内容以外改动）**：题库从 3 题补到 30 题后，既有 `gates.integration.test.ts` 的「真实题库七条门禁全绿」要对 30 道 Exercise 串行跑 G2/G6/G7。可复跑的证据是下方「怎么验证的」里的 `pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts`：vitest 输出 `真实题库七条门禁全绿… 189287ms`、`Duration 210.98s`、`Test Files 1 passed (1)`、`Tests 5 passed (5)`，退出码 0（`TEST_TIMEOUT = 300_000` 的预算内）。该文件耗时 210.98 s 已超过改动前的 120 s，旧的 `120_000` 会让这条既有回归测试超时。只改该文件的常量与一行注释，不改门禁逻辑与生产代码。
2. **第 3 章标题的措辞**：工单正文写「结构体与枚举加模式匹配」，`index.yaml` 的 `title` 用更顺的「结构体、枚举与模式匹配」；chapter id 是 `structs-enums`，顺序、数量与判定不受影响。
3. **判定方式的比例（实现者自定）**：工单没规定两种判定的数量；这是本张自定的分布——每章最多 1 道编译修正题 `judge: compile`（共 5 道），其余 25 道 `judge: tests`。ADR 0008 只定义两种判定方式本身，没有规定配额。

**范围边界（不是偏离）**

- **没有改 README**：README 在本次工作树里有并行工单 10 的未提交改动，本张只碰自己的文件，不顺手改别人的范围。

**怎么验证的（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`；容器运行时只用 `runc`）**

```sh
pnpm verify:curriculum
# exit=0
# 题库门禁：/home/panda/code-learn/curriculum/zh
# ✓ G1 索引与磁盘双向一致
# ✓ G2 Reference Solution 通过自己的判定
# ✓ G3 判定声明与内容双向匹配
# ✓ G4 Hidden Test 与 Test Label 双向匹配
# ✓ G5 Hint 非空
# ✓ G6 Starting Code 未解
# ✓ G7 Reference Solution 通过 lint 与格式化
# 结果：7 条通过，0 条失败，0 条未执行

pnpm test
# exit=0；Test Files / Tests：executor 116 + server 133 + web 49 = 298 条通过
# apps/server 的「真实题库七条门禁全绿，G2 / G6 / G7 都在锁定工具链里执行」通过（188.4 s，TEST_TIMEOUT=300 s）

pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts
# exit=0（TEST_TIMEOUT = 300_000）
# ✓ 真实题库七条门禁全绿，G2 / G6 / G7 都在锁定工具链里执行 189287ms
# Test Files  1 passed (1)
#   Tests  5 passed (5)
#   Duration  210.98s

pnpm lint && pnpm typecheck && pnpm build
# 三条均 exit=0

pnpm --filter @code-learn/server exec tsx -e "import { loadCurriculum } from './src/curriculum/loader.ts'; const c = loadCurriculum(); const all = [...c.exercises.values()]; console.log('chapters=' + c.chapters.length, 'exercises=' + c.exercises.size); for (const ch of c.chapters) console.log(ch.id + ': ' + ch.exercises.map((e) => e.id).join(', ')); const tests = all.filter((e) => e.judge === 'tests'); const labels = tests.flatMap((e) => Object.values(e.labels ?? {})); console.log('tests=' + tests.length, 'compile=' + (all.length - tests.length), 'labels=' + labels.length, 'nonChineseLabels=' + labels.filter((v) => !/[\u4e00-\u9fff]/u.test(v)).length); console.log('maxGoal=' + Math.max(...all.map((e) => [...e.goal].length)), 'goalsOver200=' + all.filter((e) => [...e.goal].length > 200).length, 'withHints=' + all.filter((e) => e.hints.length > 0).length, 'maxHints=' + Math.max(...all.map((e) => e.hints.length))); console.log('missingStartingTodo=' + all.filter((e) => !e.startingCode.includes('// TODO')).length, 'missingMain=' + all.filter((e) => !e.startingCode.includes('fn main()')).length);"
# chapters=6 exercises=30
# basics: basics-01, basics-02, basics-03, basics-04, basics-05
# ownership: ownership-01, ownership-02, ownership-03, ownership-04, ownership-05
# structs-enums: structs-enums-01, structs-enums-02, structs-enums-03, structs-enums-04, structs-enums-05
# results: results-01, results-02, results-03, results-04, results-05
# traits-generics: traits-generics-01, traits-generics-02, traits-generics-03, traits-generics-04, traits-generics-05
# iterators: iterators-01, iterators-02, iterators-03, iterators-04, iterators-05
# tests=25 compile=5 labels=68 nonChineseLabels=0
# maxGoal=187 goalsOver200=0 withHints=30 maxHints=2
# missingStartingTodo=0 missingMain=0
```

**内容清单（加载器命令的关键输出）**

```
chapters=6 exercises=30
basics: basics-01, basics-02, basics-03, basics-04, basics-05
ownership: ownership-01, ownership-02, ownership-03, ownership-04, ownership-05
structs-enums: structs-enums-01, structs-enums-02, structs-enums-03, structs-enums-04, structs-enums-05
results: results-01, results-02, results-03, results-04, results-05
traits-generics: traits-generics-01, traits-generics-02, traits-generics-03, traits-generics-04, traits-generics-05
iterators: iterators-01, iterators-02, iterators-03, iterators-04, iterators-05
tests=25 compile=5 labels=68 nonChineseLabels=0
maxGoal=187 goalsOver200=0 withHints=30 maxHints=2
missingStartingTodo=0 missingMain=0
```

### 2026-12-16 第 1 轮审查后修复（实现者记录）

审查报告：`.scratch/first-release/reviews/11-first-release-content.md`（第 1 轮：规格轴必修 1 项 R-01；判据 8 项：标准轴 3 + 规格轴 5）。

**人的批示（2026-12-16）**：标准 J-01 / J-02 / J-03、规格 J-01 / J-04 / J-05 批「已修」；规格 J-02（Hint 措辞）、规格 J-03（验收清单数字）批「接受（不修）」。只动了批「已修」的项与必修 R-01，其余未动。

逐条：

- **规格 R-01（已修）**：工单偏离 1 不再用一次性的 112.2 s / 199.3 s 作理由，改为引用可复跑命令 `pnpm --filter @code-learn/server exec vitest run src/curriculum/gates.integration.test.ts` 的输出（`真实题库七条门禁全绿… 189287ms`、`Duration 210.98s`、exit 0，在 `TEST_TIMEOUT=300_000` 内）；「怎么验证的」写入该命令与关键输出；修复后 `pnpm verify:curriculum` 再次 7/0/0。
- **标准 J-01（已修）**：偏离 3 改为「判定方式的比例（实现者自定）」，明确 ADR 0008 只定义两种判定方式本身、没有配额。
- **标准 J-02（已修）**：加载器命令补上 `missingStartingTodo` / `missingMain` 计数，命令输出 `missingStartingTodo=0 missingMain=0`，与内容清单一致。
- **标准 J-03（已修）**：`structs-enums-02` 的 Goal 改为「`next` 的 `match` 必须覆盖所有枚举值；`can_go` 用任何写法判断绿灯即可」。
- **规格 J-01（已修）**：`traits-generics-01`、`ownership-05`、`results-01` 的 Goal 在 200 字内补了概念/边界说明；新长度 167 / 144 / 153，全库 `maxGoal=187 goalsOver200=0`。
- **规格 J-04（已修）**：「没有改 README」从「偏离」挪到「范围边界（不是偏离）」。
- **规格 J-05（已修）**：`traits-generics-02` 改成 trait 对象（`&dyn Named` 动态分发）的「点名」，`traits-generics-04` 改成 trait 默认方法（`Greeter::greet` 默认调用 `name`）的「默认问候」；两题各 2 条 Hidden Test / Test Label 不变（总数仍 68）。
- **规格 J-02 / J-03（接受，不修）**：负责人批示接受，保留 Hint 措辞与验收清单里的关键输出数字。

**修复后回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`；容器运行时只用 `runc`）**

```sh
pnpm verify:curriculum
# exit=0；✓ G1 … ✓ G7；结果：7 条通过，0 条失败，0 条未执行

pnpm test
# exit=0；executor 116 + server 133 + web 49 = 298 条通过
# 真实题库七条门禁全绿… 188414ms

pnpm lint && pnpm typecheck && pnpm build
# 三条均 exit=0
```

### 2026-12-16 第 2 轮复审与收尾（实现者记录）

审查报告：`.scratch/first-release/reviews/11-first-release-content.md`（第 2 轮：标准轴 `reviewer-standards-11-r2`（workbuddy-own/glm-5.3-flash）；规格轴 `reviewer-spec-11-r2`（workbuddy-own/hy4flash）；均为全新独立上下文、只读子代理）。

- 两轴第 2 轮均**通过、必修 0 项**：R-01 与 6 项批「已修」判据逐条复核成立；规格 J-02 / J-03 的「接受（不修）」处置已回填；无新增规格判据。
- 标准轴第 2 轮新增判据级观察（记为 **标准 J-04**）：真实题库门禁用例耗时波动大（复跑主用例 236424 ms、整文件 261.12 s，距 300000 ms 约 21% 余量；另有复跑 188–210 s），建议题库再扩容时重评 `TEST_TIMEOUT`。负责人 2026-12-16 批示 **接受（不修）**：保留 `TEST_TIMEOUT = 300_000`，作为观察记录。
- 第 2 轮复核命令：标准轴复跑 `pnpm verify:curriculum`（7/0/0）、loader 26 passed、gates.integration 5 passed（主用例 236424 ms、整文件 261.12 s）；规格轴复跑同一集成测试命令（`Duration 210.37s`、主用例 `188006ms`）、直接引用方单测 47 + 3 passed、全量 `pnpm test` 298 passed、lint / typecheck / build exit 0。
- 交付判据满足（必修清零、判据均有处置、自证命令在 Comments、偏离已点名），`Status` 改为 `ready-for-human`。
