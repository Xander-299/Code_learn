# 08: 草稿、进度与 Sample Solution

**What to build:** 学员写到一半去查文档，回来代码还在；通过之后，这道题被标记完成，并且出现 **Sample Solution** 可以对照。

全部状态存在浏览器本地——这一版没有账号。

**Blocked by:** 04, 05

**Status:** ready-for-human

- [x] 每个 **Exercise** 一份**草稿**，切换题目再切回来内容还在 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `src/__tests__/App.test.tsx`「每个 Exercise 一份草稿：切走再切回来还在，刷新页面后也还在」「首次打开没有草稿的 Exercise 也会把 Starting Code 存为草稿，不编辑切走再回来与刷新后仍在」「空字符串草稿不被 Starting Code 覆盖，切走再回来仍是空」通过：在编辑器里分别改 `basics-01` 与 `basics-02` 后切题，各自从 `draft:<exerciseId>` 恢复；首次打开也会立刻保存该题 **Starting Code**；`src/drafts.test.ts` 验证键名与空字符串草稿；`apps/web: Tests 42 passed`。能红：修订前初稿去掉草稿读取/进度记录/状态守卫时相关用例分别变红，记录见 Comments；WSL 临时副本已还原。
- [x] 一键恢复成 **Starting Code**，恢复动作可预期 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `src/__tests__/App.test.tsx`「一键恢复 Starting Code：编辑器和草稿一起恢复，切走再回来仍是起始代码」通过：点击「恢复 Starting Code」后编辑器内容与 `draft:basics-01` 都等于该题的 `startingCode`，切到别的 **Exercise** 再回来仍是它；按钮只在题目加载完成且没有 **Run** 在途时可点，恢复不动已完成进度与上一次 **Feedback**；`apps/web: Tests 42 passed`。
- [x] 通过之后该题在当前 **Chapter** 里显示为已完成 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `src/__tests__/App.test.tsx`「通过后当前 Chapter 显示已完成、展示标注过的 Sample Solution，刷新后进度还在」与「未通过时永不出现 Sample Solution，失败多次也不标为已完成」通过：`ChapterNav` 在当前 **Chapter** 的该题旁显示「已完成」，失败 **Run** 只显示「已尝试」且不出现「已完成」；`apps/web: Tests 42 passed`。
- [x] 通过之后出现 **Sample Solution**，并标注这只是其中一种写法 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `src/components/FeedbackPanel.test.tsx`「全部通过且响应附带 sampleSolution 时展示 Sample Solution，并标注这只是其中一种写法」与 `src/__tests__/App.test.tsx`「通过后当前 Chapter 显示已完成、展示标注过的 Sample Solution，刷新后进度还在」通过：面板显示 `Sample Solution`、其中一种写法提示与响应里的代码正文；`apps/web: Tests 42 passed`。
- [x] **未通过时永不出现 Sample Solution**，无论失败多少次 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `src/components/FeedbackPanel.test.tsx` 五条「未通过状态 %s 即使响应误带 sampleSolution 也永不展示」（`compile_error` / `test_failed` / `test_error` / `timeout` / `quota`）与 `src/__tests__/App.test.tsx`「未通过时永不出现 Sample Solution，失败多次也不标为已完成」通过（连续两次失败都不出现）；能红：把面板的 `feedback.status === 'passed'` 守卫临时改成 `true` 后五条全红（`mutant_exit=1`，见 Comments；WSL 临时副本已还原）。
- [x] 全部通过的响应附带 **Sample Solution**（`sampleSolution` 字段），其它五种状态永不附带 —— 由工单 03 审查转出（R-01） —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `src/run/route.test.ts`「假执行器指定 %s 时，响应的 status 原样返回，sampleSolution 只在 passed 出现」「%s 即使执行器误带 sampleSolution，HTTP 响应也剥掉它」与 `src/run/realExecutor.integration.test.ts` 真容器用例（`judge: tests` 与 `judge: compile` 的 `passed` 响应都带题库解答原文、`compile_error` 不带）通过；`apps/server: Tests 102 passed`（`route.test.ts` 29 条、`loader.test.ts` 26 条）。能红：初稿临时把 `completeFeedback` 的 `passed` 分支改回原样返回后 `route.test.ts` 两条失败（`mutant_exit=1`，见 Comments；WSL 临时副本已还原）。
- [x] 刷新页面后草稿与进度都还在 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `src/__tests__/App.test.tsx`「每个 Exercise 一份草稿：切走再切回来还在，刷新页面后也还在」「首次打开没有草稿的 Exercise 也会把 Starting Code 存为草稿，不编辑切走再回来与刷新后仍在」（卸载后重新挂载，草稿仍在）与「通过后当前 Chapter 显示已完成、展示标注过的 Sample Solution，刷新后进度还在」（重新挂载后当前 **Chapter** 仍显示「已完成」）通过；`src/progress.test.ts` 验证 `progress:<learnerId>` 的读写；`apps/web: Tests 42 passed`。
- [x] 进度只是显示用的缓存——不因它做任何题目解锁或访问限制 —— 怎么验证：`src/__tests__/App.test.tsx` 的「未通过时永不出现 Sample Solution，失败多次也不标为已完成」与「通过后当前 Chapter 显示已完成、展示标注过的 Sample Solution，刷新后进度还在」在每个进度状态下都断言三个 **Exercise** 的导航按钮 `disabled` 为空，并且能直接切到未完成的 **Exercise**；`ChapterNav.tsx` 只读 `progress` 来显示「已完成」/「已尝试」，不参与 `onSelect` 或禁用判断；`apps/web: Tests 42 passed`。能红：临时去掉 `setProgress(recordRunProgress(...))` 后上述两条进度断言的用例失败（`mutant_exit=1`，见 Comments；WSL 临时副本已还原）。

