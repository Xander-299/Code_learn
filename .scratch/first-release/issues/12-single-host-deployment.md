# 12: 单机部署

**What to build:** 一台 Linux 主机上把整套东西跑起来，公网地址可用，学员能完成一次真实的「改代码 → 看反馈」。

关键是信任边界：**执行进程是唯一接触学员代码的东西**，它一旦被攻破，Web 进程与其持有的凭据不该跟着倒。

**Blocked by:** 10

**Status:** ready-for-human

- [x] 三个部件跑在同一台主机上，**三个独立进程、两个系统用户**：Web 与执行器不同用户 —— 怎么验证：`pnpm verify:deployment` 退出码 0，四行 `PASS` 含「two application accounts: web+proxy=app, runner=runner」「web binds 127.0.0.1 only and has no Docker access; runner owns the unix socket」；`infra/hosted/systemd/code-learn-{runner,web,proxy}.service.in` 的 `User=` 分别是 `runner` / `app` / `app`，Web 没有 `docker` 组，runner 有；`node infra/hosted/smoke-local.mjs --proxy` 退出码 0，实际同时拉起 nginx、Web、runner 三个进程（本机以 `runc` 代替 `hosted` 的 `runsc`，账号分离由上面的单元配置与本机不可用的两账号主机确认，未冒充已在本机切换系统用户）；真机用 `sudo env DOMAIN=… sh infra/hosted/check-host.sh` 复核三个 MainPID 互异与进程 user（`sh -n` exit=0）。
- [x] 执行器不监听网络端口，只与 Web 通过本机套接字通信 —— 怎么验证：`pnpm --filter @code-learn/runner test` 的 `server.test.ts`「只监听一个 unix socket；文件权限 0660 可让 Web 组连接」与「相对路径直接拒绝，绝不把 unix socket 解析成 TCP 端口」通过（21 passed）；同一组用例证明 `RunnerPool` 每次 Run 走 unix socket、取消走另一条短连接。`node infra/hosted/smoke-local.mjs --proxy` 的 `PASS … nginx→Web→unix socket→runner→Docker→rustc` 证明 Web 生产入口没有绕回进程内 `WorkerPool`；`verify:deployment` 还核对 Web 单元只设 `RUNNER_SOCKET=/run/code-learn/runner.sock`、runner 单元没有 `ListenStream`。
- [x] 沙箱 runtime 已注册为该主机的隔离运行时；这是选单机而非托管平台的硬性原因 —— 怎么验证：`pnpm verify:deployment` 输出 `PASS runner pins hosted runtime=runsc; proxy runs unprivileged with CAP_NET_BIND_SERVICE`，`code-learn-runner.service.in` 显式 `Environment=CODE_LEARN_EXECUTOR_RUNTIME=runsc`（ADR 0009 的 `hosted` 档，不静默退回 `runc`）；`infra/hosted/check-host.sh` 在真机上跑 `docker info --format '{{json .Runtimes}}'`、`docker run --rm --runtime=runsc --network=none hello-world`，README 有宿主前置与手册。**限制**：本工作区只有 WSL2 + `runc`，`runsc` 未在该环境注册，因此「在真实 hosted 主机上已注册」没有实测输出；负责人 2026-12-16 已裁定接受本机代理+`runc` 烟测作为本环境验收（见 Comments 修订）。
- [x] 反向代理的读超时**大于 30 秒**，否则请求会被代理先掐断 —— 怎么验证：`pnpm verify:deployment` 输出 `PASS reverse proxy read timeout 45s > 30s`（解析 `infra/hosted/nginx.conf.in` 的 `proxy_read_timeout 45s;`）；`node infra/hosted/smoke-local.mjs --proxy` 用同一份 `nginx.conf.in` 只改本机端口/证书路径后实际以 nginx 1.24 TLS 转给 Web，退出码 0（输出 `PASS 入口 /api/health …`、`PASS 入口同源返回已构建的前端 HTML`）。别名的发送超时也设为 45s；真机核对由 `check-host.sh` 的 `nginx -T -c /etc/code-learn/nginx.conf` 完成。
- [x] 公网地址上能完整走通一次运行并看到真实诊断 —— 怎么验证：可复跑的公开入口脚本 `node infra/hosted/verify-host.mjs https://<DOMAIN>`；本机 WSL2 单机以同一脚本经 nginx（自签 localhost TLS）→ Web → unix socket → runner → `runc` 的 Execution Sandbox → 锁定 `rustc 1.83.0` 走通，命令 `node infra/hosted/smoke-local.mjs --proxy` 退出码 0，关键输出 `PASS 真实诊断：status=compile_error，code=E0308，toolchain=rustc 1.83.0 (90b35a623 2024-11-26)`。**限制**：本窗口没有真实公网域名、DNS/TLS 凭证或第二台 hosted 主机，未声称已在真实公网地址执行；负责人 2026-12-16 已裁定接受本机代理+`runc` 烟测作为本环境验收（见 Comments 修订）；脚本与 README 的 `node infra/hosted/verify-host.mjs https://$DOMAIN` 是给负责人在真机上的同一条验收命令。
- [x] 一份恶意提交不会让服务对其他人不可用 —— 怎么验证：同一 `node infra/hosted/smoke-local.mjs --proxy` 让一个 `loop {}` 的恶意 Run 仍在途时，另一个 `learnerId` 的正确代码并发拿到 `passed`（`PASS 恶意死循环在途时另一 Learner 仍 passed（… ms）`），随后恶意 Run 被收成 `timeout`（`PASS … timeout，服务继续可用`），退出码 0；`pnpm test` 全绿，既有 `packages/executor` 与 `apps/server` 的真容器回归覆盖 fork 炸弹、巨量输出与另一 Learner 仍可用（executor 116、runner 21、server 139、web 49，共 325 条通过）。

