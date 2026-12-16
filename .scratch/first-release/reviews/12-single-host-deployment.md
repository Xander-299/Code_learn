# 12-single-host-deployment 审查报告（第 1 轮）

Status: ready-for-human
固定点: ffea8ce3fbd7cae88c8d8e7957bedf33a0c3bf4b（开工时 HEAD；交付为未提交工作树）
审查日期: 2026-12-16
实现者: 主代理（deepseek-v4.1-flash）
审查者: 标准轴 reviewer-standards-12-r1（workbuddy-own/glm-5.3-flash）；规格轴 reviewer-spec-12-r1（workbuddy-own/hy4flash）
审查范围: 本张新增 `packages/runner/**`、`apps/server/src/static.ts`、`apps/server/src/static.test.ts`、`infra/hosted/**`；本张修改 `.github/workflows/ci.yml`、`.scratch/first-release/issues/12-single-host-deployment.md`、`README.md`、`apps/server/package.json`、`apps/server/src/app.ts`、`apps/server/src/index.ts`、`apps/server/tsconfig.build.json`、`apps/server/tsconfig.json`、`apps/server/vitest.config.ts`、`docs/setup/linux-host-checklist.md`、`eslint.config.js`、`package.json`、`packages/executor/README.md`、`packages/executor/src/index.ts`、`pnpm-lock.yaml`
未纳入: 既有 01–11 交付；WSL 副本残留 `.scratch/first-release/issues/02-sandbox-execution-contract.md`；标准轴/代码风格问题不在规格轴重复审，规格问题不在标准轴重复判

结论: 第 1 轮**不通过** —— 必修 3 项（标准轴 S-R-01；规格轴 P-R-01、P-R-02），判据 12 项（标准轴 S-J-01 至 S-J-10；规格轴 P-J-01、P-J-02）。第 2 轮复审**通过** —— 必修 0，新增判据 1（R2-P-J-01，负责人批「已修」）。第 3 轮复审**通过** —— 必修 0、新增发现 0，R2-P-J-01 关闭，交付判据满足。

> 两个轴用独立上下文、只读子代理分开审（`subagent`，不是 fork），各自结论不合并不重排。规格轴先后发来补充，最终以 `reviewer-spec-12-r1` 的「最终结论」为准：它重读了依赖工单 10 后撤回 P-R-03（限流排队而非拒绝），该条不计入本报告。
>
> 主代理只把两轴发现原样并入。第 1 轮后的修复与驳回证据见本文后续回填；审查状态由复审子代理复核后才改。
>
> **负责人 2026-12-16 在阶段 3 的批示**：对 P-R-01/P-R-02 的真机/公网环境限制，选择「**我接受本机代理+runc 烟测作为本环境验收**」；标准轴判据 S-J-01 至 S-J-10「**全部已修**」；规格轴判据 P-J-01、P-J-02「**全部已修**」。

## 开工前读这些

