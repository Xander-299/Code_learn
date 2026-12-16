// Static gate for the single-host deployment files. Run on any checkout:
//   node infra/hosted/verify-config.mjs
// It asserts the written contracts that a review can otherwise only re-read:
// two application accounts, one unix-socket runner, hosted gVisor runtime, and
// a reverse-proxy read timeout greater than 30 seconds.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const failures = []

function read(name) {
  return readFileSync(join(here, name), 'utf8')
}

function check(condition, message) {
  if (!condition) failures.push(message)
}

function hasLine(text, line) {
  return text.split(/\r?\n/).some((candidate) => candidate.trim() === line)
}

const runner = read('systemd/code-learn-runner.service.in')
const web = read('systemd/code-learn-web.service.in')
const proxy = read('systemd/code-learn-proxy.service.in')
const nginx = read('nginx.conf.in')
const installer = read('install-host.sh')

check(hasLine(runner, 'User=runner'), 'runner unit must run as User=runner')
check(hasLine(runner, 'Group=code-learn'), 'runner unit must join Group=code-learn for its socket')
check(hasLine(runner, 'SupplementaryGroups=docker'), 'runner unit must be the Docker-capable account')
check(
  hasLine(runner, 'Environment=CODE_LEARN_EXECUTOR_RUNTIME=runsc'),
  'runner unit must pin the hosted runtime to runsc (ADR 0009)',
)
check(
  hasLine(runner, 'RuntimeDirectory=code-learn'),
  'runner must own /run/code-learn for its unix socket',
)
check(
  runner.includes('packages/runner/dist/main.js'),
  'runner unit must start the runner daemon, not the old in-process CLI',
)

check(hasLine(web, 'User=app'), 'web unit must run as User=app')
check(hasLine(web, 'Group=app'), 'web unit should keep its primary group app')
check(
  hasLine(web, 'SupplementaryGroups=code-learn'),
  'web needs only supplementary group code-learn to connect the socket',
)
check(!web.includes('docker'), 'web unit must not get access to the Docker socket')
check(hasLine(web, 'Environment=HOST=127.0.0.1'), 'web must bind loopback, not a public interface')
check(hasLine(web, 'Environment=RUNNER_SOCKET=/run/code-learn/runner.sock'), 'web must point at the unix socket')

check(hasLine(proxy, 'User=app'), 'reverse proxy must run under the app account')
check(
  proxy.includes('AmbientCapabilities=CAP_NET_BIND_SERVICE'),
  'non-root proxy needs only the bind-low-ports capability',
)
check(proxy.includes('/etc/code-learn/nginx.conf'), 'proxy must load the reviewed config')
check(!/User=root\b/.test(runner + web + proxy), 'no application service may run as root')

const readTimeouts = [...nginx.matchAll(/proxy_read_timeout\s+(\d+)s;/g)].map((match) =>
  Number(match[1]),
)
check(readTimeouts.length > 0, 'nginx.conf must state proxy_read_timeout explicitly')
check(
  readTimeouts.every((seconds) => seconds > 30),
  `proxy_read_timeout must be > 30 s, got ${readTimeouts.join(', ') || 'none'}`,
)
check(/listen\s+443\s+ssl\s+http2;/.test(nginx), 'public entry must serve HTTPS')
check(nginx.includes('proxy_pass http://127.0.0.1:3000;'), 'proxy must target loopback web only')
check(nginx.includes('client_max_body_size 512k;'), 'proxy must allow a 64 KiB code body with JSON escaping')

check(installer.includes('useradd --system'), 'installer must create system accounts')
check(installer.includes('code-learn-runner.service'), 'installer must install the runner unit')
check(installer.includes('code-learn-web.service'), 'installer must install the web unit')
check(installer.includes('code-learn-proxy.service'), 'installer must install the proxy unit')
check(installer.includes('systemctl daemon-reload'), 'installer must reload systemd units')

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`)
  process.exit(1)
}

console.log(`PASS reverse proxy read timeout ${readTimeouts[0]}s > 30s`)
console.log('PASS two application accounts: web+proxy=app, runner=runner')
console.log('PASS web binds 127.0.0.1 only and has no Docker access; runner owns the unix socket')
console.log('PASS runner pins hosted runtime=runsc; proxy runs unprivileged with CAP_NET_BIND_SERVICE')