## Comments

### 2026-12-16 交付（实现者记录）

**做了什么**

- 新增独立进程包 `packages/runner`：`src/protocol.ts` 定义 Web↔runner 的 unix socket JSON Lines（一行请求/一行回复；`run`、`cancel`；按 `runId` 配对；复用执行器 `readRequest`/`readResult` 并用源码 64 KiB、Hidden Test 512 KiB、单行 2 MiB 上限兜底）；`src/server.ts` `startRunnerServer` **只** `listen(path)` 一个 AF_UNIX socket、chmod 0660、清理 stale socket、对坏消息只拒绝一条、取消走另一条连接并记住先到的取消；`src/client.ts` `RunnerPool` 是 Web 侧 `WorkerPoolLike`，每次 Run 一条短连接，传输/运行池失败仍落执行器契约的 `test_error` Feedback；`src/main.ts` 是 systemd 启动入口，读 `RUNNER_SOCKET` / `CODE_LEARN_EXECUTOR_RUNTIME`。
- `apps/server/src/index.ts` 生产入口改为 `RunnerPool`，不再在 Web 进程构造 `WorkerPool`；`apps/server/src/static.ts` 让 Web 同源提供 `apps/web/dist`（index、hash 资源、SPA fallback、缺资源真 404、路径穿越防护）；`buildApp` 新增 `webRoot` 可选配置；`@code-learn/executor` 导出既有行协议读取器与 `failureFeedback` 供 runner 复用（没有重写第二套结构校验）。根 `pnpm dev` 也起 runner；`apps/server/package.json` 增加 workspace 依赖与 lockfile 更新。
- 新增 `infra/hosted/`：`systemd/code-learn-{runner,web,proxy}.service.in`（`app` 跑 Web 与 nginx 代理，`runner` 跑 runner 且唯一在 `docker` 组；Web 只听 `127.0.0.1:3000`，runner 无 TCP，只经 `/run/code-learn/runner.sock`；runner 单元钉 `CODE_LEARN_EXECUTOR_RUNTIME=runsc`）、`nginx.conf.in`（TLS 443、`proxy_read_timeout 45s`、`client_max_body_size 512k`）、`install-host.sh`（建两账号/目录/TLS 副本/渲染单元，`nginx -t`，不自动启动）、`verify-config.mjs`（静态合同门禁）、`verify-host.mjs`（真实入口黑盒验收：健康、静态 HTML、E0308+`src/main.rs:`+rustc 1.83.0、恶意死循环在途时另一 Learner 仍 passed）、`check-host.sh`（root 侧真机断言 MainPID/账号/socket/Docker 组/runsc/生效读超时）与 `smoke-local.mjs`（本机分进程烟测，`--proxy` 把同一份 nginx 模板放前面）。README 补宿主前置（gVisor `runsc` + `systrap` 注册、镜像构建/烟测、TLS 证书、账号与权限、主机侧 `check-host.sh`/`ss`/`id`/`nginx -T` 核对、续期与排障）。
- 测试：`packages/runner/src/protocol.test.ts`（8）、`packages/runner/src/server.test.ts`（11，假池覆盖并发、取消、先到取消、坏消息、池异常、runner 不可达、权限与 stale socket）、`apps/server/src/static.test.ts`（6，同源静态、缓存/MIME、真 404、API 不落 SPA、穿越、缺构建 fail-fast）；README/执行器 README 与 CI 增加 `pnpm verify:deployment`。

