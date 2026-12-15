# 05: 题库：索引、章节导航、多题

**What to build:** 把 01 里那道硬编码的题换成由索引文件驱动的多章节多题。左栏出现 **Chapter** 导航，能换题，换过去之后编辑器载入那一道的 **Starting Code**。

**Chapter 没有解锁规则**：顺序只表达推荐顺序，不是门禁。

**Blocked by:** 03

**Status:** ready-for-human

- [x] 题库由 Markdown 文件构成，元数据在 frontmatter，正文按固定小节切开 —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `src/curriculum/loader.test.ts` 用例「正文按固定小节切开：Goal、Starting Code、Hint 解析出来，测试/标签/解答留在内部」通过；题库文件在 `curriculum/zh/chapters/`，frontmatter 含 `id`/`title`/`language`/`judge`，正文用 `# --goal--`、`# --starting-code--`、`# --tests--`、`# --labels--`、`# --hints--`、`# --solution--` 小节。
- [x] 顺序与分组由**一个显式索引文件**定义，不依赖文件名或目录结构 —— 怎么验证：`curriculum/zh/index.yaml` 的 `chapters[].exercises` 数组定顺序；`loader.test.ts` 用例「章节与题目顺序来自 index.yaml，不依赖目录结构」把 `basics-01.md` 放在 `chapters/other/` 下仍按索引归到 `basics`，通过。
- [x] 左栏按 **Chapter** 分组列出 **Exercise**，能切换 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `src/__tests__/App.test.tsx` 用例「左栏按 Chapter 分组列出 Exercise」通过；`ChapterNav` 用 `<nav aria-label="Chapter">` 按 `chapters` 渲染。
- [x] 切换题目后，**Goal**、**Starting Code**、**Hint** 都换成该题的内容 —— 怎么验证：`App.test.tsx` 用例「切换题目后 Goal、Starting Code、Hint 都换成该题的内容」点击「温度转换」后断言标题、Goal、Hint 与 CodeMirror 内容都换成该题，通过。
- [x] 只读端点返回题库列表与单题内容，**绝不包含测试、标签或解答** —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `src/curriculum/routes.test.ts` 两个用例分别断言 `GET /api/curriculum` 与 `GET /api/exercises/basics-01` 响应体不含 `HIDDEN_TEST_MARKER` / `SECRET_LABEL_MARKER` / `SECRET_SOLUTION_MARKER`，通过。
- [x] 索引指向不存在的文件、或磁盘上有索引未列的文件时，加载器明确报错而不是静默跳过 —— 怎么验证：`loader.test.ts` 用例「索引指向不存在的文件时明确报错」「磁盘上有索引未列出的文件时明确报错」通过；另有重复引用、id 与文件名不一致等用例。
- [x] `/api/run` 对不存在的 `exerciseId` 返回 404 `{ "error": "exercise_not_found" }` 且不调用执行器 —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `src/run/route.test.ts` 用例「exerciseId 不在题库时返回 404，且不调用执行器」通过（按人 2026-12-15 答复 2A）。

## Comments

### 2026-12-15 开工前：规格洞（待确认）

1. **文件名与 `id` 的规则冲突**：`docs/spec.md` §3.1 的目录示例是 `basics-01-words.md` / `basics-02-types.md`，同节正文却写「文件名只用 ASCII（`<exercise-id>.md`）」，§3.4 写 `id` 等于文件名去掉 `.md`，而 §3.2 的索引示例列的是 `basics-01` / `basics-02`。两条不能同时成立，按哪条为准？
   - A：以正文规则为准，文件名是 `<exercise-id>.md`（如 `basics-01.md`），§3.1 示例里的 `-words` / `-types` 视为笔误。
   - B：以目录示例为准，文件名带 slug（如 `basics-01-words.md`），`id` 与文件名一致，索引示例的 `basics-01` 视为笔误。
2. **`/api/run` 是否要校验 `exerciseId` 存在于题库**：03 的 Comments 把这件事记成「题库加载是 05」，但本张验收清单没有这一条，规格也没有规定不存在的 `exerciseId` 该返回什么。本张做不做？
   - A：本张做，`exerciseId` 不在题库时返回 404 `{ "error": "exercise_not_found" }`，不调用执行器。
   - B：本张不做，留给后续工单。

**人的答复（2026-12-15）**：1 选 A（以正文规则为准，文件名为 `<exercise-id>.md`）；2 选 A（本张给 `/api/run` 加 `exerciseId` 存在性校验，不存在返回 404 `{ "error": "exercise_not_found" }`）。

