// Local-process smoke for the split Web -> runner -> Docker -> rustc path.
// This is the `local` tier check and therefore uses runc by default (ADR 0009);
// the hosted host uses runsc via the systemd unit and its own verify-host run.
//
// Prerequisites: pnpm build, Docker, and the pinned executor image.
//   node infra/hosted/smoke-local.mjs
// With Docker and an nginx image, also put the real reverse-proxy template in
// front (self-signed localhost TLS):
//   node infra/hosted/smoke-local.mjs --proxy
//   (or SMOKE_PROXY=1 SMOKE_PROXY_IMAGE=nginx:1.24-alpine ...)
import { spawn, spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const temp = mkdtempSync(join(tmpdir(), 'code-learn-smoke-'))
const socketPath = join(temp, 'runner.sock')
const runtime = process.env.SMOKE_RUNTIME ?? 'runc'
const withProxy = process.argv.includes('--proxy') || process.env.SMOKE_PROXY === '1'
const children = []
let failed = false
let proxyContainer = null

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms))
}

function start(script, env) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  children.push(child)
  child.once('exit', (code, signal) => {
    if (code !== 0 && code !== null) {
      console.error(`[smoke] ${script} 退出码 ${code}${signal === null ? '' : `（${signal}）`}`)
    }
  })
  return child
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return
  child.kill('SIGTERM')
  for (let i = 0; i < 60; i += 1) {
    if (child.exitCode !== null || child.signalCode !== null) return
    await sleep(250)
  }
  child.kill('SIGKILL')
}

async function freePort() {
  const server = createServer()
  await new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolvePromise)
  })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  await new Promise((resolvePromise) => server.close(resolvePromise))
  if (port === 0) throw new Error('找不到空闲的本机端口')
  return port
}

try {
  for (const required of [
    'apps/web/dist/index.html',
    'apps/server/dist/index.js',
    'packages/runner/dist/main.js',
    'packages/executor/dist/worker.js',
  ]) {
    if (!existsSync(join(root, required))) {
      throw new Error(`缺少 ${required}：先运行 pnpm build`)
    }
  }

  const runner = start('packages/runner/dist/main.js', {
    RUNNER_SOCKET: socketPath,
    CODE_LEARN_EXECUTOR_RUNTIME: runtime,
  })
  for (let i = 0; i < 120; i += 1) {
    if (existsSync(socketPath)) break
    if (runner.exitCode !== null) throw new Error('runner 没等到 socket 就退出了')
    await sleep(100)
  }
  if (!existsSync(socketPath)) throw new Error('runner 10 秒内没有创建 unix socket')

  const port = await freePort()
  const address = `http://127.0.0.1:${port}`
  start('apps/server/dist/index.js', {
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    RUNNER_SOCKET: socketPath,
    WEB_ROOT: join(root, 'apps/web/dist'),
  })

  let healthy = false
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(`${address}/api/health`, { signal: AbortSignal.timeout(500) })
      if (response.status === 200) {
        healthy = true
        break
      }
    } catch {
      // Web 还在启动。
    }
    await sleep(250)
  }
  if (!healthy) throw new Error(`Web 30 秒内没有在 ${address} 健康起来`)

  let target = address
  if (withProxy) {
    target = await startLocalProxy(port)
  }

  const verify = spawn(process.execPath, ['infra/hosted/verify-host.mjs', target], {
    cwd: root,
    env: { ...process.env, ...(target.startsWith('https:') ? { NODE_TLS_REJECT_UNAUTHORIZED: '0' } : {}) },
    stdio: 'inherit',
  })
  const code = await new Promise((resolvePromise, reject) => {
    verify.once('error', reject)
    verify.once('exit', (exitCode, signal) => resolvePromise(exitCode ?? (signal ? 1 : 0)))
  })
  if (code !== 0) throw new Error(`verify-host.mjs 退出码 ${code}`)
  console.log(
    `PASS smoke-local（runtime=${runtime}，${target.startsWith('https:') ? 'nginx→' : ''}Web→unix socket→runner→Docker→rustc）`,
  )
} catch (error) {
  failed = true
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
} finally {
  for (const child of children.reverse()) await stop(child)
  if (proxyContainer !== null) {
    spawnSync('docker', ['rm', '-f', proxyContainer], { stdio: 'ignore' })
  }
  rmSync(temp, { recursive: true, force: true })
}