**怎么验证的**

全部运行在 WSL 原生盘 `/home/panda/code-learn`（先 `wsl -d Ubuntu -e sh /mnt/d/VSCODE/AI_Project/Rust_Teaching/scripts/sync-to-wsl.sh`）：

```sh
cd /home/panda/code-learn
pnpm install --frozen-lockfile ; echo exit=$?   # exit=0（workspace 链接就绪）
pnpm lint ; echo exit=$?                        # exit=0
pnpm typecheck ; echo exit=$?                   # exit=0（四个包）
pnpm build ; echo exit=$?                       # exit=0（四个包）
pnpm test ; echo exit=$?                        # exit=0；executor 116 + runner 21 + server 139 + web 49 = 325 passed
pnpm verify:deployment ; echo exit=$?           # exit=0；4 条 PASS（45s > 30s 等）
```

本机分进程烟测（`runc`，不是 `hosted` 档的 `runsc`，只证明本机进程/协议/nginx 路径）：

```sh
node infra/hosted/smoke-local.mjs --proxy
# exit=0，关键输出：
# PASS 入口 /api/health 200 {"status":"ok"}
# PASS 入口同源返回已构建的前端 HTML
# PASS 真实诊断：status=compile_error，code=E0308，toolchain=rustc 1.83.0 (90b35a623 2024-11-26)
# PASS 恶意死循环在途时另一 Learner 仍 passed（… ms）
# PASS 恶意死循环提交被收成 timeout，服务继续可用
# PASS smoke-local（runtime=runc，nginx→Web→unix socket→runner→Docker→rustc）
```

定向用例（在全量 `pnpm test` 中实际通过）：

```text
✓ packages/runner/src/protocol.test.ts (8 tests)
✓ packages/runner/src/server.test.ts (13 tests)
  ✓ 只监听一个 unix socket；文件权限 0660 可让 Web 组连接
  ✓ 多个 Learner 的连接可以同时在途，不互相堵在一条连接后面
  ✓ 取消活动 Run 会落到池的 cancelRun，长请求随后仍能收到回复
  ✓ 取消先于 run 到达时不启动 worker；退回报 test_error 占位，Web 已记 timeout
  ✓ runner 不在时 Web 得到 test_error Feedback，不抛出到 HTTP 层外面
✓ apps/server/src/static.test.ts (6 tests)
✓ packages/executor/src/driver.test.ts (24 tests，真容器)
✓ apps/server/src/run/realExecutor.integration.test.ts (19 tests，真容器)
✓ apps/server/src/curriculum/gates.integration.test.ts (5 tests，真容器)
```

**偏离规格 / 字面的地方（点名）**