## Comments

### 2026-12-16 交付初稿（第 1 轮审查前快照；最终口径见下方「第 1 轮审查后的修订」）

**做了什么**

- **草稿**：新增 `apps/web/src/drafts.ts`，每道 **Exercise** 的键固定为 `draft:<exerciseId>`；`App.tsx` 在切题取得题目后用草稿（没有则用 **Starting Code**），编辑时写回该题草稿，空字符串也按草稿保存。工具条加「恢复 Starting Code」按钮：一次点击把编辑器与这道题的草稿都恢复成该题的 **Starting Code**，不动进度与上一次 **Feedback**，**Run** 在途时禁用。
- **进度**：新增 `apps/web/src/progress.ts`，键为 `progress:<learnerId>`，值是 `{ exerciseId: 'passed' | 'attempted' }`；`ChapterNav` 只把进度作为显示（`已完成` / `已尝试`），所有 **Exercise** 始终可点。`App.tsx` 用同一个 `learnerId` 初始化并记录每次 **Run** 完成后的展示状态。
- **Sample Solution**：`apps/server/src/run/route.ts` 在 HTTP 边界把题库的解答作为 `sampleSolution` 只附在 `passed` 响应；其它五种状态一律不带，即使执行器误带也会剥掉。题库加载后每道 **Exercise** 都有非空解答，HTTP 边界不再把 `passed` 降级成 `test_error`。`FeedbackPanel.tsx` 只在 `status === 'passed'` 且响应带 `sampleSolution` 时渲染 **Sample Solution**，文案固定为「这只是其中一种写法」；未通过状态即使误带字段也不展示。
- **题库**：`loader.ts` 把 `--solution--` 的 fenced block 解析成去掉 Markdown fence 的 Rust 源码（与 `--tests--` / `--starting-code--` 一致），缺少 `--solution--` 或 fenced block 为空时在加载时明确报错；只读端点仍不返回 `solution`。`docs/spec.md` §7 补上进度转换与 **Sample Solution** 的展示语义；根 `README.md` 更新当前状态与下一步。
- **测试**：`route.test.ts` 覆盖 `passed` 带 `sampleSolution`、其它五种状态不带/剥掉；`loader.test.ts` 覆盖缺少/空 `--solution--`；真容器集成用例覆盖两种 `judge` 的 `passed` 响应与 `compile_error` 不带；新增前端 `drafts.test.ts`、`progress.test.ts`，并在 `App.test.tsx` / `FeedbackPanel.test.tsx` 覆盖首次访问就会写草稿、空字符串草稿、草稿恢复、刷新、进度显示、未通过不泄露与通过后的展示。

**偏离规格/字面的地方（点名）与澄清**

