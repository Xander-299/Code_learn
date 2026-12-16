// Black-box verification of a deployed public address. It needs only Node 26:
//   node infra/hosted/verify-host.mjs https://learn.example.com
//
// It proves the path through the reverse proxy and Web reaches the real runner
// and rustc, and that one infinite-loop submission does not block another
// Learner's Run. It does not prove the host's user separation or gVisor
// registration; infra/hosted/README.md lists the root-side checks for those.
import { randomUUID } from 'node:crypto'

const rawBase = process.argv[2] ?? process.env.BASE_URL
if (rawBase === undefined || rawBase === '') {
  console.error('用法：node infra/hosted/verify-host.mjs <公网 https 地址>')
  process.exit(2)
}

const base = rawBase.replace(/\/+$/, '')
const exerciseId = process.env.EXERCISE_ID ?? 'basics-01'
const requestTimeoutMs = Number(process.env.REQUEST_TIMEOUT_MS ?? 45_000)

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function request(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    signal: AbortSignal.timeout(requestTimeoutMs),
  })
  const text = await response.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = undefined
  }
  return { response, status: response.status, text, json }
}

async function run(code, learnerId) {
  const result = await request('/api/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ exerciseId, code, learnerId }),
  })
  check(result.status === 200, `POST /api/run 返回 HTTP ${result.status}：${result.text.slice(0, 300)}`)
  check(result.json !== undefined, 'POST /api/run 没有返回 JSON')
  return result.json
}

async function main() {
  console.log(`检查 ${base}（Exercise ${exerciseId}）`)

  const health = await request('/api/health')
  check(health.status === 200 && health.json?.status === 'ok', `健康检查失败：HTTP ${health.status}`)
  console.log('PASS 入口 /api/health 200 {"status":"ok"}')

  const home = await request('/')
  check(home.status === 200, `GET / 返回 HTTP ${home.status}`)
  check(
    (home.response.headers.get('content-type') ?? '').includes('text/html'),
    'GET / 不是 HTML，静态前端没有同源部署',
  )
  check(home.text.includes('id="root"'), 'GET / 不是已构建的 Code Learn 页面')
  console.log('PASS 入口同源返回已构建的前端 HTML')

  // 一行类型错误：经真实 rustc 编译必定是 compile_error，而不是平台错误。
  const compileErrorCode = [
    'fn main() {',
    '    let number: i32 = "not a number";',
    '    println!("{}", number);',
    '}',
    '',
  ].join('\n')
  const bad = await run(compileErrorCode, randomUUID())
  check(bad.status === 'compile_error', `类型错误应为 compile_error，实际 ${String(bad.status)}`)
  check(Array.isArray(bad.diagnostics) && bad.diagnostics.length > 0, 'compile_error 没有 Diagnostic')
  check(
    bad.diagnostics.some((item) => item.code === 'E0308'),
    'Diagnostic 里没有 rustc 的 E0308',
  )
  check(
    bad.diagnostics.some((item) => typeof item.rendered === 'string' && item.rendered.includes('src/main.rs:')),
    'Diagnostic rendered 没有源码位置 src/main.rs:',
  )
  check(
    typeof bad.toolchain === 'string' && bad.toolchain.startsWith('rustc 1.83.0'),
    `工具链不是锁定的 rustc 1.83.0：${String(bad.toolchain)}`,
  )
  console.log(`PASS 真实诊断：status=compile_error，code=${bad.diagnostics.find((d) => d.code === 'E0308').code}，toolchain=${bad.toolchain}`)

  // basics-01 的隐藏测试会调用 count_words。loop() 让运行阶段撞 5 s 上限；
  // 另一个 Learner 用正确答案并发运行，必须在该恶意 Run 结束前拿到通过。
  const hostileCode = [
    'fn main() {}',
    '',
    'fn count_words(_text: &str) -> usize {',
    '    loop {}',
    '}',
    '',
  ].join('\n')
  const healthyCode = [
    'fn main() {}',
    '',
    'fn count_words(text: &str) -> usize {',
    '    text.split_whitespace().count()',
    '}',
    '',
  ].join('\n')

  let hostileSettled = false
  const hostile = run(hostileCode, randomUUID()).then((feedback) => {
    hostileSettled = true
    return feedback
  })
  await sleep(750)
  check(!hostileSettled, '恶意 Run 在对照 Learner 开始前已结束，无法证明隔离')

  const healthyStarted = Date.now()
  const healthy = await run(healthyCode, randomUUID())
  const healthyMs = Date.now() - healthyStarted
  check(
    healthy.status === 'passed',
    `另一 Learner 的正常 Run 应 passed，实际 ${String(healthy.status)}`,
  )
  check(!hostileSettled, '正常 Run 只在恶意 Run 结束后才拿到 Feedback，未证明并发可用')
  console.log(`PASS 恶意死循环在途时另一 Learner 仍 passed（${healthyMs} ms）`)

  const hostileFeedback = await hostile
  check(
    hostileFeedback.status === 'timeout',
    `死循环应被收成 timeout，实际 ${String(hostileFeedback.status)}`,
  )
  console.log('PASS 恶意死循环提交被收成 timeout，服务继续可用')
}

main().catch((error) => {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
