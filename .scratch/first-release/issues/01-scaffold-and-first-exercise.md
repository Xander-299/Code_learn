# 01: 工程骨架与第一道题上场

**What to build:** 打开浏览器能看到一道 **Exercise** 的 **Goal** 与 **Starting Code**。同时把这层地基立起来：跨包的工作区结构、TypeScript 配置、测试框架、以及跑测试的 CI。后面每张工单都踩在这层上，所以这层要先立稳而不是先立快。

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

- [x] 一条命令能启动前后端开发环境，改动即时生效 —— `pnpm dev`（`concurrently` + `tsx watch` + `vite`）。HMR 由实现者手测，**无自动化验证**
- [x] 浏览器某个页面显示一道硬编码 **Exercise**（暂时不从题库加载）的 **Goal** 与 **Starting Code**
- [x] 页面已具备三栏骨架：左（**Goal**）、中（单文件编辑器，Rust 语法高亮）、右（**Feedback** 面板占位）—— 三栏与高亮现均有断言
- [x] 测试框架能跑，至少有一条真实断言（不是 `assert true`）
- [x] CI 在 push 时执行测试与类型检查（另含 lint 与 build）
- [x] 命名一律使用 `GLOSSARY.md` 里的术语，不引入同义词

## Comments

### 2026-12-13 交付（实现者记录）

**做了什么**

- pnpm workspace：`apps/web`（React + Vite + CodeMirror 6）、`apps/server`（Fastify，只有 `GET /api/health`）。根 `tsconfig.base.json` 定 strict 基线，两包各自 extend 出 bundler/JSX 与 NodeNext 的差异。
- 测试框架 Vitest：web 用 jsdom + Testing Library，server 走 node 环境并用 `buildApp()` + `inject()` 驱真实请求。
- 一条命令：`pnpm dev` 起 `tsx watch` + `vite`；`/api` 由 Vite 代理到 `127.0.0.1:3000`。
- 页面：三栏同屏，左栏 Goal（`basics-01`「数单词」硬编码在前端），中栏 CodeMirror 6 + Rust 高亮并载入 Starting Code，右栏 Feedback 占位。
- CI：`.github/workflows/ci.yml`，push / pull_request 跑 lint → typecheck → test → build。
- `README.md` 补了本地开发命令与「当前状态」，原文写的「没有代码」已不成立。

**偏离工单的地方**

1. 工单只要求「前后端开发环境」，但没规定后端在 01 里该有什么。这里给 server 只留了 `/api/health`，没有任何题库或 Run 端点——03 与 05 才有各自的对象。
2. **Goal 以纯文本渲染**，未引入 Markdown 渲染器：硬编码的 Goal 里没有 Markdown 语法，所以看不出差别；渲染器等 05 换成真题库时再加。
3. 浏览器里的观感没有被真正「看过」：没有引入无头浏览器，页面的三栏与编辑器靠 jsdom 渲染测试加上面对 dev server 的 HTTP 探测来保证。视觉验收请人工看一眼。

### 2026-12-13 复审与修复

双轴审查（标准 + 规格）后做了以下修改，`pnpm lint` / `typecheck` / `test`（server 2 + web 8）/ `build` 全绿。

**修掉的硬违规**

1. **`seed` 是 Starting Code 的禁用同义词**（`GLOSSARY.md` 明列，`docs/agents/domain.md` 要求不漂移）。四处改名 `startingCode`：`firstExercise.ts` 的类型与数据、`App.tsx` 的初值、`firstExercise.test.ts` 的断言。
2. **源头在文档**：`docs/spec.md` 原先用 `--seed--` 作小节标记、`seed` 作 API 字段名——那是我照抄 Rustlings 小节名带进来的。已统一改为 `--starting-code--` 与 `startingCode`，让词表与规格一致。

**修掉的规格问题**

3. `FeedbackPanel` 的占位文案原写「点击『运行』之后」，但整个应用没有任何运行控件（属工单 03）。改为只描述「运行一次之后会发生什么」，不指向不存在的控件。
4. 编辑器 `aria-label="Code editor"` 改为「代码编辑器」，`role` 由 `group` 改为 `region`——三栏因此是对称的三个可命名区域。
5. **补两条测试**：三栏是三个独立的可命名区域（断言 `region` 计数为 3）；编辑器把 Rust 源码渲染成 token（断言 `.cm-line span` 非空），而不是一整块纯文本。
6. `GoalPanel` 改为直接接收 **Exercise**，去掉 `title`/`goal` 两个随行散参数。
7. server 测试用 `beforeEach`/`afterEach` 去掉重复的 `buildApp()`/`close()`。
8. `engines` 从 `^22.12.0 || ^24.0.0 || >=26.0.0` 收窄为 `>=26.0.0`——原声明三个运行时，CI 只验一个。

