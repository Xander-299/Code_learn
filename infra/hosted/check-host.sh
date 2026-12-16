#!/bin/sh
# Root-side verification of the actual hosted host. Run on the deployed host:
#   sudo env DOMAIN=learn.example.com sh infra/hosted/check-host.sh
# Then run the black-box check through the public address:
#   node infra/hosted/verify-host.mjs https://$DOMAIN
#
# It checks the claims a static template cannot: live PIDs/users, the runner has
# no TCP listener, the socket permissions, Docker-group separation, the registered
# runsc runtime, and nginx's effective read timeout.
set -u

if [ "$(id -u)" -ne 0 ]; then
  echo "必须以 root 运行 check-host.sh（要读别的账号的进程与套接字信息）" >&2
  exit 1
fi

FAIL=0
pass() { printf 'PASS %s\n' "$*"; }
fail() { printf 'FAIL %s\n' "$*" >&2; FAIL=1; }

for cmd in systemctl ss stat id runuser docker nginx; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "缺少命令 $cmd" >&2
    exit 1
  fi
done

for unit in code-learn-runner code-learn-web code-learn-proxy; do
  if systemctl is-active --quiet "$unit"; then
    pass "$unit active"
  else
    fail "$unit 没有运行"
  fi
done

runner_pid=$(systemctl show -p MainPID --value code-learn-runner 2>/dev/null || true)
web_pid=$(systemctl show -p MainPID --value code-learn-web 2>/dev/null || true)
proxy_pid=$(systemctl show -p MainPID --value code-learn-proxy 2>/dev/null || true)
valid_pid() {
  case "$1" in
    ''|0|*[!0-9]*) return 1 ;;
    *) return 0 ;;
  esac
}
if ! valid_pid "$runner_pid" || ! valid_pid "$web_pid" || ! valid_pid "$proxy_pid"; then
  fail "有服务没有有效 MainPID：runner=$runner_pid web=$web_pid proxy=$proxy_pid"
elif [ "$runner_pid" = "$web_pid" ] || [ "$runner_pid" = "$proxy_pid" ] || [ "$web_pid" = "$proxy_pid" ]; then
  fail "三个服务的 MainPID 不独立：runner=$runner_pid web=$web_pid proxy=$proxy_pid"
else
  pass "三个独立 PID：runner=$runner_pid web=$web_pid proxy=$proxy_pid"
fi

runner_user=$(ps -o user= -p "$runner_pid" 2>/dev/null | tr -d '[:space:]')
web_user=$(ps -o user= -p "$web_pid" 2>/dev/null | tr -d '[:space:]')
proxy_user=$(ps -o user= -p "$proxy_pid" 2>/dev/null | tr -d '[:space:]')
if [ "$runner_user" = runner ] && [ "$web_user" = app ] && [ "$proxy_user" = app ]; then
  pass "应用账号：runner 进程=$runner_user，Web=$web_user，代理=$proxy_user"
else
  fail "进程账号不符：runner=$runner_user web=$web_user proxy=$proxy_user"
fi

if ss -ltnp 2>/dev/null | grep -q "pid=$runner_pid,"; then
  fail "runner 出现了 TCP 监听"
else
  pass "runner 没有 TCP 监听（只有 unix socket）"
fi

socket=/run/code-learn/runner.sock
if [ -S "$socket" ] && [ "$(stat -c '%U %G %a' "$socket")" = 'runner code-learn 660' ]; then
  pass "unix socket $socket 为 runner code-learn 660"
else
  fail "$socket 不存在或权限不是 runner code-learn 660：$(stat -c '%U %G %a' "$socket" 2>/dev/null || true)"
fi
if [ -d /run/code-learn ] && [ "$(stat -c '%U %G %a' /run/code-learn)" = 'runner code-learn 750' ]; then
  pass "/run/code-learn 为 runner code-learn 750"
else
  fail "/run/code-learn 权限不符：$(stat -c '%U %G %a' /run/code-learn 2>/dev/null || true)"
fi

web_listeners=$(ss -ltnp 2>/dev/null | grep "pid=$web_pid," || true)
if printf '%s\n' "$web_listeners" | grep -q '127.0.0.1:3000'; then
  pass "Web 只在 127.0.0.1:3000 监听"
else
  fail "没有看到 Web 的 127.0.0.1:3000 监听：$web_listeners"
fi
if printf '%s\n' "$web_listeners" | grep -Eq '(0\.0\.0\.0|\*|\[::\]):3000'; then
  fail "Web 在通配地址上暴露了 3000"
fi

for port in 80 443; do
  if ss -ltnp 2>/dev/null | grep -E ":${port}[[:space:]]" | grep -q nginx; then
    pass "公网端口 $port 由 nginx 监听"
  else
    fail "公网端口 $port 不是 nginx 在监听"
  fi
done

app_groups=$(id -nG app 2>/dev/null || true)
runner_groups=$(id -nG runner 2>/dev/null || true)
if printf '%s\n' "$app_groups" | tr ' ' '\n' | grep -qx docker; then
  fail "app 不应在 docker 组"
else
  pass "app 不在 docker 组"
fi
if printf '%s\n' "$runner_groups" | tr ' ' '\n' | grep -qx docker; then
  pass "runner 在 docker 组"
else
  fail "runner 不在 docker 组"
fi
if runuser -u app -- docker ps >/dev/null 2>&1; then
  fail "app 竟然能执行 docker ps"
else
  pass "app 执行 docker ps 被拒绝"
fi

runtimes=$(docker info --format '{{json .Runtimes}}' 2>/dev/null || true)
case "$runtimes" in
  *'"runsc"'*) pass "Docker Runtimes 含 runsc：$runtimes" ;;
  *) fail "Docker Runtimes 不含 runsc：$runtimes" ;;
esac
if docker run --rm --runtime=runsc --network=none hello-world >/dev/null 2>&1; then
  pass "docker run --runtime=runsc 成功"
else
  fail "docker run --runtime=runsc 失败（gVisor 未注册或不可用）"
fi

nginx_conf=/etc/code-learn/nginx.conf
config=$(nginx -T -c "$nginx_conf" 2>/dev/null || true)
read_timeouts=$(printf '%s\n' "$config" | sed -n 's/^[[:space:]]*proxy_read_timeout[[:space:]]*\([0-9][0-9]*\)s;.*/\1/p')
if [ -n "$read_timeouts" ] && [ "$(printf '%s\n' "$read_timeouts" | awk '$1 <= 30 { bad=1 } END { print bad ? 0 : 1 }')" = 1 ]; then
  pass "nginx 生效配置 proxy_read_timeout=$read_timeouts 秒（>30）"
else
  fail "nginx 生效配置没有看到 >30 秒的 proxy_read_timeout：$read_timeouts"
fi

if [ "$FAIL" -ne 0 ]; then
  echo "主机侧核对失败：见上面的 FAIL 行。" >&2
  exit 1
fi
echo "PASS 主机侧核对通过（三进程两应用账号 / unix socket / runsc / 45s 代理读超时）"
if [ -n "${DOMAIN:-}" ]; then
  echo "下一步：node infra/hosted/verify-host.mjs https://$DOMAIN"
fi