1. **「三个独立进程、两个系统用户」的解释**：本张把三个进程落成 **nginx 代理 + Web + runner**（三个 systemd 单元各一个主 PID），把 `runsc` 作为**容器 runtime 注册/配置**而不是常驻的第三个应用进程；nginx 的 worker 与 Web 共用 `app` 账号，runner 用 `runner` 账号，所以长期应用账号恰为 `app`/`runner` 两个（`root` 只运行 systemd/安装脚本与 nginx 的非 root：我们的 proxy 单元用 `User=app` + `CAP_NET_BIND_SERVICE`，不新增 `www-data`）。`docs/spec.md` §8 的表把「运行时」列为一列，本张按字面已把 `runsc` 注册要求写入宿主前置与 runner 单元；如果负责人要求 runtime 本身也必须算一个独立常驻进程，请裁定，但容器 runtime 不是服务进程。
2. **「执行进程是唯一接触 Learner 代码的东西」**：按 §5.1，Web 必然先收到 HTTP JSON 里的 `code`、持有并转发它；本张落实的是 **只有 runner 进程把这些代码送进 Execution Sandbox、起 Docker/编译器**，Web 进程没有 Docker 组、没有 `WorkerPool`、没有编译器路径，只把 `run` 行经 0660 unix socket 交给 runner。这样信任边界仍是（Web 被攻破 ≠ 宿主机/容器 runtime 权限），但字面上「Web 完全不接触源码」不可能与 Run 协议同时成立。README 的威胁边界与代码路径按这个可实现的口径写。
3. **静态前端由 Web（Node）同源提供，nginx 只做 TLS 反向代理**：这是为了满足 `docs/spec.md` §8 的 `web（静态资源 + API）` 一列；nginx 不直接读 `apps/web/dist`。同源验收由 `static.test.ts` 与 `smoke-local.mjs` 的 `GET /` 证明。
4. **本机验证的档位**：开发/CI 的 WSL2 没有可用 `systrap`，按 ADR 0009 只用 `runc`；`hosted` 真机要求 `runsc` 已注册并钉 `systrap`，由 `code-learn-runner.service.in` 的 `CODE_LEARN_EXECUTOR_RUNTIME=runsc` + README 的 `docker info`/`docker run --runtime=runsc` 核对。**本窗口没有真实公网域名/TLS 凭证/hosted 主机**，所以验收第 3、5 条的真机注册与真实公网执行没有实测输出；可复跑脚本 `infra/hosted/verify-host.mjs` 与本地 nginx 烟测已就位，负责人拿到主机后按 README 执行 `node infra/hosted/verify-host.mjs https://<DOMAIN>` 即可得到同一条输出。
5. **`RUNNER_SOCKET` 默认值**：开发环境默认 `$TMPDIR/code-learn-runner.sock`（同一主机同账号），生产单元显式设 `/run/code-learn/runner.sock`；Web 与 runner 两侧各自读取同一环境变量，安装脚本渲染后的两个单元一致。这样 `pnpm dev` 不再依赖进程内执行器，也不会在开发机上写 `/run`。

### 2026-12-16 第 1 轮审查后的修订（实现者记录）

第 1 轮审查报告：`.scratch/first-release/reviews/12-single-host-deployment.md`（标准轴 1 必修 + 10 判据；规格轴 2 必修 + 2 判据）。负责人 2026-12-16 在阶段 3 批示：**接受本机代理+runc 烟测作为本环境验收**（对应 P-R-01/P-R-02 的真机/公网环境限制）；标准轴判据 S-J-01 至 S-J-10「**全部已修**」；规格轴判据 P-J-01、P-J-02「**全部已修**」。只改这些判据与驳回证据，没有顺手改别张工单。

