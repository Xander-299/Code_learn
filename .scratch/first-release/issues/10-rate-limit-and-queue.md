# 10: 限流与排队

**What to build:** 同一个人按住回车连点运行，系统不会垮，他自己看到的是「排队中」而不是失败。Rust 编译是 CPU 密集的，没有上限时一个人就能把所有人的反馈从一秒变成二十秒。

**Blocked by:** 04

**Status:** ready-for-human

- [x] 同一匿名标识每分钟超过 10 次运行会被限流，且**排队而非拒绝** —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `admission.test.ts`「默认每匿名标识每分钟 10 次…」与 `route.test.ts`「同一个匿名标识一分钟内…」证明前 10 次执行、第 11 次为 `quota` 且带 `Retry-After`；`pnpm --filter @code-learn/web test` 的 `api/run.test.ts`「quota 不是终点…」证明前端保留这次点击、按 `Retry-After` 自动重试并最终拿到真正的 **Feedback**（不是失败）；重试有上限，「异常 Retry-After…」与 App 的「重试预算耗尽…」用例证明异常持续限流时交回「稍后再试」而不是永久挂住。
- [x] 限流触发时前端有明确说法，用户知道该等一会儿 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `App.test.tsx`「quota 触发时显示『排队中』并自动重试…」输出通过；排队时 `role=status` 显示「排队中」「这一分钟的运行次数已达上限」「请稍等」，收到 **Feedback** 前按钮保持禁用且无需重新点击。
- [x] 限流状态与「平台出错」「代码失败」在契约里是不同状态 —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `route.test.ts`「同一个匿名标识…」断言超额响应的 `status` 为 `quota`，且不等于 `test_error` / `test_failed`，仍是含全部 **Feedback** 字段的 HTTP 200 响应；`FeedbackPanel.test.tsx` 既有六种状态的标题与语气断言仍通过。
- [x] 一个用户持续压测时，另一个用户仍能正常拿到反馈 —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `route.test.ts`「一个 Learner 同时积压多次运行时…」让同一 `learnerId` 积压 4 个在途请求，断言只启动 1 个；另一 `learnerId` 在积压未清空时立即启动并拿到 `passed`；`admission.test.ts`「默认全局 2 个槽、单 Learner 最多 1 个…」同样通过。
- [x] 匿名标识由前端生成并持久化，服务端只用它做限流与缓存归属，不建立用户记录 —— 怎么验证：`pnpm --filter @code-learn/web test` 的 `App.test.tsx`「点『运行』把当前题目的代码 POST…」断言响应请求带本地持久化的 `learnerId`、再次调用 `getLearnerId()` 仍是同一个；`api/run.test.ts`「quota 不是终点…」断言多次重试的请求体一致；服务端只有 `admission.ts` 的滑动窗口开始时间与 `realExecutor.ts` 的 worker 归属/超时取消使用 `learnerId`，没有用户表或持久记录。
- [x] 单次 Run 的服务端时限不超过 30 秒，到点返回 `timeout` 的完整 **Feedback**；worker 不再回话时请求不会无限挂住（`docs/spec.md` §2 / §5.2）—— 由工单 04 审查转出（R-02） —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `admission.test.ts`「默认总时限 30 秒…」用 fake timers 证明 29,999ms 仍挂起、满 30,000ms 返回 `timeout` 并取消；`route.test.ts`「执行器永不回话时在时限内返回完整 timeout Feedback…」用可控短时限驱动同一 deadline 路径，关键输出 `status: timeout`、全部 **Feedback** 字段、取消该 `runId`、随后另一 Learner 可用；`realExecutor.test.ts`「cancel 只一次把取消发给…」证明取消会落到带学员前缀的会话且结果记 `timeout`。
- [x] `learnerId` 有长度上限（超长被拒绝），且不同学员同时运行时有全局并发上限，不因一个学员的请求耗尽全部沙箱 —— 由工单 04 审查转出（J-02） —— 怎么验证：`pnpm --filter @code-learn/server test` 的 `route.test.ts`「learnerId 最长 128 个字符…」输出 128 个字符 `200 passed`、129 个字符 `400 invalid_request` 且执行器调用次数不增；`admission.test.ts`「默认全局 2 个槽、单 Learner 最多 1 个…」不传并发选项也证明默认上限；上述并发用例通过。