### 2026-12-15 交付（实现者记录）

**做了什么**

- 题库：`curriculum/zh/index.yaml` 定义 2 个 **Chapter**、3 道 **Exercise**；`curriculum/zh/chapters/{basics,ownership}/*.md` 按 `docs/spec.md` §3.3 的 frontmatter + 固定小节格式。`basics-01` 用规格示例，`basics-02` 温度转换，`ownership-01` 最长单词。文件名是 `<exercise-id>.md`（按人 2026-12-15 答复选 A）。
- 服务端：`apps/server/src/curriculum/{loader,types,routes}.ts`。
  - `loadCurriculum(rootDir)` 读 `index.yaml`，递归扫描 `chapters/**/*.md`，按 basename/id 映射；索引与磁盘双向校验（缺文件、孤儿文件、重复引用、重复 id、frontmatter id 与文件名不一致、未知/重复小节、缺少 Goal/Starting Code 都抛 `CurriculumLoadError`）。分组与顺序只认 `index.yaml`，不依赖目录。
  - 只读端点：`GET /api/curriculum`（`chapters[].exercises[]` 的 id/title）与 `GET /api/exercises/:id`（id/title/language/judge/goal/startingCode/hints）；不返回 tests/labels/solution。
  - `/api/run` 在调用执行器前校验 `exerciseId` 在题库中，不存在返回 404 `{ "error": "exercise_not_found" }`（按人 2026-12-15 答复选 A）。
  - `buildApp` 增加 `curriculum` / `curriculumRoot` 注入点；默认从仓库 `curriculum/zh` 加载。
- 前端：`apps/web/src/api/curriculum.ts` 取题库与单题；`ChapterNav` 按 **Chapter** 分组列出 **Exercise**；`App` 挂载时取题库并默认选第一题，切题后重取单题、把 **Goal** / **Starting Code** / **Hint** 换掉并清空旧 **Feedback**；`GoalPanel` 用 `react-markdown` 渲染 **Goal** 与可折叠 **Hint**；删除硬编码的 `firstExercise.ts` 与其测试。
- 依赖：server 加 `yaml`，web 加 `react-markdown`；`pnpm-lock.yaml` 已更新。
- README：当前状态与工作区说明补上题库与 **Chapter** 导航。

**偏离规格/字面的地方（点名）**

1. **单题响应多带元数据**：`docs/spec.md` §5.3 写 `GET /api/exercises/:id` 返回 `goal`、`startingCode`、`hints`；实际还返回 `id`、`title`、`language`、`judge`。`title` 给左栏标题，`language` / `judge` 是 §3.4 的 **Exercise** 字段、06 会用到；不含 tests/labels/solution，不违反「只读端点不泄露」。
2. **`GET /api/curriculum` 的具体 JSON 形状**：规格只列了「id、title、章节归属」，本张定为 `{ chapters: [{ id, title, exercises: [{ id, title }] }] }`。
3. **Markdown 渲染引入 `react-markdown`**：§3.4 规定 **Goal** 与 **Hint** 是 Markdown；01 的 Comments 已把渲染器留给 05。默认不解释原始 HTML。
4. **loader 多做了格式校验**：id 必须等于文件名且为 ASCII kebab-case、`language` 必须 `rust`、`judge` 必须 `tests|compile`、未知/重复小节报错；第 1 轮审查后还加了 `judge` 与 `--tests--`/`--labels--` 的双向存在性校验、Goal ≤200 字、Starting Code 含 `fn main()` 与 `// TODO`、`--hints--` 是 0–3 条非空 Markdown 列表、空 `chapters` 报错。这些是 §3 的格式约束，不是 09 的 G1–G7 门禁；门禁仍未实现。
5. **`--tests--` / `--labels--` / `--solution--` 只切出来存内部原始文本**：本张不解析 YAML 标签、不注入测试；`judge` 与 `--tests--`/`--labels--` 的**存在性**双向校验已在本张 loader 里做（第 1 轮审查标准 R-01），标签内容与测试函数名的双向对应（G4）留给 09。loader 的 `ExerciseDocument` 保留这三节，但路由只映射公开字段。
6. **`/api/run` 的 404 形状**：规格未规定不存在的 `exerciseId` 怎么返回；按人答复返回 404 `{ "error": "exercise_not_found" }`，不调用执行器。
7. **`docs/spec.md` 已按第 1 轮审查补齐**：§3.1 的示例文件名改成 `basics-01.md` / `basics-02.md` 并写明题库文件只认 `chapters/` 下的 `.md`；§5.1 补 `/api/run` 对不存在的 `exerciseId` 返回 404；§5.3 补两个只读端点的 JSON 形状。