- **S-R-01（驳回）**：`client.ts` 的 `{ ...DEFAULT_LIMITS, ...request.limits }` 是对象展开、不是夹取：已提供的超规格值原样发送，由 runner `validLimits` 拒绝。新增 `server.test.ts`「超规格 limits 经 RunnerPool 原样送到 runner 并落 test_error，不静默夹回默认值」（假池 `requests` 为 0、结果为 `test_error`）；若被夹回默认值这条会红。
- **S-J-01（已修）**：`server.ts` 的 `reject` 直接 `socket.end(encodeErrorLine(message))`，删除无意义 `write` 立即调用。
- **S-J-02（已修）**：新增 `packages/runner/src/util.ts` 的 `defaultRunnerSocketPath()` 与 `errorText()`；client/server/main 与 `apps/server/src/index.ts` 复用，删除两处重复的默认路径分支与 `errorText`。
- **S-J-03（已修）**：新增 `packages/runner/src/types.ts` 的唯一接口 `RunnerPoolPort`；删 `server.ts` 的 `RunnerPool` 接口与 `client.ts` 的 `RunnerPoolLike`，类 `implements RunnerPoolPort`，测试不再别名绕名。
- **S-J-04（已修）**：`maxPendingCancels`（默认 1024，正数校验）；待处理取消满额时拒绝新取消、不新增 timer。新增 `server.test.ts`「待处理的取消记录有上限；满额时拒绝新取消但不影响 active Run 与后续 Run」。
- **S-J-05（已修）**：`protocol.ts` 注明 `readRunnerRequest` 多解析一次 JSON 是复用执行器结构校验的代价。
- **S-J-06（已修）**：`install-host.sh` 的 nginx/code-learn-proxy active 检查移到创建账号、写 `/etc` 文件之前。
- **S-J-07（已修）**：`smoke-local.mjs` 在 chmod 0777/0644 前注释说明这是给 nginx 容器非特权 worker 的本地烟测权限，绝非部署规则。
- **S-J-08（已修）**：`apps/server/src/index.ts` 注释与 `infra/hosted/README.md` 写明 `NODE_ENV=production` 且未设 `WEB_ROOT` 时相对启动目录解析；systemd 单元显式设 `WorkingDirectory` 与 `WEB_ROOT`。
- **S-J-09（已修）**：`docs/spec.md` §8 的 runner 行改为「唯一把学员代码交给 Execution Sandbox 并启动编译器的进程」，并补段说明 `web` 是唯一对外应用层入口、公网先经同机 TLS 反向代理到 loopback 的 `web`；`web` 仍按 §5.1 接收/转发 `code`，但没有 Docker/编译执行路径。README 威胁边界与偏离 2 同口径，解除「待裁定」。
- **S-J-10（已修）**：`smoke-local.mjs` 接受平台无关的 `--proxy`（仍兼容 `SMOKE_PROXY=1`）；`pnpm smoke:deployment-local-proxy` 改为 `node infra/hosted/smoke-local.mjs --proxy`，不再用 POSIX 环境变量前缀。
- **P-J-01 / P-J-02（已修）**：新增 `infra/hosted/check-host.sh`（root，`set -u`）：真机断言三个 unit active、MainPID 互不相同且进程 user 为 runner/app/app；runner 不在 TCP 监听；socket 属主/组/权限 `runner code-learn 660`、目录 750；Web 仅 `127.0.0.1:3000`；80/443 是 nginx；`id -nG app` 无 docker、`id -nG runner` 有 docker、`runuser -u app -- docker ps` 被拒；`docker info` 含 runsc 且 `docker run --runtime=runsc` 成功；`nginx -T` 生效 `proxy_read_timeout` >30s。README 主机侧核对以它为主入口；`docs/spec.md` §8、README 威胁边界、Comments 偏离 2 统一为可实现口径：Web 按 Run 协议接收并转发 `code`，唯一交给 Execution Sandbox、启动容器/编译器的是 runner。
- **P-R-01 / P-R-02（负责人裁定接受本环境验收）**：真机 hosted/公网域名/TLS 仍未实际执行，工单原始限制与偏离 4 保留；负责人已选择接受本机 `nginx→Web→unix socket→runner→runc Execution Sandbox→rustc 1.83.0` 烟测作为本环境验收。`check-host.sh` 与 `verify-host.mjs` 仍是真机可复跑命令，未把 localhost 写成真实公网。

**回归（WSL 原生盘，先 `scripts/sync-to-wsl.sh`；runc）**