## Comments

### 2026-12-16 规格洞与主代理确认

规格同时要求「每 `learnerId` 每分钟 10 次，超出**排队而非拒绝**」「只有一个同步执行端点，单次请求最长 30 秒，浏览器只等一个响应」，却没有定义排队进度／等待时长的协议；超额请求等待额度可能超过 30 秒，也不能在同一个同步响应里既告知「排队中」又保留原请求直到执行。实现前已向负责人确认，按以下口径落地（记为对规格字面的补充，不改既有同步端点契约）：

- **服务端限流 + 前端自动排队重试**：每个 HTTP 请求仍受 30 秒时限约束；服务端对超额请求返回独立、完整的 `quota` Feedback。浏览器保留这次点击并显示「排队中」，窗口释放后自动重试，直到拿到真正的 Feedback；不把限流当失败，也不丢弃这次运行。`quota` 仍与 `test_error`（平台出错）、`compile_error` / `test_failed`（代码失败）保持不同状态。
- **全局并发 2、单 `learnerId` 最多占 1**：数值做成配置，默认按此口径；保证一个 Learner 持续压测时仍只有一个槽位被其占用，另一个 Learner 可拿到反馈。

### 2026-12-16 交付（实现者记录）

**做了什么**

- `apps/server/src/run/admission.ts`（新）：按 `learnerId` 的 60 秒滑动窗口记录开始时间、上限 10 次，超额返回 `retryAfterMs` 供 HTTP `Retry-After` 使用；窗口内只留匿名标识与时间戳，不写用户记录。`RunAdmission.execute` 默认全局同时执行 2 个、单 `learnerId` 最多 1 个，队列按到达顺序扫描并跳过已达到单 Learner 上限的请求；排队与执行共用 30 秒 deadline，到点返回完整 `timeout` **Feedback**，执行中的 Run 还会尽力取消底层 worker。
- `apps/server/src/run/route.ts`：校验 `learnerId` 长度上限 128，先做题库存在性检查，再做限流与准入；超额响应 HTTP 200、完整 `quota` **Feedback** 与 `Retry-After` 秒数，不调用执行器；30 秒到点交给 `executor.cancel`。
- `packages/executor/src/workerPool.ts` 新增 `cancelRun`：把该 Learner 的池条目摘掉并关掉旧会话，后续 Run 会起新 worker，不会被卡住的 worker 堵住；`apps/server/src/run/realExecutor.ts` 接上取消并在被取消后把回来的结果归为 `timeout`，避免日志误记成 `test_error`；`apps/server/src/run/executor.ts` 的 `RunExecutor` 增加可选 `cancel`。
- `apps/web/src/api/run.ts`：`runExercise` 遇 `quota` 时调用 `onQueued`、按 `Retry-After` 等待并自动重试同一份请求，直到得到真正的 **Feedback**；`apps/web/src/App.tsx` 与 `FeedbackPanel.tsx` 在有界等待期间显示「排队中」及预计等待秒数，不把限流渲染成失败，也不改进度。
- 测试：`apps/server/src/run/admission.test.ts`、`route.test.ts` 增 4 条、`realExecutor.test.ts` 增 1 条、`apps/web/src/api/run.test.ts`（新）、`App.test.tsx` 增 1 条；`README.md` 的当前状态补上限流、排队与 30 秒时限。

**怎么验证的**

全部在 WSL 原生盘 `/home/panda/code-learn`，先运行 `wsl -d Ubuntu -e sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh`；runtime 一律 `runc`。

```sh
cd /home/panda/code-learn
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0
pnpm test ; echo "exit=$?"        # exit=0；executor 116 + server 132 + web 45 = 293 条通过
```

定向用例（在全量 `pnpm test` 中实际跑过并证明）：