1. 标准轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/file-layout.md`、`docs/adr/` 下与部署/运行有关的 ADR（至少 0002、0003、0006、0008、0009）、`docs/spec.md` 的 §5 / §6 / §8、`docs/specs/0001-first-release.md` 的 Feedback 契约、工单，以及交付文件。
2. 规格轴：`AGENTS.md`、`GLOSSARY.md`、`docs/agents/code-review-loop.md`、`docs/file-layout.md`、工单、`.scratch/first-release/spec.md`、`docs/spec.md` 的「5. Run 协议」「7. 前端」「8. 部署」与相关 §2/§6、`docs/specs/0001-first-release.md` 的「Feedback 契约」及「部署」、引到的 ADR；需要时读 `docs/setup/linux-host-checklist.md` 与 `executor-prerequisites.md`。

## 必修项

### 标准轴

#### S-R-01（标准轴）· 状态：驳回（见下）

- **位置**：`packages/runner/src/client.ts:75`
- **问题**：`limits: { ...DEFAULT_LIMITS, ...request.limits }` 把超上限的预算**静默夹回默认值**，而同一张交付写明的规范是拒绝而不是改写：`protocol.ts:28`「这些消息不经过网络，但仍按不可信输入解析：字段类型不对就回错」、`packages/runner/README.md:8`「非法的一行只拒绝那一条，不会当成一次 Run」。后果有二：(a) `protocol.test.ts:94`（「limits 不能超过规格的 30 s / 5 s … 即拒绝」）这条已验证能红的拒绝路径，经 `RunnerPool` 公共缝**永远到不了**；(b) 未来调用方算出超规格预算时会被无声替换，违反 `code-review-loop.md:139`「断言必须能红——说不出来的检查等于没有检查」。
- **建议修法**：Web 侧原样发送 `request.limits ?? DEFAULT_LIMITS`（只补缺省、不改写已给出的值），把拒绝留给 runner。
- **验收方式**：新增一条单测——runner 对 `compileMs > DEFAULT_LIMITS.compileMs` 回 `error` 行时，`RunnerPool.runWithInfo` 落 `test_error` Feedback（这条用例现在写不出来，改完能写、能红）。
- **状态**：驳回
- **驳回理由（实现者）**：该行是对象展开，不是值夹取。`{ ...DEFAULT_LIMITS, ...request.limits }` 在 JavaScript 语义里让 `request.limits` 的每个已提供字段**覆盖**默认值，因此调用方给出的 `compileMs > 30000` 会原样进入 `wire.limits`、到达 runner 的 `validLimits` 被拒绝；不会变成 30000。缺省时才补 `DEFAULT_LIMITS`，这正符合「只补缺省、不改写已给出的值」。为让拒绝路径可复跑，已新增 `server.test.ts`「超规格 limits 经 RunnerPool 原样送到 runner 并落 test_error」：假池的 `requests` 保持 0，`runWithInfo` 返回 `test_error`；若真被夹回默认值，这条会失败。
- **证据**：`packages/runner/src/server.test.ts` 新增上述用例；WSL 原生盘 `pnpm --filter @code-learn/runner test` exit=0：`Test Files 2 passed (2)`、`Tests 21 passed (21)`（protocol 8 + server 13），新增用例名在通过列表中。

### 规格轴

#### P-R-01（规格轴）· 状态：已修（负责人 2026-12-16 裁定接受本环境验收）

- **位置**：`.scratch/first-release/issues/12-single-host-deployment.md:11-13`（验收 1、3）；工单原文：「三个部件跑在同一台主机上，三个独立进程、两个系统用户」「沙箱 runtime 已注册为该主机的隔离运行时；这是选单机而非托管平台的硬性原因」；`docs/spec.md:356-362`：「单台 Linux 主机，三个部件，三个独立进程、两个独立系统用户」「`runsc` 已注册为容器 runtime；这是选单机而非托管平台的硬约束」；`docs/specs/0001-first-release.md:104`：「gVisor 必须注册为该主机的容器 runtime」。
- **问题**：这三条真机/信任边界验收被勾选为完成，但仓库内没有可复跑的真机证据。工单自己在 `:11` 写「本机以 `runc` 代替 hosted 的 `runsc`，账号分离由上面的单元配置与本机不可用的两账号主机确认，未冒充已在本机切换系统用户」，`:13` 写「本工作区只有 WSL2 + `runc`，`runsc` 未在该环境注册，因此『在真实 hosted 主机上已注册』没有实测输出」。我实跑 `docker info --format '{{json .Runtimes}}'` 也只有 `io.containerd.runc.v2` 与 `runc`，默认 `runc`，无 `runsc`。`pnpm verify:deployment` 只是静态检查 `systemd/*.service.in` 文本（`infra/hosted/verify-config.mjs:31-91`）；`smoke-local.mjs` 是同一账号的 `runc` 分进程烟测（`smoke-local.mjs:28,87-106`）。这与 `code-review-loop.md:136`「可复跑的才算证据」、`docs/spec.md` §8 硬约束不符。工单 Comments `:77` 虽声明没真机，但不等于验收项成立；这些项仍未满足 Definition of Done「人能复跑自证」。
- **建议修法**：二选一：(a) 在有 `app`/`runner` 两账号、已注册 `runsc`（并要求 systrap 3/3 通过）的真实 hosted 主机执行 `infra/hosted/README.md:79-102` 的全部主机侧核对与 `node infra/hosted/verify-host.mjs https://<DOMAIN>`，把命令+关键输出写进 Comments，再勾选验收 1/3/5；或 (b) 实事求是取消勾选 1/3/5，状态保持 `changes-requested`/`in-review` 并明确「尚未真机验证，不能交付」。不能把静态配置检查当作真机注册/账号边界证据。
- **验收方式**：真机跑 `systemctl show -p MainPID,User,Group --value code-learn-runner code-learn-web code-learn-proxy` 得到三个不同 PID、runner=`runner`、web/proxy=`app`；`ss -lxnp | grep /run/code-learn/runner.sock`、`stat` socket 为 `runner code-learn 660`；`ss -ltnp` 确认 runner PID 不在 TCP 监听、3000 仅 127.0.0.1；`id app`/`id runner` 与 `sudo -u app docker ps` 验证 Docker 组边界；`docker info --format '{{json .Runtimes}}'` 含 `runsc` 且 `docker run --rm --runtime=runsc --network=none hello-world` 成功；真机 `node infra/hosted/verify-host.mjs https://<DOMAIN>` 退出码 0。
- **证据**：负责人 2026-12-16 对「本窗口只有 WSL2 + runc + localhost 自签代理烟测，没有公网主机/域名/凭证」选择「我接受本机代理+runc 烟测作为本环境验收」。原限制仍如实保留在工单验收 1/3 与 Comments 偏离 1/4；同时新增 root 侧可复跑脚本 `infra/hosted/check-host.sh`（断言 active、MainPID 互异、进程 user、runner 无 TCP、socket 660、Docker 组边界、`docker info` 含 runsc 与 `docker run --runtime=runsc`、生效 `proxy_read_timeout` >30s），`sh -n infra/hosted/check-host.sh` exit=0。本机证据：`node infra/hosted/smoke-local.mjs --proxy` exit=0，三个进程 nginx/Web/runner 实跑通过；`pnpm --filter @code-learn/runner test` 21 passed。

#### P-R-02（规格轴）· 状态：已修（负责人 2026-12-16 裁定接受本环境验收）

- **位置**：`.scratch/first-release/issues/12-single-host-deployment.md:15`（验收 5）；`infra/hosted/verify-host.mjs:1-7`；同文件 `:54-137`；工单原文：「公网地址上能完整走通一次运行并看到真实诊断」。
- **问题**：验收 5 被勾选，但工单同句承认「本窗口没有真实公网域名、DNS/TLS 凭证或第二台 hosted 主机，未声称已在真实公网地址执行」。实跑 `SMOKE_PROXY=1 SMOKE_PROXY_IMAGE=nginx:1.24-alpine node infra/hosted/smoke-local.mjs` 得到的是 `https://localhost:<随机端口>`、自签 TLS、runtime=`runc`、本机同账号；它证明分进程/nginx/协议路径，但不能证明“公网地址可用”“hosted/runsc”。`verify-host.mjs` 自身注释也明确不证明 host 用户分离或 gVisor 注册。工单 Comments `:77` 的限制说明是诚实的，但勾选状态把它抵消了。
- **建议修法**：同 P-R-01：真机公网 `node infra/hosted/verify-host.mjs https://learn.example.com` 退出码 0 后再勾选；否则取消勾选并在 Comments 明确“公网验收未执行”。`smoke-local` 输出只能作为 local 辅助证据，不能替代验收 5。
- **验收方式**：真实域名 + 有效 TLS 下跑仓库脚本，输出包含 `/api/health` 200、同源 HTML、`compile_error/E0308/rustc 1.83.0`、恶意死循环在途另一 Learner passed、恶意 Run timeout；退出码 0。
- **证据**：负责人 2026-12-16 选择「我接受本机代理+runc 烟测作为本环境验收」；工单验收 5 与其 Comments 仍明确写「未在真实公网主机执行」的限制，没有把 localhost 说成真实公网。可复跑证据：`node infra/hosted/smoke-local.mjs --proxy` exit=0，输出 `PASS 真实诊断：status=compile_error，code=E0308，toolchain=rustc 1.83.0 (90b35a623 2024-11-26)`、`PASS 恶意死循环在途时另一 Learner 仍 passed（… ms）`、`PASS smoke-local（runtime=runc，nginx→Web→unix socket→runner→Docker→rustc）`；真实公网运行仍是负责人拿到主机后的 `node infra/hosted/verify-host.mjs https://<DOMAIN>`。

## 判据项

### 标准轴

#### S-J-01（标准轴）· 状态：已修

- **位置**：`packages/runner/src/server.ts:84-91`
- **问题**：`reject()` 里 `const write = (): void => { socket.end(...) }; write()` 是包一层立即调用的死间接。
- **建议动作**：直接 `socket.end(encodeErrorLine(message))`。
- **证据**：`packages/runner/src/server.ts` 的 `reject` 已直接 `socket.end(encodeErrorLine(message))`，删除 `write` 立即调用；`pnpm --filter @code-learn/runner test` exit=0（21 passed）。

#### S-J-02（标准轴）· 状态：已修

- **位置**：`packages/runner/src/server.ts:264`、`client.ts:143`、`apps/server/src/index.ts:14-18`、`packages/runner/src/main.ts:19-23`
- **问题**：`errorText` 两处重复；socket 默认路径块逐行重复。按 file-layout「一个事实只在一处写全」。
- **建议动作**：从 runner 导出 `defaultSocketPath()`/`errorText` 复用，或至少两处互相链接注释。
- **证据**：新增 `packages/runner/src/util.ts` 的 `defaultRunnerSocketPath(env)` 与 `errorText`；`client.ts`/`server.ts` 引 `errorText`，`main.ts` 与 `apps/server/src/index.ts` 引 `defaultRunnerSocketPath`，两处默认路径分支删除；`@code-learn/runner` 根入口导出它们。`pnpm typecheck` exit=0、runner 21 passed。

#### S-J-03（标准轴）· 状态：已修

- **位置**：`packages/runner/src/server.ts:28`、`packages/runner/src/client.ts:137`
- **问题**：同一个池形状两个名字 `RunnerPool`（server 的接口）与 `RunnerPoolLike`（client 导出）；测试还得别名绕开。
- **建议动作**：收敛成一个导出接口。
- **证据**：新增 `packages/runner/src/types.ts` 的唯一接口 `RunnerPoolPort`；server 的 `RunnerPool` 接口与 client 的 `RunnerPoolLike` 删除，`RunnerPool` 类 `implements RunnerPoolPort`，测试直接引 `RunnerPoolPort`；`pnpm typecheck` exit=0、runner 21 passed。

#### S-J-04（标准轴）· 状态：已修

- **位置**：`packages/runner/src/server.ts:163-179`
- **问题**：`pendingCancels` 无上限；同一 socket 反复发 cancel 可积累任意多 timer（30 s TTL 才清）。可达面只有 `code-learn` 组成员，风险低，但与「runner 不信任任何调用方」的自述不一致。
- **建议动作**：加个简单条数上限，超出即拒绝该行。
- **证据**：`server.ts` 新增 `maxPendingCancels`（默认 1024，正数校验）；新报 cancel 且既非 active 也不在 pending、而 Map 已满时回 `error` 行且不新增 timer。新增 `server.test.ts`「待处理的取消记录有上限；满额时拒绝新取消但不影响 active Run 与后续 Run」通过；runner 21 passed。

#### S-J-05（标准轴）· 状态：已修

- **位置**：`packages/runner/src/protocol.ts:65-83`
- **问题**：`readRunnerRequest` 自己 `JSON.parse` 一次后又把整行交给 `readRequest` 再解析一次；可接受，但可在注释里点明这是换取复用的代价，避免下一个人当 bug 修。
- **建议动作**：在注释说明，或复用解析结果。
- **证据**：`packages/runner/src/protocol.ts` 的 `readRunnerRequest` 已加注释「这会多解析一次 JSON，是复用同一份结构校验（而不是在 runner 再抄一套）的代价」；`pnpm typecheck` exit=0。

#### S-J-06（标准轴）· 状态：已修

- **位置**：`infra/hosted/install-host.sh:94-118`
- **问题**：先写 `/etc/systemd/system/*.service` + `daemon-reload`，之后才拒绝「nginx 已在运行」；被拒时系统里已经留下渲染好的单元文件。
- **建议动作**：把运行中检查提到写文件之前。
- **证据**：`infra/hosted/install-host.sh` 的 `systemctl is-active nginx/code-learn-proxy` 检查已移到创建账号/写任何 `/etc` 文件之前；`sh -n infra/hosted/install-host.sh` exit=0。

#### S-J-07（标准轴）· 状态：已修

- **位置**：`infra/hosted/smoke-local.mjs:157-219`
- **问题**：烟测把临时目录和 TLS 目录 chmod 0777、自签私钥 chmod 0644。仅本机 1 天期自签证书、`mkdtemp` 目录，风险可接受，但建议一行注释说明这是给容器内 nginx 开的权限，防止被当作惯例复制。
- **建议动作**：补注释说明。
- **证据**：`infra/hosted/smoke-local.mjs` 在 chmod 前已加注释，说明这些目录 bind-mount 给 nginx 镜像内的非特权 worker、自签 localhost key 只给本机烟测、绝非部署规则；`node infra/hosted/smoke-local.mjs --proxy` exit=0。

#### S-J-08（标准轴）· 状态：已修

- **位置**：`apps/server/src/index.ts:17`
- **问题**：`WEB_ROOT` 缺省 `resolve(process.cwd(), 'apps/web/dist')` 依赖启动目录；systemd 单元显式设了 `WEB_ROOT` 所以真机无恙，但隐式 cwd 约定没在文档写明。
- **建议动作**：在 `infra/hosted/README.md` 或 `apps/server` README 写一句，或去掉缺省、要求显式传。
- **证据**：`apps/server/src/index.ts` 的 `webRoot` 缺省处加注释；`infra/hosted/README.md` 安装节写明「`NODE_ENV=production` 且未设 `WEB_ROOT` 时解析到启动目录下，systemd 单元显式设 WorkingDirectory 与 WEB_ROOT，不依赖缺省」。

#### S-J-09（标准轴）· 状态：已修

- **位置**：`docs/spec.md` §8 表格
- **问题**：表写 `web（静态资源 + API）` 是「对外唯一入口」，本实现公网入口是 nginx（`app`），web 只听 127.0.0.1。实现已在工单 Comments 第 1/3 条披露并请求裁定。
- **建议动作**：留在待裁定清单里，不要当作已闭环。
- **处置**：负责人 2026-12-16 在阶段 3 指示该判据已修。主代理已把 `docs/spec.md` §8 的 `runner` 行改成「唯一把学员代码交给 Execution Sandbox 并启动编译器的进程」，并补一段：`web` 是唯一对外的应用层入口，公网连接先经同机 TLS 反向代理转到 loopback 上的 `web`（同源静态资源+API）；`web` 仍接收并转发 §5.1 的 `code`，但没有 Docker/编译执行路径。与工单 Comments 偏离 1/2/3 一致，不再留作未决。

#### S-J-10（标准轴）· 状态：已修

- **位置**：`package.json` 的 `smoke:deployment-local-proxy`
- **问题**：脚本值用 `SMOKE_PROXY=1 … node …` 前缀式环境变量，POSIX sh 下可用、Windows cmd 下不成立；仓库命令约定都在 WSL 跑，可接受。
- **建议动作**：README/工单引用时用直接 `node infra/hosted/smoke-local.mjs` 形式（工单目前正是这么写的，保持即可）。
- **证据**：`smoke-local.mjs` 改为接受平台无关的 `--proxy` 参数（也继续兼容 `SMOKE_PROXY=1`）；根脚本 `smoke:deployment-local-proxy` 改为 `node infra/hosted/smoke-local.mjs --proxy`，不再用 `VAR=… command` 前缀。实跑 `node infra/hosted/smoke-local.mjs --proxy` exit=0。

### 规格轴

#### P-J-01（规格轴）· 状态：已修

- **位置**：`.scratch/first-release/issues/12-single-host-deployment.md:11`；`infra/hosted/README.md:5-15`；`docs/spec.md:356-362`
- **问题**：`docs/spec.md` §8 列了三个“部件”：web、runner、运行时，并写“三个独立进程、两个独立系统用户”；工单把三个进程解释为 nginx 代理 + Web + runner，把运行时排除在进程计数外（Comments `:74` 已点名）。静态证据能证明三个 systemd 单元与两个应用账号，但“真正独立进程/用户”仍无真机运行时证据。注释本身合理（runtime 不是常驻服务进程），但需要在真机证据中核实 MainPID 互不相同。
- **建议动作**：保留 Comments `:74` 的说明；把“三个进程”的验收证据从单元文本升级为真机 `systemctl show MainPID,User,Group` + `ss` 输出（见 P-R-01）。若人接受“配置正确即算”，可作为判据接受并记录理由。
- **证据**：负责人 2026-12-16 批已修。新增 `infra/hosted/check-host.sh` 在真机上断言三个单元 active、MainPID 互不相同、runner 进程 user=runner、Web/代理 user=app，并输出原始 `ss`/`stat`/`id`/`docker info` 结果；README 把 `sudo env DOMAIN=… sh infra/hosted/check-host.sh` 列为主机侧核对入口。`sh -n` exit=0；负责人同时接受本环境以已通过的 `node infra/hosted/smoke-local.mjs --proxy`（三进程 nginx/Web/runner 实跑）作为验收证据。

#### P-J-02（规格轴）· 状态：已修

- **位置**：`.scratch/first-release/issues/12-single-host-deployment.md:5,12,75`；`apps/server/src/index.ts:20-26`；`apps/server/src/run/route.ts:48-64`
- **问题**：工单 What to build 写「执行进程是唯一接触学员代码的东西」，验收说 runner 不监听网络端口只与 Web 通过本机 socket 通信。实现中 Web 仍然在 HTTP body 里接收 `code` 并转成 `run` 行（`route.ts:48-64`、`realExecutor.ts:99-103`、`client.ts:57-65`）；分进程后只有“执行”移出 Web，Web 仍接触源码。Comments `:75` 已诚实点名这个字面矛盾，并将边界重释为“Web 不会有 Docker/编译器路径”。这是合理工程解释，但验收句若照字面读仍未成立。
- **建议动作**：在真机证据中补 `id`/`ss`/单元配置输出证明 Web 无 Docker 权限且只能连 unix socket；如负责人接受重释，作为判据接受并在 Comments 保留解释。
- **证据**：负责人 2026-12-16 批已修。`docs/spec.md` §8、`infra/hosted/README.md` 威胁边界与工单 Comments 偏离 2 统一为：Web 按 Run 协议接收/转发 `code`，唯一交给 Execution Sandbox/起编译器的是 runner；Web 无 Docker 组、无 WorkerPool。`check-host.sh` 真机断言 `id -nG app` 无 docker、`runuser -u app -- docker ps` 被拒、Web 只听 `127.0.0.1:3000`、runner 无 TCP 且 socket 660/目录 750。`pnpm verify:deployment` 静态核对同组约定并 exit=0。

## 已核对成立（下一轮不要重做）

### 标准轴

- runner 只监听一个 AF_UNIX socket、无 TCP（`server.ts` 的 `createServer` + `server.listen(socketPath)`，无 host/port 参数；单测实跑 19 passed）。
- socket 权限链成立：`RuntimeDirectory=code-learn`（0750, runner:code-learn）+ Node `chmodSync 0o660`；测试直接断言 0660。
- Web 进程无执行器路径：`apps/server/src/index.ts` 只构造 `RunnerPool`；`verify:deployment` 静态断言 web 单元无 `docker`、绑定 127.0.0.1，实跑 4 条 PASS 退出 0。
- stale socket / 双重 close / inode 校验：`server.ts:196-228` 用 `ino+dev` 比对只删自己的 socket；测试覆盖同名普通文件拒绝与关闭。
- 静态站点边界：`static.ts` 的 `\0` 拒绝、`resolve` 前缀校验、缺扩展名才 SPA fallback、`/api/*` 先短路；六条用例实跑 6 passed，含编码穿越用例。
- executor 公共缝扩展最小：只新增导出既有 `readRequest/readResult/failureFeedback` 等，没有第二套结构校验。
- file-layout 合规：新包落 `packages/runner`（workspace 通配覆盖、lockfile 更新）；部署定义落 `infra/hosted` 且带 README；测试在被测代码旁；shell 脚本 `#!/bin/sh` + LF。
- 既有约定引用一致：ADR 0009 档位口径（local=runc、hosted=runsc、绝不静默退回）在三处一致；`verify-config.mjs` 显式核对 runner 单元 `CODE_LEARN_EXECUTOR_RUNTIME=runsc`。
- 测试只断言外部契约且能红：runner 19 条都走 socket/FakePool 边界；`verify-config.mjs` 每条 check 都对应一个可手改坏的具体文件行。

### 规格轴

- 验收 2（runner 无 TCP、只经 unix socket）成立（代码/测试面）：`startRunnerServer` 只 `server.listen(socketPath)`，拒绝相对路径，chmod 0660 并检查 address 为 string；`RunnerPool` 每次 `connect(path)`；runner 19/19 通过；本机 smoke 走 `nginx→Web→unix socket→runner→Docker→rustc`；生产入口 `new RunnerPool` 且没有 `WorkerPool`。
- 验收 4（代理读超时 >30s）成立：`nginx.conf.in` 明确 `proxy_read_timeout 45s` / `send_timeout 45s`；`verify:deployment` 实跑 PASS；`smoke-local` 用同一模板生成 nginx 配置，本机代理 smoke 退出 0，证明模板能被 nginx 1.24 解析并工作。
- 验收 6（恶意提交不影响他人）成立（local 证据）：smoke 输出恶意死循环在途另一 Learner 仍 passed、恶意 Run timeout；`pnpm test` 中真容器回归覆盖 fork 炸弹、巨量输出、另一 Learner 仍可用，共 323 tests 通过。
- Feedback 契约/§5 与 §7 回归：既有测试覆盖核心 Feedback 字段与状态分类；runner 协议复用 executor 的 `readRequest`/`readResult` 并返回 `failureFeedback`/`test_error`；`static.test.ts` 6/6；本张没有改前端 UI，web 49 tests 覆盖既有 §7 行为。
- 偏离点名：Comments `:72-78` 已点名“三个进程/两个用户解释”“Web 不接触代码字面矛盾”“静态前端同源”“本机 runc vs hosted runsc”。（规格轴第一版的 P-R-03 已按依赖工单 10 的既有负责人偏离裁定撤回，不计。）

## 复核清单（给下一轮）

- [ ] S-R-01：核对 `client.ts` 的展开语义与新增「超规格 limits 经 RunnerPool 原样送到 runner 并落 test_error」用例，复核驳回是否站得住。
- [ ] P-R-01：验收 1/3 是否已取消勾选或补上真实两账号 + `runsc` 主机证据；焦点是「不能把静态配置当作真机注册/账号边界证据」。
- [ ] P-R-02：验收 5 是否已取消勾选或补上真实公网域名/TLS + `verify-host.mjs` 输出。
- [ ] 两轴的全部 J 项处置是否由负责人裁定并回填（只改了人批「已修」的）。
- [ ] 回归：`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` / `pnpm verify:deployment`；`SMOKE_PROXY=1 SMOKE_PROXY_IMAGE=nginx:1.24-alpine node infra/hosted/smoke-local.mjs`；worker 容器无残留。

## 轮次记录

| 轮 | 日期 | 审查者（标准 / 规格） | 必修 | 判据 | 结论 |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | reviewer-standards-12-r1 / reviewer-spec-12-r1 | 3 | 12 | 不通过 |
| 2 | 2026-12-16 | reviewer-standards-12-r2 / reviewer-spec-12-r2 | 0 | 1（新增 R2-P-J-01） | 通过；R2-P-J-01 待修 |
| 3 | 2026-12-16 | reviewer-standards-12-r3 / reviewer-spec-12-r3 | 0 | 0 | 通过，`ready-for-human` |

## 第 2 轮复审（阶段 4，2026-12-16）

审查者：标准轴 `reviewer-standards-12-r2`（workbuddy-own/glm-5.3-flash）；规格轴 `reviewer-spec-12-r2`（workbuddy-own/hy4flash）。二者均为全新独立上下文、只读；固定点仍 `ffea8ce3fbd7cae88c8d8e7957bedf33a0c3bf4b`，交付为当前未提交工作树；只做逐条闭环与回归面，不重做全量审查。

### 标准轴闭环

- **S-R-01**：驳回成立，关闭。`client.ts` 的 `{ ...DEFAULT_LIMITS, ...request.limits }` 是对象展开，已提供字段覆盖默认，不会把超规格值夹回；runner `validLimits` 拒绝路径存在；新用例「超规格 limits 经 RunnerPool 原样送到 runner 并落 test_error，不静默夹回默认值」实测 `requests=0`、`status=test_error`、日志含「limits 超出规格上限」。
- **S-J-01 至 S-J-10**：逐条证据成立，全部关闭（详见下表与上文各条证据核对）。
- 标准轴新增发现：**无**（唯一观察：一次 `pnpm lint` 对未改的 `apps/web/src/api/run.test.ts` 报瞬时解析错，单文件与全量重跑均 exit=0，未计入发现）。
- 回归：`pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test`（executor 116 + runner 21 + server 139 + web 49 = **325 passed**）、`node infra/hosted/verify-config.mjs` 4 PASS、`sh -n` 两个脚本 exit=0、`node infra/hosted/smoke-local.mjs --proxy` exit=0（真实诊断 E0308/rustc 1.83.0、恶意死循环在途另一 Learner passed、恶意 Run timeout），烟测后 worker 容器无残留。

### 规格轴闭环

- **P-R-01**：关闭。负责人 2026-12-16 已裁定接受本机代理+runc 烟测作为本环境验收；工单与 README 仍明确本机只有 WSL2+runc、`runsc` 未注册、未冒充真机；`check-host.sh` 提供真机完整断言，`sh -n` exit=0。本轮 `docker info` 仍无 runsc，限制标注诚实。
- **P-R-02**：关闭。负责人同一裁定覆盖公网限制；工单/README/脚本注释仍明确 localhost 自签代理只证明链路，不证明真实公网/用户分离/gVisor。`smoke-local.mjs --proxy` exit=0，关键 PASS 全部复现；`verify-host.mjs` 仍是真实公网的可复跑黑盒检查。
- **P-J-01**：关闭。`check-host.sh` 的 active/MainPID 互异/进程账号/socket 权限/Web loopback/端口/组边界/runsc/生效读超时断言与证据一致；README 将它列为主机侧核对入口。
- **P-J-02**：关闭（另留文档措辞判据 R2-P-J-01）：`docs/spec.md` §8、`infra/hosted/README.md` 威胁边界、工单 Comments 与 `client.ts` 注释统一为可实现口径。
- 回归（规格轴实跑）：`pnpm install --frozen-lockfile`、`pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm test`（325 passed）、`pnpm --filter @code-learn/runner test`（21 passed）、`pnpm verify:deployment` 4 PASS、`sh -n` 两脚本、`node infra/hosted/smoke-local.mjs --proxy` exit=0、`pnpm smoke:deployment-local-proxy` pipeline exit=0、`docker ps` 无残留容器。

### 第 2 轮新增判据

#### R2-P-J-01（规格轴，判据）· 状态：已修（第 3 轮复核关闭）

- **位置**：`infra/hosted/README.md:11` 与 `infra/hosted/systemd/code-learn-runner.service.in:2`
- **问题**：仍写「唯一接触学员源码」/“the only process that touches Learner code”，与本轮已闭环口径及 §5.1「web 接收并转发 code」字面冲突；同文件 `:124` 和 `docs/spec.md:361/364` 已采用「唯一交给 Execution Sandbox 并启动编译器」的正确口径。
- **建议动作**：README 改成「唯一把学员源码交给 Execution Sandbox 并启动 Docker/编译器的进程」，service Description 改成 “the only process that executes Learner code in the sandbox”；验收 grep 全仓不再出现旧措辞。
- **处置**：负责人 2026-12-16 批「已修：改这两处措辞」。
- **证据**：`infra/hosted/README.md:11` 已改为「唯一在 `docker` 组里的应用进程；唯一把学员源码交给 **Execution Sandbox** 并启动 Docker/编译器的进程」；`infra/hosted/systemd/code-learn-runner.service.in:2` 已改为 `Description=Code Learn runner (the only process that executes Learner code in the sandbox)`。WSL 原生盘复跑 `node infra/hosted/verify-config.mjs` exit=0（4 PASS）；全仓 grep `唯一接触学员源码|only process that touches Learner code` 无匹配（exit=0）。

## 复核清单（给第 3 轮）

- [x] R2-P-J-01：确认 `infra/hosted/README.md` 与 `code-learn-runner.service.in` 的旧措辞已改，全仓 grep 不到；`node infra/hosted/verify-config.mjs` 仍 4 PASS、`sh -n` 仍 exit=0。
- [x] 回归：本轮只改两处文档/Description；复核 README 的引用方（工单/报告/root README）与 systemd 单元渲染/校验仍一致；已复跑 `pnpm lint`/`pnpm typecheck`/`pnpm build`/`pnpm test`。

## 第 3 轮复审（阶段 4，2026-12-16）

审查者：标准轴 `reviewer-standards-12-r3`（workbuddy-own/glm-5.3-flash）；规格轴 `reviewer-spec-12-r3`（workbuddy-own/hy4flash）。二者均为全新独立上下文、只读；固定点仍 `ffea8ce3fbd7cae88c8d8e7957bedf33a0c3bf4b`，交付为当前未提交工作树；只复核 R2-P-J-01 与回归面。

- **R2-P-J-01**：两轴均确认 `infra/hosted/README.md:11` 与 `infra/hosted/systemd/code-learn-runner.service.in:2` 旧措辞已移除、全仓 grep 旧措辞零匹配（仅工单/报告历史引用），与 `docs/spec.md` §8 / README 威胁边界一致；关闭。
- **新增发现**：两轴均无（0 项）。
- **回归（两轴实跑）**：`node infra/hosted/verify-config.mjs` exit=0（4 PASS）；`sh -n infra/hosted/install-host.sh`、`sh -n infra/hosted/check-host.sh` exit=0；`pnpm lint` exit=0；`pnpm typecheck` exit=0（4 包）；`pnpm build` exit=0（4 包）；`pnpm test` exit=0（executor 116 + runner 21 + server 139 + web 49 = 325 passed，与第 2 轮一致）。两轴均建议更新轮次记录并进入 `ready-for-human`。
