# 单机 `hosted` 部署

一台普通 Linux 主机上跑完整服务：**公网 nginx → Web（静态资源 + API）→ unix socket → runner → Docker/gVisor → 锁定工具链**。这是 `docs/spec.md` §8 的落点；面向的是**对外开放**的主机，所以 runtime 档位是 [ADR 0009](../../docs/adr/0009-runc-locally-gvisor-for-hosting.md) 的 `hosted`：**`runsc`**，不是开发机上的 `runc`。

## 三个进程、两个应用账号

| 进程 | systemd 单元 | 账号 | 暴露面 | 能做什么 |
|---|---|---|---|---|
| 反向代理（nginx） | `code-learn-proxy.service` | `app` | 公网 80/443 | 终止 TLS，把请求转给 `127.0.0.1:3000`；读超时 45 秒 |
| Web（静态前端 + API） | `code-learn-web.service` | `app` | `127.0.0.1:3000` | 同源提供 `apps/web/dist` 与 `/api/*`；只经 unix socket 找 runner |
| runner | `code-learn-runner.service` | `runner` | **没有网络端口**，只监听 `/run/code-learn/runner.sock`（0660，组 `code-learn`） | 唯一在 `docker` 组里的应用进程；唯一把学员源码交给 **Execution Sandbox** 并启动 Docker/编译器的进程；用 `WorkerPool` 起 Execution Sandbox |

`root` 只用来运行 systemd 和安装脚本；没有应用服务以 root 运行。`app` **不在** `docker` 组，进程里也没有 `WorkerPool`、Docker 或编译器路径；`runner` 不监听 TCP。nginx 的 worker 也以 `app` 身份运行，因此长期服务账号只有 `app` 与 `runner` 两个（不是再加一个 `www-data`）。

runner 与 Web 之间是同一条主机上的一条 `AF_UNIX` 行协议连接：一次请求一条连接、一行请求/一行回复（`packages/runner/src/protocol.ts`）。取消走另一条短连接，不能靠在一条被 30 秒 Run 占住的连接上抢通道。socket 位于 `/run/code-learn`（`RuntimeDirectory`，`runner:code-learn`，0750）；Node 创建后把 socket 文件 chmod 成 `0660`，所以只有 `runner` 与组内的 `app` 能连接。

## 前置条件（`hosted` 主机）

1. **系统**：Ubuntu 24.04 LTS，x86_64，cgroup v2，内核 ≥ 5.6；一个解析到本机的域名；入站 80/443。
2. **Docker Engine** 已安装，`runner` 用户尚未创建也没关系（安装脚本会把它加入 `docker` 组）。
3. **gVisor `runsc` 注册为容器 runtime，并钉住 `systrap`**。这与开发机不同：WSL2 上 `systrap` 不可用，`local` 档才用 `runc`；`hosted` 主机必须按 [`docs/setup/linux-host-checklist.md`](../../docs/setup/linux-host-checklist.md) 的 Step 3 做平台闸门和注册。`/etc/docker/daemon.json` 的 `runtimes.runsc.runtimeArgs` 应为 `["--platform=systrap"]`。验证：

   ```sh
   docker info --format '{{json .Runtimes}}'       # 含 runsc
   docker run --rm --runtime=runsc --network=none hello-world
   ```

   没有注册 `runsc` 就不要启动这套部署：runner 单元显式设置 `CODE_LEARN_EXECUTOR_RUNTIME=runsc`，容器起不来会落到 `test_error`，不会悄悄退回 `runc`。
4. **Node 26.15.0、pnpm 12.15.0、nginx、certbot**。仓库在 `/opt/code-learn` 并已构建：

   ```sh
   cd /opt/code-learn
   pnpm install --frozen-lockfile
   pnpm build
   docker build -t code-learn/executor:rust1.83.0-node26.15.0 infra/executor-image
   RUNTIME=runsc sh docs/setup/smoke-rust.sh
   ```

   `smoke-rust.sh` 退出 0 才能继续；它确认镜像里的 `rustc 1.83.0` / Node 26.15.0、非 root、断网编译与两段 cargo 调用。