```text
✓ src/run/admission.test.ts (4 tests)
  ✓ 同一匿名标识第 11 次在窗口内被限流；窗口到点即恢复，被限流的尝试不延长窗口
  ✓ 一个 Learner 的积压只占一个槽位，另一个 Learner 仍立即执行并拿到 Feedback
  ✓ 排队与执行共用同一个 deadline；执行中到点先返回 timeout 再取消 worker
✓ src/run/route.test.ts (33 tests)
  ✓ 同一个匿名标识一分钟内前 10 次运行正常执行，第 11 次返回独立的 quota Feedback 与重试等待
  ✓ learnerId 最长 128 个字符；第 129 个字符起按 invalid_request 拒绝，不调用执行器
  ✓ 执行器永不回话时在时限内返回完整 timeout Feedback，取消该 Run，并释放槽位给另一个 Learner
  ✓ 一个 Learner 同时积压多次运行时只占一个槽位，另一个 Learner 在积压未清空时仍拿到 Feedback
✓ src/api/run.test.ts (2 tests)
  ✓ quota 不是终点：按 Retry-After 等待并自动重试同一份请求，最后返回真正的 Feedback
✓ src/__tests__/App.test.tsx (19 tests)
  ✓ quota 触发时显示「排队中」并自动重试；按钮保持禁用，拿到 Feedback 后提示消失且没有丢点击
```

**偏离规格 / 字面的地方（点名）**

1. **「超出排队而非拒绝」落在浏览器，服务端返回 `quota`**：规格只有同步单响应、最长 30 秒，没有排队进度协议；按上文「规格洞与主代理确认」中的负责人选择，服务端立即返回独立、完整的 `quota` **Feedback**，浏览器显示「排队中」并按 `Retry-After` 自动重试。对 Learner 而言这次点击没有丢失、没有变成失败；但新增了 HTTP `Retry-After` 头作为重试提示（**Feedback** JSON 契约未加字段），且一次点击的总等待可超过 30 秒，这是对「单次请求最长 30 秒」的按请求解释。
2. **并发数值**：规格没有给全局/单 Learner 上限数值，采用负责人选择的默认全局 2、单 `learnerId` 1，均为 `RunAdmissionOptions` 配置项。
3. **并发排队到点也落 `timeout`**：没有单独的「平台忙/排队超时」状态，`docs/spec.md` §5.2 只有六种状态；因此等待执行槽位累计撞上同一个 30 秒 deadline 时也返回 `timeout`（界面文案仍按规格指向编译/运行超时、死循环或死锁），而不冒充 `quota` 或 `test_error`。
4. **`learnerId` 长度上限取 128 个字符**（JavaScript 字符串长度；前端 UUID 远低于此值），超长按既有 `invalid_request` 400 拒绝，不引入新的错误码。

### 2026-12-16 第 1 轮审查后的修订（实现者记录）

第 1 轮审查报告：`.scratch/first-release/reviews/10-rate-limit-and-queue.md`（规格轴 1 必修、两轴共 8 判据）。负责人对判据的批示：标准 J-01 已修、J-02 接受、J-03 已修（随 R-01）、J-04 已修、J-05 已修、J-06 已修（随 R-01）、规格 J-07 已修、J-08 保留服务端有界队列并按已修处理（补 API 排队超时测试 + 修正 timeout 文案）。只改了必修 R-01 和批「已修」的判据。