**怎么验证的（在 WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`）**

```sh
pnpm install
# exit=0；新增 yaml、react-markdown；pnpm-lock.yaml 已更新
pnpm --filter @code-learn/server test
# exit=0；Test Files 6 passed，Tests 54 passed；含 loader.test.ts 8 条、routes.test.ts 3 条
pnpm --filter @code-learn/web test
# exit=0；Test Files 2 passed，Tests 14 passed
pnpm test
# exit=0；executor 100 + server 54 + web 14 = 168 条通过
pnpm lint; echo "exit=$?"        # exit=0
pnpm typecheck; echo "exit=$?"   # exit=0
pnpm build; echo "exit=$?"       # exit=0
```

### 2026-12-15 第 5 轮审查后收尾（实现者记录）

审查报告：`.scratch/first-release/reviews/05-curriculum-index-and-chapter-nav.md`（第 5 轮：标准轴通过；规格轴通过，新增 J-11；人 2026-12-15 批示 J-11 接受）。

**必修项**：标准 R-01、规格 R-01 / R-02、标准 R-02、规格 R-03 均已修并复审核验成立，必修清零。**判据项**：标准 J-01…J-05、规格 J-01…J-10、实现者新增 J-08、规格 J-11 全部有处置（接受或已修）。第 1 轮新的规定均已回填到报告与本节。

**最终回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`）**

```sh
pnpm test
# exit=0；executor 100 + server 66 + web 18 = 184 条通过
pnpm lint; echo "exit=$?"        # exit=0
pnpm typecheck; echo "exit=$?"   # exit=0
pnpm build; echo "exit=$?"       # exit=0
```

交付判据满足，`Status: ready-for-human`。

### 2026-12-15 第 4 轮审查后修复（实现者记录）

审查报告：`.scratch/first-release/reviews/05-curriculum-index-and-chapter-nav.md`（第 4 轮：标准轴通过；规格轴新增必修 R-03，已按人裁决修在本张）。

- **规格 R-03（已修，人 2026-12-15 裁决「修在本张」）**：切题后的加载窗口内不能对旧题发起 **Run**。`App.tsx` 的按钮 `disabled` 增加 `exercise.id !== selectedExerciseId`，`handleRun` 开头同样短路；`App.test.tsx` 新增「切题后的加载窗口内不能对旧题发起 Run」，用 deferred `/api/exercises/basics-02` 断言加载窗口内按钮 disabled、不调用 `/api/run`，resolve 后再点运行发送 `basics-02`。
- **变异复验**：WSL 副本去掉两处守卫 → `pnpm --filter @code-learn/web test`：`1 failed | 17 passed`，失败用例正是该条；同步还原后 `2 files / 18 tests passed`。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`）**

```sh
pnpm --filter @code-learn/web test
# exit=0；Test Files 2 passed，Tests 18 passed（App.test.tsx 10 条）
pnpm test
# exit=0；executor 100 + server 66 + web 18 = 184 条通过
pnpm lint; echo "exit=$?"        # exit=0
pnpm typecheck; echo "exit=$?"   # exit=0
pnpm build; echo "exit=$?"       # exit=0
```

### 2026-12-15 第 2 / 3 轮审查后修复（实现者记录）

审查报告：`.scratch/first-release/reviews/05-curriculum-index-and-chapter-nav.md`（第 2 轮标准轴通过、规格轴新增 J-09/J-10；第 3 轮标准轴新增 R-02；第 3 轮规格轴子代理以 `PI_AI_ERROR` 失败，无结论，待第 4 轮新子代理补齐）。

- **规格 J-09（已修）**：`App.tsx` 的 `selectExercise` 切题时复位 `running`；`handleRun` 的 `finally` 只在 `selectionTokenRef` 仍是当前令牌时复位 `running`。`App.test.tsx` 新增「旧题在途的 Run 收尾不会复位新题在途 Run 的按钮状态」。
- **规格 J-10（已修）**：审查报告把 `docs/spec.md` §3.1 / §5.1 / §5.3 移入本张范围；`docs/spec.md` §5.3 的 404 句改成只指 `GET /api/exercises/:id`。
- **标准 R-02（已修）**：J-09 的新用例原先缓存了 `runButton` 旧节点，变异验证下断言不能红；改成每次现查 `screen.getByRole('button', { name: '运行' })`，并在 `resolveFirst` 后等待一个 macrotask 再断言按钮仍 disabled。变异复验：去掉 `finally` 的令牌判断 → `pnpm --filter @code-learn/web test` 中该用例失败；还原后 2 files / 17 tests 通过。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`）**