5. **TLS 证书**。在 nginx 未占用 80 时先做一次（`nginx` 包只是提供二进制与 `mime.types`，不要启用发行版自带的 `nginx.service`）：

   ```sh
   sudo systemctl stop nginx 2>/dev/null || true
   sudo certbot certonly --standalone -d learn.example.com
   ```

   证书在 `/etc/letsencrypt/live/learn.example.com/{fullchain,privkey}.pem`。续期后重新安装/复制这两份文件并 reload 代理（见下）。

## 安装

在主机上以 root 运行；脚本创建账号、目录、TLS 副本、三个 systemd 单元和 nginx 配置，并做 `nginx -t`，**不**自动启动服务：

```sh
cd /opt/code-learn
sudo env \
  DOMAIN=learn.example.com \
  TLS_CERT=/etc/letsencrypt/live/learn.example.com/fullchain.pem \
  TLS_KEY=/etc/letsencrypt/live/learn.example.com/privkey.pem \
  sh infra/hosted/install-host.sh
sudo systemctl enable --now code-learn-runner.service code-learn-web.service code-learn-proxy.service
```

安装脚本用 `useradd --system` 创建 `app`、`runner`：`app` 只加入 `code-learn`，`runner` 加入 `code-learn` 与 `docker`。它把 `/etc/code-learn/tls` 设成 `root:app 0750`、私钥 `0640`（因为代理与 Web 共用 `app` 账号），并把 `/var/lib/code-learn/nginx`、`/var/log/code-learn` 给 `app`。发行版 `nginx.service` 如果正在跑会占 80/443；脚本会在写任何单元前拒绝替换正在服务的进程，按提示先停它。Web 生产入口在 `NODE_ENV=production` 且未设 `WEB_ROOT` 时，把 `apps/web/dist` 解析到**启动目录**下；systemd 单元同时显式设 `WorkingDirectory=/opt/code-learn` 与 `WEB_ROOT=/opt/code-learn/apps/web/dist`，所以不依赖这个缺省。

## 公网验收

```sh
node infra/hosted/verify-host.mjs https://learn.example.com
```

退出码 0 会打印：

- `/api/health` 200 与同源已构建的前端 HTML；
- 一份类型错误代码经真实 runner → 锁定工具链得到 `compile_error`，含 `E0308`、`src/main.rs:` 和 `rustc 1.83.0`（不是替身）；
- 一个 `loop {}` 的恶意提交被收成 `timeout`，在它**仍未结束**时另一个 `learnerId` 用正确代码并发拿到 `passed`。

脚本用的是 `basics-01`（`EXERCISE_ID` 可改）。它是黑盒检查，不代替下面的主机侧核对。

### 主机侧核对（root）

```sh
sudo env DOMAIN=learn.example.com sh infra/hosted/check-host.sh
```

它逐项断言并打印 PASS/FAIL：三个单元 active 且 MainPID 互不相同、runner 进程是 `runner` 而 Web/代理进程是 `app`；runner 不在 `ss -ltnp` 中；`/run/code-learn/runner.sock` 与目录的属主/组/权限；Web 只在 `127.0.0.1:3000`；80/443 是 nginx；`app` 不在 `docker` 组而 `runner` 在、`runuser -u app -- docker ps` 被拒；`docker info` 含 `runsc` 且 `docker run --rm --runtime=runsc --network=none hello-world` 成功；`nginx -T` 里生效的 `proxy_read_timeout` 大于 30 秒。退出码 0 才继续做公网黑盒检查。

需要手工看原始输出时，同样的核对命令是：