- **R-01 / J-03 / J-06（已修）**：`apps/web/src/api/run.ts` 给一次点击默认最多 6 次自动重试、累计等待上限 65 秒；`Retry-After` 缺失、空白、非数字或 ≤0 时退化为 1000ms，正数至少钳到 1ms。耗尽后交回最后一份完整 `quota` **Feedback**，右栏展示「稍后再试」，排队提示消失、按钮恢复；`onQueued` 返回 `false` 与 `shouldContinue` 在每次等待前后阻止继续重试，`App.tsx` 用 `selectionTokenRef` 保证切题后旧点击不再继续打服务端。上文第 1 条偏离中「不设上限地直到真正 Feedback」按此修订：正常限流仍自动等到反馈，异常持续 `quota` 时有限地降级为可展示的 `quota`，不永久挂住。
- **J-01（已修）**：`contract.ts` 增加 `emptyFeedback` 工厂，`admission.ts` / `route.ts` / `realExecutor.ts` 四处空壳 Feedback 复用它。
- **J-04（已修）**：server 两个测试的轮询助手改用 Vitest `vi.waitFor`；新增 `apps/web/src/api/testSupport.ts` 的 `jsonResponse` 给前端两个测试共用。
- **J-05（已修）**：删掉逐常量的 `toBe`；默认限流窗口与次数、默认全局/单 Learner 并发、默认 30 秒 deadline 都由行为（含 fake timers）证明。
- **J-07（已修）**：`route.test.ts` 限流用例同一时刻再发 2 次被拒请求：`Retry-After` 仍为 55、执行器仍只调用 10 次；推进到窗口结束仍恢复，证明拒绝没有延长窗口。
- **J-08（负责人裁定并已修）**：保留有界服务端并发队列。`admission.ts` 的 `pump` 先让已到 deadline 的排队者按 `timeout` 收尾、不启动其执行器；新增 API 级并发队列超时用例；`FeedbackPanel` 的 timeout 说明改为「排队、编译或运行超过时间上限。平台繁忙时可能排队较久；也可能是代码里有死循环或死锁…」，不再把平台忙只说成学员代码死循环。上文偏离第 3 条中「界面仍只指向编译/运行」按此修订。

**回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`；runtime 一律 `runc`）**

```sh
cd /home/panda/code-learn
pnpm lint ; echo "exit=$?"        # exit=0
pnpm typecheck ; echo "exit=$?"   # exit=0（三个包）
pnpm build ; echo "exit=$?"       # exit=0
pnpm test ; echo "exit=$?"        # exit=0；executor 116 + server 133 + web 49 = 298 条通过
```

定向用例（全量中实际通过）：

```text
✓ src/api/run.test.ts (4 tests)
  ✓ 异常 Retry-After（0、负数、缺失）退化为保守等待；重试次数耗尽后交回最后一份 quota，不永久挂起
  ✓ 累计等待上限与切题信号都能在有界的一刻停止重试，返回可展示的 quota Feedback
✓ src/__tests__/App.test.tsx (21 tests)
  ✓ quota 持续到重试预算耗尽时结束等待：提示消失、按钮恢复并展示「稍后再试」
  ✓ 排队等待中切题后不再重试旧点击，提示与按钮只服务新题
✓ src/run/admission.test.ts (4 tests)
  ✓ 默认每匿名标识每分钟 10 次：第 11 次在窗口内被限流，窗口到点恢复，被拒尝试不延长窗口
  ✓ 默认全局 2 个槽、单 Learner 最多 1 个：积压不挤掉另一个 Learner 的 Feedback
  ✓ 默认总时限 30 秒：到点前仍挂起，满 30 秒返回 timeout 并取消 worker
✓ src/run/route.test.ts (34 tests)
  ✓ 并发槽位被占满时超额 Learner 进入有界队列；同一 deadline 到点返回 timeout 且从未启动执行器
```

### 2026-12-16 第 2 轮复审（reviewer-standards-10-r2 / reviewer-spec-10-r2）

第 1 轮审查报告：`.scratch/first-release/reviews/10-rate-limit-and-queue.md`。第 2 轮由两位全新独立上下文、只读的审查子代理按阶段 4 只做逐条闭环与回归面：标准轴 `reviewer-standards-10-r2`（workbuddy-own/glm-5.3-flash）、规格轴 `reviewer-spec-10-r2`（workbuddy-own/hy4flash）。两轴均复核 R-01 已修成立、8 条判据处置/证据成立（J-02 的「接受」理由已回填），新增必修 0、新增判据 0，结论均为通过。两轴各自在 WSL 原生盘实跑回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` exit=0；`pnpm test` exit=0（executor 116 + server 133 + web 49 = 298 条通过）。未做真实浏览器手工端到端与公网部署。收尾：`Status` 代填为 `ready-for-human`，交负责人合并/发布。