1. **`sampleSolution` 在 HTTP 边界附上**：服务端 `RunExecutor` 仍只返回不含解答的 **Feedback**，由 `route.ts` 的 `completeFeedback` 在写响应前按 `status === 'passed'` 从题库取 `solution` 附上，并对非 `passed` 做剥离。这样假执行器路径也遵守同一条 HTTP 契约。题库的 `--solution--` 仍只在服务端内部，不进入任何 GET 响应。
2. **进度转换口径**：本张开始前的 `docs/spec.md` §7 只规定了键与值形状，没有规定何时写 `attempted`。本张定义为：`passed` 是完成态、之后失败不降级；`compile_error` / `test_failed` / `timeout` 记 `attempted`；平台错误 `test_error` 与 `quota` 不改进度。本张把这套口径同步写入 `docs/spec.md` §7；若产品要另一种口径，只需改 `progress.ts` 的转换函数。
3. **不本地保存 Sample Solution**：它只随全部通过的那次响应出现，不设单独端点，也不写进 `localStorage`；刷新或切题后进度仍显示「已完成」，但 **Sample Solution** 要再通过一次 **Run** 才会随新响应出现。这与「只随响应附带」的字面一致，本张没有新增 `sampleSolution:<id>` 之类的键。
4. **题库解答必填**：为了让 `passed` 响应永远能带 `sampleSolution`，加载器要求每个 **Exercise** 都有非空 fenced `--solution--`；缺失或为空在加载时明确报错，HTTP 边界不再把 `passed` 降级成 `test_error`（「每个 **Reference Solution** 通过自己的判定」等题库门禁仍归 09）。
5. **进度多显示一个「已尝试」**：`attempted` 是规格给出的值，本张在 **Chapter** 导航里用文字标出它，题型未因此被锁定或禁用；除此之外没有新增任何门禁逻辑。
6. 没有新增依赖，也没有提前实现 09 的题库门禁或修改其它工单的交付。