```sh
for unit in code-learn-runner code-learn-web code-learn-proxy; do
  systemctl show -p MainPID,User,Group --value "$unit"
done
# 期望：runner 进程是 runner，web 与 proxy 是 app；三者 PID 各不相同。

RUNNER_PID=$(systemctl show -p MainPID --value code-learn-runner)
ss -ltnp | grep "pid=$RUNNER_PID," && echo 'runner 不该出现在 TCP 监听里' || true
ss -lxnp | grep /run/code-learn/runner.sock
stat -c '%U %G %a' /run/code-learn/runner.sock        # runner code-learn 660
stat -c '%U %G %a' /run/code-learn                    # runner code-learn 750

ss -ltnp | grep -E ':(80|443|3000)\b'
# 期望：80/443 是 nginx（app）；3000 只出现 127.0.0.1，不是 0.0.0.0。

id app        # 不应含 docker
id runner     # 含 docker
sudo -u app docker ps 2>&1 | head -1        # 期望 permission denied

nginx -T -c /etc/code-learn/nginx.conf | grep -E 'proxy_(read|send)_timeout'
# 期望两行都是 45s；45 > 30。
```

`infra/hosted/verify-config.mjs`（`pnpm verify:deployment`）在 CI 里静态核对同一组约定：两个应用账号、Web 只听 loopback 且无 Docker 组、runner 单元钉 `runsc`、反向代理读超时 >30 秒。它不代替上面的真机命令。

## 续期与排障

- **续期 TLS**：certbot 更新后，把新的 `fullchain.pem`、`privkey.pem` 重新 `install -o root -g app -m 0640` 到 `/etc/code-learn/tls/`，然后 `sudo systemctl reload code-learn-proxy`。renew deploy hook 可以只做这两步。
- **日志**：`journalctl -u code-learn-runner -u code-learn-web -u code-learn-proxy -f`；nginx access log 在 `/var/log/code-learn/access.log`。runner 的失败行只记原因与 runId，不记源码。
- **runner 起不来**：看 `journalctl -u code-learn-runner`。常见原因是 `runner` 不在 `docker` 组、`/run/code-learn` 权限被改动、镜像 tag 缺失，或 `runsc` 未注册。`RunnerPool` 在 socket 不在时会返回 `test_error`（日志注明连接失败），不会让 Web 变成 500。
- **Worker 残留**：runner 收到 SIGTERM 会关闭池并 `docker rm -f` 它的容器；强杀后可用 `docker ps --filter label=code-learn.executor-pool` 查看并按 label 清理，不要按容器名猜。
- **不要在本机 `local`/WSL2 上验证 `hosted`**：本机 `runc` 只用于开发与回归；`hosted` 必须按上面的真机步骤跑 `runsc`。`infra/hosted/smoke-local.mjs` 是本机 Web→runner→Docker→rustc 的分进程烟测，默认 `runc`，不能当作公网/`runsc` 证据。装了 Docker 与 nginx 镜像时，`node infra/hosted/smoke-local.mjs --proxy`（或 `pnpm smoke:deployment-local-proxy`，默认 `nginx:1.24-alpine`；可用 `SMOKE_PROXY_IMAGE` 改）会把**同一份 `nginx.conf.in`** 改成本机端口 + 自签 localhost TLS 放前面，验证代理路径与 45 秒读超时配置；它仍不能代替真实公网证书与 `runsc` 主机验收。

## 威胁边界

Web 和代理只有 `app` 权限，拿不到 `/var/run/docker.sock`，也没有编译执行能力；Web 按 Run 协议会接收并转发 `code`，但唯一把这些代码写进 **Execution Sandbox**、起 Docker/编译器的进程是 `runner`。即使 Web 被攻破，攻击者得到的是「能让 runner 跑一次受预算约束的 **Execution Sandbox**」，而不是宿主用户或 Docker 权限。runner 仍是一个高权进程（它在 `docker` 组），因此它不对外监听 TCP，只接受 `code-learn` 组内的本机连接；沙箱的加固（无网络、cap 全丢、只读根、2 GiB/512 MiB、pids 512、OOM 偏向沙箱、输出截断）仍由既有驱动与 worker 负责。驱动从不把宿主目录挂进容器，worker 通过 stdin 进入 tmpfs。恶意提交的可用性由 `verify-host.mjs` 的死循环对照与既有无头/真容器测试共同验证。