```sh
pnpm --filter @code-learn/web test
# exit=0；Test Files 2 passed，Tests 17 passed（App.test.tsx 9 条）
pnpm test
# exit=0；executor 100 + server 66 + web 17 = 183 条通过
pnpm lint; echo "exit=$?"        # exit=0
pnpm typecheck; echo "exit=$?"   # exit=0
pnpm build; echo "exit=$?"       # exit=0
```

**仍然存在的**

- `App.test.tsx` 切题/运行时 CodeMirror 在 jsdom 仍打印 `TypeError: textRange(...).getClientRects is not a function` 的 stderr 噪声（03 已记）；测试通过。
- 浏览器里对真实 dev server 的视觉观感仍只有 jsdom 断言，没有无头浏览器；与 01/03/04 口径一致。
- 题库只有 2 个 **Chapter** / 3 道 **Exercise**；30 道题 / 6 个 **Chapter** 的内容量在 11。

### 2026-12-15 第 1 轮审查后修复（实现者记录）

审查报告：`.scratch/first-release/reviews/05-curriculum-index-and-chapter-nav.md`（第 1 轮：标准轴必修 1 项；规格轴必修 2 项；判据 12 项 + 1 项实现者新增发现）。

**必修项**

- **标准 R-01（已修）**：`loader.ts` 现在校验 `judge: tests` ⇔ `--tests--` 与 `--labels--` 都存在且非空，`judge: compile` ⇔ 两者都不出现；`loader.test.ts` 新增「judge: tests 缺少 --labels-- 时明确报错」「judge: compile 却带着 --tests-- 时明确报错」「judge: compile 且没有 --tests--/--labels-- 时通过」。
- **规格 R-01（已修）**：`App.tsx` 用 `selectionTokenRef` 给每次切题加令牌，`handleRun` 在 `await` 之后核对令牌，过期结果不写 `feedback` / `error`；`App.test.tsx` 新增「切题后，旧题在途的 Run 结果不会落到新题下面」，断言切到「温度转换」后旧 Diagnostic 不出现，再对新题运行能显示新输出。
- **规格 R-02（已修，全部在 loader 做，未转 09）**：`splitSections` 拒绝第一个小节标记之前的非空白正文；`parseHints` 只接受 Markdown 列表、拒绝空项与超过 3 条、拒绝非列表正文；`parseExerciseFile` 校验 Goal ≤200 字、Starting Code 含 `fn main()` 与 `// TODO`。`loader.test.ts` 为每条加了能变红的用例。

**判据项处置（人 2026-12-15 批示）**

- 标准 J-01 接受；J-02 已修（空 Hint 随 R-02 在 loader 拒绝）；J-03 接受；J-04 接受；J-05 已修（loader 拒绝空 `chapters`，`loader.test.ts`「索引的 chapters 为空时明确报错」）。
- 规格 J-01 已修（`GoalPanel` 的 `<details>` 加 `key={exercise.id}`，`App.test.tsx`「切题后，新题的 Hint 默认收起」）；J-02 已修（loader 注释与 `docs/spec.md` §3.1 写明扫描范围）；J-03 已修（`routes.test.ts` 新增默认题库 `curriculum/zh` 的端点不泄露用例）；J-04 接受；J-05 已修（验收清单新增 `/api/run` 404 一行）；J-06 已修（删掉本文件里的一次性冒烟段）；J-07 已修（`docs/spec.md` §3.1 示例文件名）；实现者新增 J-08 已修（`docs/spec.md` §5.1/§5.3 补响应形状与 404）。

**回归（WSL 原生盘 `/home/panda/code-learn`，先 `scripts/sync-to-wsl.sh`）**

```sh
pnpm --filter @code-learn/server test
# exit=0；Test Files 6 passed，Tests 66 passed（loader.test.ts 19 条、routes.test.ts 4 条）
pnpm --filter @code-learn/web test
# exit=0；Test Files 2 passed，Tests 16 passed（App.test.tsx 8 条）
pnpm test
# exit=0；executor 100 + server 66 + web 16 = 182 条通过
pnpm lint; echo "exit=$?"        # exit=0
pnpm typecheck; echo "exit=$?"   # exit=0
pnpm build; echo "exit=$?"       # exit=0
```