```sh
cd /home/panda/code-learn
pnpm lint ; echo exit=$?              # exit=0
pnpm typecheck ; echo exit=$?         # exit=0（四个包）
pnpm build ; echo exit=$?             # exit=0（四个包）
pnpm test ; echo exit=$?              # exit=0；executor 116 + runner 21 + server 139 + web 49 = 325 passed
node infra/hosted/verify-config.mjs   # 4 PASS（45s > 30s 等）
sh -n infra/hosted/install-host.sh && sh -n infra/hosted/check-host.sh  # exit=0
node infra/hosted/smoke-local.mjs --proxy  # exit=0（PASS 真实诊断 E0308/rustc 1.83.0、另一 Learner passed、恶意 Run timeout）
```

定向新增用例：`pnpm --filter @code-learn/runner test` → `Test Files 2 passed (2)`、`Tests 21 passed (21)`，含「超规格 limits 经 RunnerPool 原样送到 runner 并落 test_error」「待处理的取消记录有上限…」。

### 2026-12-16 第 2 轮复审后的修订（reviewer-standards-12-r2 / reviewer-spec-12-r2）

第 2 轮由两位全新独立上下文、只读的审查子代理按阶段 4 只做逐条闭环与回归面：标准轴 `reviewer-standards-12-r2`（workbuddy-own/glm-5.3-flash）、规格轴 `reviewer-spec-12-r2`（workbuddy-own/hy4flash）。两轴均**通过**：第 1 轮 3 条必修全部关闭（S-R-01 驳回成立；P-R-01/P-R-02 按负责人 2026-12-16 「接受本机代理+runc 烟测作为本环境验收」的裁定关闭），全部判据证据成立，新增必修 0，规格轴新增 1 条文档措辞判据 **R2-P-J-01**。负责人 2026-12-16 批「已修：改这两处措辞」；主代理已改：

- `infra/hosted/README.md` 的 runner 行：删「唯一接触学员源码」，改成「唯一把学员源码交给 **Execution Sandbox** 并启动 Docker/编译器的进程」。
- `infra/hosted/systemd/code-learn-runner.service.in` 的 `Description`：改成 `Code Learn runner (the only process that executes Learner code in the sandbox)`。
- 复核：WSL 原生盘 `node infra/hosted/verify-config.mjs` exit=0（4 PASS）；全仓 grep `唯一接触学员源码|only process that touches Learner code` 无匹配；两轴回归实跑 `pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test`（executor 116 + runner 21 + server 139 + web 49 = 325 passed）、`sh -n` 两个脚本 exit=0、`node infra/hosted/smoke-local.mjs --proxy` exit=0（真实诊断 E0308/rustc 1.83.0、恶意死循环在途另一 Learner passed、恶意 Run timeout）、`pnpm smoke:deployment-local-proxy` pipeline exit=0、worker 容器无残留。

报告第 2 轮记录见 `.scratch/first-release/reviews/12-single-host-deployment.md`；随后派第 3 轮新子代理复核 R2-P-J-01 与回归面。

### 2026-12-16 第 3 轮复审（reviewer-standards-12-r3 / reviewer-spec-12-r3）

第 3 轮由两位全新独立上下文、只读的审查子代理按阶段 4 只复核 R2-P-J-01 与回归面：标准轴 `reviewer-standards-12-r3`（workbuddy-own/glm-5.3-flash）、规格轴 `reviewer-spec-12-r3`（workbuddy-own/hy4flash）。两轴均**通过**：R2-P-J-01 的旧措辞已移除（README runner 行、systemd Description），全仓 grep 旧措辞零匹配（仅工单/报告历史引用），与 `docs/spec.md` §8、README 威胁边界、工单 Comments 口径一致；新增必修 0、新增发现 0。两轴各自复跑 `node infra/hosted/verify-config.mjs` exit=0（4 PASS）、`sh -n` 两个脚本 exit=0、`pnpm lint` / `pnpm typecheck` / `pnpm build` / `pnpm test` 均 exit=0（executor 116 + runner 21 + server 139 + web 49 = 325 passed，与第 2 轮基线一致）。必修项清零、判据均有处置，`Status` 依第 3 轮结论改为 `ready-for-human`；真机 hosted/公网限制仍按负责人裁定与本文件偏离 4 保留说明。