**怎么验证的（全部在 WSL 原生盘 `/home/panda/code-learn`，先 `sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh`；容器 runtime 为 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # exit=0；executor 116 + server 102 + web 40 = 258 条
pnpm lint ; echo "lint_exit=$?"        # exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # exit=0
```

关键输出：`src/run/route.test.ts (30 tests)`、`src/curriculum/loader.test.ts (25 tests)`、`src/run/realExecutor.integration.test.ts (19 tests，真容器全部执行未跳过)`、`src/__tests__/App.test.tsx (16 tests)`、`src/components/FeedbackPanel.test.tsx (20 tests)`、`src/drafts.test.ts (1 test)`、`src/progress.test.ts (3 tests)`；`packages/executor: Tests 116 passed`、`apps/server: Tests 102 passed`、`apps/web: Tests 40 passed`。

能红记录（均在 WSL 原生盘的临时变更上跑，跑完用 Windows 副本重新同步还原并复绿）：

```sh
# ① 去掉 passed 分支附上 sampleSolution → route.test.ts
#    2 failed | 28 passed；mutant_exit=1
# ② FeedbackPanel 去掉 feedback.status === 'passed' 守卫 → FeedbackPanel.test.tsx
#    5 failed | 15 passed；mutant_exit=1
# ③ App 切题不读 loadDraft(next.id) → App.test.tsx
#    1 failed | 15 passed；mutant_exit=1
# ④ App 不调用 recordRunProgress → App.test.tsx
#    2 failed | 14 passed；mutant_exit=1
```

### 2026-12-16 第 1 轮审查后的修订（实现者记录，Status: in-review）

审查报告：`.scratch/first-release/reviews/08-drafts-progress-and-sample-solution.md`（标准轴必修 0、判据 4；规格轴必修 1（R-01）、判据 4）。人 2026-12-16 对 8 条判据的处置：标准 J-01 已修、J-02 已修、J-03 接受、J-04 接受；规格 J-01 接受、J-02 已修、J-03 接受、J-04 已修。

- **R-01（已修）**：`App.tsx` 的选题 fetch 完成后，若 `loadDraft(next.id)` 为 null，就先 `saveDraft(next.id, next.startingCode)` 再设编辑器内容，不再依赖子组件的受控同步回调来首次落盘。新增 `App.test.tsx`「首次打开没有草稿的 Exercise 也会把 Starting Code 存为草稿，不编辑切走再回来与刷新后仍在」「空字符串草稿不被 Starting Code 覆盖，切走再回来仍是空」；`pnpm --filter @code-learn/web test` → `Tests 42 passed`（4 files）。
- **标准 J-01（已修）**：`apps/server/src/run/contract.ts` 头注释改为「`passed` 的 HTTP 响应必带 `sampleSolution`，执行器层不附带，由 HTTP 边界从题库补上」。
- **标准 J-02（已修）**：`ChapterNav.tsx` 的 `<li>` 删除无消费者的 `data-progress` 属性；进度仍由可见的「已完成」/「已尝试」文字呈现。
- **规格 J-02（已修）**：`loader.ts` 改为要求每个 **Exercise** 都有 `--solution--` 且 fenced block 非空；`ExerciseDocument.solution` 改为 `string`。删掉 `route.ts` 里把 `passed` 整体改成 `test_error` 的缺解答降级分支及对应用例，新增 `loader.test.ts`「缺少 --solution-- 小节时明确报错」。`completeFeedback` 只负责在 `passed` 时附上题库解答、在其它状态剥离误带字段；真实 **Run** 的诊断、输出与耗时不再因题库配置错误被改写。
- **标准 J-03、标准 J-04、规格 J-01、规格 J-03（接受）**：按人 2026-12-16 批示接受——初始化器里的 `getLearnerId()` 是幂等的、`progress.ts` 注释与 §7 的轻度重复暂留、`runExercise` 内部取同一 `learnerId` 暂不改成显式参数、07 既有空诊断提示（不泄露具体 **Hidden Test** 内容）保持不动。
- **规格 J-04（已修）**：偏离说明 2 改成「本张开始前的 §7 只规定形状，本张补充转换口径并同步写入」，并删除初稿里「缺解答落 `test_error`」的过时说法；WSL 副本的未跟踪 `02-sandbox-execution-contract.md` 明确是并行残留，不在本张范围、未触碰。§7 中新增的内容视为本张对技术参考的**规格补充**（写入前只有键与值形状），不是悄悄改规范。

**修订后回归（WSL 原生盘 `/home/panda/code-learn`，先 `sync-to-wsl.sh`；runtime 为 `runc`）**

```sh
pnpm test ; echo "test_exit=$?"        # test_exit=0；executor 116 + server 102 + web 42 = 260 条
pnpm lint ; echo "lint_exit=$?"        # lint_exit=0
pnpm typecheck ; echo "typecheck_exit=$?"  # typecheck_exit=0（三个包）
pnpm build ; echo "build_exit=$?"      # build_exit=0（三个包）
git diff --check ; echo "diff_check_exit=$?"  # diff_check_exit=0
```

关键输出：`src/__tests__/App.test.tsx (18 tests)`、`src/components/FeedbackPanel.test.tsx (20 tests)`、`src/drafts.test.ts (1 test)`、`src/progress.test.ts (3 tests)`、`src/curriculum/loader.test.ts (26 tests)`、`src/run/route.test.ts (29 tests)`、`src/run/realExecutor.integration.test.ts (19 tests，真容器全部执行未跳过)`；`apps/web: Tests 42 passed`、`apps/server: Tests 102 passed`、`packages/executor: Tests 116 passed`。

### 2026-12-16 第 2 轮复审通过（Status: ready-for-human）

复审报告续在 `.scratch/first-release/reviews/08-drafts-progress-and-sample-solution.md`：

- 标准轴 `reviewer-standards-r2`（workbuddy-own/glm-5.3-flash）：通过，新增必修 0、新增判据 0；逐条闭环 R-01 与 8 条判据，复核标准 J-01/J-02、规格 J-02/J-04 的「已修」证据成立，4 条「接受」处置已回填；亲跑 web 42 + server 102 + executor 116 = 260、lint/typecheck/build/diff-check 全 exit 0、runtime `runc`。
- 规格轴 `reviewer-spec-r2`（workbuddy-own/hy4flash）：通过，上一轮唯一必修 R-01 复核关闭，8 条判据的处置核对成立，新增必修 0、新增判据 0；亲跑同一组回归全绿，Windows 与 WSL 的 `App.tsx` / `route.ts` / `loader.ts` / `App.test.tsx` `sha256sum` 一致，阶段 4 未扩大范围。
- 结论：必修清零，原判据全部有处置；交付判据满足，`Status: ready-for-human`。
