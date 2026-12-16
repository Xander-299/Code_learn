#!/bin/sh
# Install the single-host service files on an already-built checkout.
#
# Run as root on the target Linux host:
#   DOMAIN=learn.example.com \
#   TLS_CERT=/etc/letsencrypt/live/learn.example.com/fullchain.pem \
#   TLS_KEY=/etc/letsencrypt/live/learn.example.com/privkey.pem \
#   sh infra/hosted/install-host.sh
#
# Optional: CODE_LEARN_ROOT (default /opt/code-learn), NODE, NGINX.
# The script does not obtain certificates or start services; see README.md.
set -eu

if [ "$(id -u)" -ne 0 ]; then
  echo "必须以 root 运行 install-host.sh（它要创建系统账号并写 /etc）" >&2
  exit 1
fi

ROOT="${CODE_LEARN_ROOT:-/opt/code-learn}"
DOMAIN="${DOMAIN:-}"
TLS_CERT="${TLS_CERT:-}"
TLS_KEY="${TLS_KEY:-}"
NGINX="${NGINX:-$(command -v nginx || true)}"
NODE="${NODE:-$(command -v node || true)}"

if [ -z "$DOMAIN" ] || ! printf '%s' "$DOMAIN" | grep -Eq '^[A-Za-z0-9.-]+$'; then
  echo "DOMAIN 必须是单个主机名（例如 learn.example.com）" >&2
  exit 1
fi
if [ -z "$NODE" ] || [ ! -x "$NODE" ]; then
  echo "找不到可执行的 node（Node 26）" >&2
  exit 1
fi
if [ -z "$NGINX" ] || [ ! -x "$NGINX" ]; then
  echo "找不到可执行的 nginx（Ubuntu 24.04 的 nginx 包即可）" >&2
  exit 1
fi
if [ -z "$TLS_CERT" ] || [ ! -f "$TLS_CERT" ]; then
  echo "TLS_CERT 必须是已获得的证书 fullchain 文件" >&2
  exit 1
fi
if [ -z "$TLS_KEY" ] || [ ! -f "$TLS_KEY" ]; then
  echo "TLS_KEY 必须是已获得的私钥文件" >&2
  exit 1
fi
if ! printf '%s' "$ROOT" | grep -Eq '^/[A-Za-z0-9._/-]+$'; then
  echo "CODE_LEARN_ROOT 必须是只含字母、数字、._/- 的绝对路径" >&2
  exit 1
fi
for required in \
  "$ROOT/apps/web/dist/index.html" \
  "$ROOT/apps/server/dist/index.js" \
  "$ROOT/packages/runner/dist/main.js" \
  "$ROOT/packages/executor/dist/worker.js"
do
  if [ ! -f "$required" ]; then
    echo "缺少 $required：先在 WSL/原生盘那边完成 pnpm install 与 pnpm build" >&2
    exit 1
  fi
done
if ! getent group docker >/dev/null; then
  echo "缺少 docker 组：先安装 Docker Engine" >&2
  exit 1
fi
if systemctl is-active --quiet nginx 2>/dev/null || systemctl is-active --quiet code-learn-proxy.service 2>/dev/null; then
  echo "检测到 nginx 或 code-learn-proxy 已在运行；本脚本不热替换正在服务的进程。" >&2
  echo "先 systemctl stop nginx code-learn-proxy，再重新运行本脚本。" >&2
  exit 1
fi

# Two application accounts. root exists only for systemd/nginx setup; no
# long-running application service is configured to run as root.
getent group code-learn >/dev/null || groupadd --system code-learn
if ! id -u app >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/code-learn --shell /usr/sbin/nologin app
fi
if ! id -u runner >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/code-learn --shell /usr/sbin/nologin runner
fi
usermod -aG code-learn app
usermod -aG code-learn runner
# Only the runner may talk to Docker. app never gets the docker group.
usermod -aG docker runner

install -d -o app -g app -m 0750 /var/lib/code-learn
install -d -o app -g app -m 0750 /var/lib/code-learn/nginx
for sub in client_body proxy fastcgi uwsgi scgi; do
  install -d -o app -g app -m 0750 "/var/lib/code-learn/nginx/$sub"
done
install -d -o app -g app -m 0750 /var/log/code-learn
install -d -o root -g app -m 0750 /etc/code-learn
install -d -o root -g app -m 0750 /etc/code-learn/tls

# nginx workers run as app too (not root and not a third www-data account).
# The key is readable only by root and the app group for that reason.
install -o root -g app -m 0640 "$TLS_CERT" /etc/code-learn/tls/fullchain.pem
install -o root -g app -m 0640 "$TLS_KEY" /etc/code-learn/tls/privkey.pem

sed -e "s|@DOMAIN@|$DOMAIN|g" \
  "$ROOT/infra/hosted/nginx.conf.in" > /etc/code-learn/nginx.conf
chown root:app /etc/code-learn/nginx.conf
chmod 0640 /etc/code-learn/nginx.conf

render_unit() {
  name="$1"
  sed -e "s|@CODE_LEARN_ROOT@|$ROOT|g" \
      -e "s|@NODE@|$NODE|g" \
      -e "s|@NGINX@|$NGINX|g" \
      "$ROOT/infra/hosted/systemd/$name.in" > "/etc/systemd/system/$name"
  chmod 0644 "/etc/systemd/system/$name"
}
render_unit code-learn-runner.service
render_unit code-learn-web.service
render_unit code-learn-proxy.service

systemctl daemon-reload
"$NGINX" -t -c /etc/code-learn/nginx.conf

cat <<EOF
安装完成。下一步（人工确认后执行）：
  systemctl enable --now code-learn-runner.service code-learn-web.service code-learn-proxy.service
  node infra/hosted/verify-host.mjs https://$DOMAIN

runner 只会监听 /run/code-learn/runner.sock（runsc 已在容器 runtime 列表中注册）；
web 只监听 127.0.0.1:3000；公网入口是 app 账号下的 nginx 443，读超时 45 秒。
EOF