if (failed) process.exitCode = 1

async function startLocalProxy(webPort) {
  // Only this local smoke uses a self-signed localhost certificate.
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
  chmodSync(temp, 0o755)
  const proxyRoot = join(temp, 'proxy')
  const nginxRoot = join(proxyRoot, 'nginx')
  const logRoot = join(proxyRoot, 'log')
  const tlsRoot = join(proxyRoot, 'tls')
  for (const dir of [proxyRoot, nginxRoot, logRoot, tlsRoot]) mkdirSync(dir, { recursive: true })
  for (const sub of ['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi']) {
    mkdirSync(join(nginxRoot, sub), { recursive: true })
  }
  // These directories are bind-mounted into the nginx container. Its worker runs as the image's
  // unprivileged nginx uid, so it needs write access to the temp dirs and read access to the
  // one-day self-signed localhost key. This is deliberately local-smoke-only, never a deployment rule.
  for (const dir of [
    proxyRoot,
    nginxRoot,
    logRoot,
    tlsRoot,
    ...['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'].map((sub) => join(nginxRoot, sub)),
  ]) {
    chmodSync(dir, 0o777)
  }

  const cert = spawnSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost',
      '-keyout',
      join(tlsRoot, 'privkey.pem'),
      '-out',
      join(tlsRoot, 'fullchain.pem'),
    ],
    { encoding: 'utf8' },
  )
  if (cert.status !== 0) {
    throw new Error(`生成自签 TLS 失败：${cert.stderr ?? cert.error?.message ?? ''}`)
  }

  const httpPort = await freePort()
  const httpsPort = await freePort()
  const template = readFileSync(join(root, 'infra/hosted/nginx.conf.in'), 'utf8')
  const rendered = template
    .replaceAll('@DOMAIN@', 'localhost')
    .replace('listen 80;', `listen 127.0.0.1:${httpPort};`)
    .replace('        listen [::]:80;\n', '')
    .replace('listen 443 ssl http2;', `listen 127.0.0.1:${httpsPort} ssl http2;`)
    .replace('        listen [::]:443 ssl http2;\n', '')
    .replaceAll('/var/lib/code-learn/nginx', '/smoke/nginx')
    .replaceAll('/var/log/code-learn', '/smoke/log')
    .replaceAll('/etc/code-learn/tls/fullchain.pem', '/smoke/tls/fullchain.pem')
    .replaceAll('/etc/code-learn/tls/privkey.pem', '/smoke/tls/privkey.pem')
    .replaceAll('http://127.0.0.1:3000', `http://127.0.0.1:${webPort}`)
  const configPath = join(proxyRoot, 'nginx.conf')
  writeFileSync(configPath, rendered)
  chmodSync(configPath, 0o644)
  chmodSync(join(tlsRoot, 'privkey.pem'), 0o644)
  chmodSync(join(tlsRoot, 'fullchain.pem'), 0o644)

  proxyContainer = `code-learn-smoke-proxy-${process.pid}`
  const image = process.env.SMOKE_PROXY_IMAGE ?? 'nginx:1.24-alpine'
  const proxy = spawn(
    'docker',
    [
      'run',
      '--rm',
      '--name',
      proxyContainer,
      '--network',
      'host',
      '-v',
      `${proxyRoot}:/smoke`,
      image,
      'nginx',
      '-c',
      '/smoke/nginx.conf',
      '-g',
      'daemon off;',
    ],
    { stdio: ['ignore', 'inherit', 'inherit'] },
  )
  children.push(proxy)

  const url = `https://localhost:${httpsPort}`
  for (let i = 0; i < 120; i += 1) {
    if (proxy.exitCode !== null) throw new Error('nginx 代理提前退出')
    try {
      const response = await fetch(`${url}/api/health`, {
        signal: AbortSignal.timeout(500),
      })
      if (response.status === 200) return url
    } catch {
      // 证书在 localhost 上是自签的；这里只等端口和 TLS 起来，正式断言留给 verify-host。
    }
    await sleep(250)
  }
  throw new Error(`nginx 代理 30 秒内没有在 ${url} 健康起来`)
}