**审查提出但我决定不改的**（附理由）

- **CodeEditor 的受控同步效应**被标为「投机抽象」。它是 `value` 这个 prop 契约的一部分：一个接受 `value` 却忽略外部变化的编辑器是坏的，不是精简的。保留。
- **`vite.config.ts` 与 `vitest.config.ts` 各自写 `plugins: [react()]`**：合并配置会把两个工具的生命周期绑在一起，省下的只有两行。
- **Lint 进 CI、`/api/health`、`tokens.css`、`/api` 代理**：确实超出工单字面，但都是无害且后面一定要有的东西，保留。

**仍然存在的**

- web 构建单 chunk 720.23 kB（CodeMirror 占大头），Vite 报 chunk 过大。未做代码分割——首版不做，等产品成形再谈。
- HMR 与视觉观感仍无自动化验证。
- 开发时若编辑器以「写临时文件再改名」方式覆盖文件，Vite 会打印 `file watcher error: EBUSY`；改动仍会被正确识别。
- `pnpm install` 首次在本机运行时，pnpm 12 的操作锁落在工作区之外被拒；`pnpm-workspace.yaml` 因此显式允许 `esbuild` 的安装脚本。CI 在 Linux 上不受影响。

### 2026-12-13 第二轮复审后修复

**先更正上一条记录里的一个错误结论。** 上一轮声称「已统一改为 `--starting-code--` 与 `startingCode`」——**那是错的**。改名只命中了标记本身，正文里的 `seed` 一个字没动：`docs/spec.md:177` 仍写着「不得出现在 seed 里，且 seed 必须不能通过判定」，`docs/specs/0001-first-release.md:58` 的分节标记清单里仍列着 `Seed`。两处现已真正改完：前者改为「起始代码」，后者改为 `Starting Code`。

**这一轮修掉的**

1. `README.md` 的 Node 版本说明（`^22.12`、`^24` 或 `>=26`）与同步提交里收窄的 `engines: >=26` 互相矛盾。README 已改为只声明 `>=26` 并指向 `engines`。
2. **`Exercise` 类型与实例拆成两个文件**：`exercise/types.ts` 放契约，`firstExercise.ts` 只放一个实例。原先把类型从「以某个实例命名的文件」里导出，消费者要为了类型去 import 一个具体题目。
3. **补上 `language` 与 `judge` 两个字段**（`docs/spec.md` §3.4 要求，此前只有代码注释提过未来会需要）。并加断言：`judge` 为 `tests`——此前**没有任何地方记录 `basics-01` 是按测试判定的**。
4. **Goal 与 Feedback 面板补显式 `role="region"`**。此前只有编辑器是显式的，另两个的 `region` 靠 aria-query 对 `section` + `aria-label` 的隐式映射凑出来；「三栏是对称的三个可命名区域」当时说过头了。
5. **高亮测试加强**：从「有 token span」改为「token 的类别不止一种」。只数 span 的话，渲染成一整块纯文本也可能通过。

**明确记下对 ADR 0004 的暂时偏离**：硬编码 `firstExercise` 与「Exercise 以 Markdown 文件存在于仓库中」相悖。代码注释里写过 05 会替换，但此前 Comments 从未点名这条 ADR；现在点了。`AGENTS.md` 要求的是「显式提出而不是悄悄覆盖」，所以这一条到此为止。

**这一轮判断不改的**

- `vite.config.ts` 与 `vitest.config.ts` 各自写 `plugins: [react()]`：合并会把两个工具的生命周期绑在一起，省下的只有两行。
- **Goal 仍以纯文本渲染**，而 §3.4 要求 Markdown：见上一条记录的偏离说明。
- **栏宽布局本身仍未测**：断言 `grid-template-columns` 的字符串会把样式实现钉死，收益低于代价。测的是「三个区域都在」。
- Goal 与 Starting Code 仍是裸字符串，规则只活在测试断言里。给一个硬编码、工单 05 会整体替换的实例加 branded type，是反方向的投机抽象。
- 范围蔓延项（`apps/server`、`/api/health`、lint 进 CI、`/api` 代理、`tokens.css`、README 重写）保留。

**验证**：`pnpm lint` / `typecheck` / `test`（server 2 + web 9）/ `build` 四条均 exit 0。
