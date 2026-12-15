import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'

import { DEFAULT_IMAGE, DEFAULT_RUNTIME, openWorkerSession, runInSandbox } from './driver.js'
import { WorkerPool } from './workerPool.js'

/**
 * **协议缝**：以子进程驱动容器里的 worker，说一次 `run`，断言回来的 `result`。
 * 真容器、真编译器——这条缝不造假（规格 Testing Decisions 的第 1 条）。
 *
 * 它需要 Linux 上的 Docker 与那个 1.3 GB 的工具链镜像，所以在 GitHub 托管的 runner 上跑不了；
 * 那种环境里这套用例**跳过并打印原因**，不静默通过。解析缝（`parse*.test.ts`、
 * `buildFeedback.test.ts`、`protocol.test.ts`、`hiddenTests.test.ts`）才是 CI 里跑的那条。
 */

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const IMAGE = process.env['EXECUTOR_IMAGE'] ?? DEFAULT_IMAGE
const TEST_TIMEOUT = 60_000

const COMPILES = 'fn main() {\n    println!("hello from the sandbox");\n}\n'

// 第 2 行的 `1 +;` 是故意的：诊断必须指到学员写的那一行上（追加的测试模块不进来，行号不变）。
const SYNTAX_ERROR = 'fn main() {\n    let total = 1 +;\n    println!("{total}");\n}\n'

// 学员写一个 `double`，**不 pub**：注入的测试要够得到它（ADR 0006 的第二条）。
const DOUBLER = `fn main() {
    println!("{}", double(21));
}

fn double(n: i32) -> i32 {
    n * 2
}
`

// 学员自己写的测试故意必失败：它不参与判定（ADR 0006 的后果一节）。
const LEARNER_OWN_FAILING_TEST = `
#[test]
fn learner_own_failing_test() {
    assert_eq!(double(2), 5, "学员自己写的测试，故意必失败");
}
`

const HIDDEN_MODULE = '__hidden_tests'

const PASSING_HIDDEN_TESTS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn doubles_two() {
    assert_eq!(double(2), 4);
}

#[test]
fn doubles_negative() {
    assert_eq!(double(-3), -6);
}`,
}

const FAILING_HIDDEN_TESTS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn doubles_small_numbers() {
    assert_eq!(double(2), 4);
}

#[test]
fn doubles_negative_numbers() {
    assert_eq!(double(-3), 6);
}`,
}

// 沙箱加固的行为断言：每一条都是规格「沙箱加固」「资源上限」里不可协商的那几项。
// 它们跑在真实的运行阶段（`ulimit -v 524288` 已由 worker 施加）。
const HARDENING_TESTS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn root_is_read_only() {
    assert!(std::fs::write("/nope", "x").is_err());
}

#[test]
fn work_and_tmp_are_writable() {
    std::fs::write("/work/crate/probe.txt", "x").unwrap();
    std::fs::write("/tmp/probe.txt", "x").unwrap();
}

#[test]
fn dev_shm_is_read_only() {
    assert!(std::fs::write("/dev/shm/probe.txt", "x").is_err());
}

#[test]
fn capabilities_are_all_dropped() {
    let status = std::fs::read_to_string("/proc/self/status").unwrap();
    let line = status.lines().find(|line| line.starts_with("CapEff:")).unwrap();
    let value = line.split_whitespace().nth(1).unwrap();
    assert!(value.chars().all(|c| c == '0'), "CapEff = {value}");
}

#[test]
fn there_is_no_network() {
    let addr = std::net::SocketAddr::from(([1, 1, 1, 1], 80));
    assert!(std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(500)).is_err());
}

#[test]
fn run_phase_limits_are_visible() {
    let limits = std::fs::read_to_string("/proc/self/limits").unwrap();
    let line = limits.lines().find(|line| line.starts_with("Max address space")).unwrap();
    assert!(line.contains("536870912"), "{line}");
    assert_eq!(std::fs::read_to_string("/sys/fs/cgroup/memory.max").unwrap().trim(), "2147483648");
    assert_eq!(std::fs::read_to_string("/sys/fs/cgroup/pids.max").unwrap().trim(), "512");
    assert_eq!(std::fs::read_to_string("/proc/self/oom_score_adj").unwrap().trim(), "500");
    let out = std::process::Command::new("node")
        .args(["-e", "Buffer.alloc(900*1024*1024); console.log('allocated')"])
        .output()
        .unwrap();
    assert!(!out.status.success(), "900 MiB allocation should not succeed");
    assert!(!String::from_utf8_lossy(&out.stdout).contains("allocated"));
}

#[test]
fn pids_limit_is_enforced() {
    let mut children = Vec::new();
    let mut hit = false;
    for _ in 0..1024 {
        match std::process::Command::new("sleep").arg("30").spawn() {
            Ok(child) => children.push(child),
            Err(_) => { hit = true; break; }
        }
    }
    for child in &mut children { let _ = child.kill(); }
    for mut child in children { let _ = child.wait(); }
    assert!(hit, "spawned 1024 processes without hitting the pid limit");
}`,
}

// 编译阶段的输出够大（3000 条 unused variable 警告，cargo 的 JSON 流有数 MB），
// 用来证明 256 KiB 的截断与「编译超时时仍保留已捕获的诊断」。
const MANY_WARNINGS = [
  'fn main() {',
  '    println!("{}", 0);',
  ...Array.from({ length: 3000 }, (_, index) => `    let x${index} = 0;`),
  '}',
].join('\n')

// 绕过 libtest 的捕获直接写 fd 1：无限打印，用来证明运行阶段的流也会被 256 KiB 截断。
const FLOODING_TESTS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn floods_stdout() {
    use std::io::Write;
    use std::os::fd::FromRawFd;
    let mut out = unsafe { std::fs::File::from_raw_fd(1) };
    let line = "X".repeat(1024);
    loop {
        out.write_all(line.as_bytes()).unwrap();
    }
}`,
}

// 学员代码里留一条 warning：编译阶段已经捕获到它，运行阶段超时后它仍应在响应里。
const SLEEP_LOOP_SOURCE = 'fn main() {\n    let unused = 1;\n}\n'

const SLEEP_LOOP_TESTS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn sleeps_forever() {
    loop {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}`,
}

// 纯 CPU 空转：用来证明运行阶段的 2 s CPU 预算先于墙钟到点。
const SPINNING_TESTS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn spins_forever() {
    loop {
        std::hint::black_box(1u64);
    }
}`,
}

// 不受控的 fork 炸弹：运行阶段会一直拉进程，直到 pids 512 上限 / 预算把它收掉。
const FORK_BOMB_TESTS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn fork_bomb() {
    loop {
        let _ = std::process::Command::new("sh").arg("-c").arg("sleep 30").spawn();
    }
  }`,
}

// 用 `setsid` 逃出进程组的后代：它继承 cargo 的 stdout/stderr 管道；测试本身很快就退出。
// 用来证明收尾不等 `close`（`close` 会等所有 stdio 关闭，被后代攥着就永远不来）。
const SETSID_ORPHAN_PASSES = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn spawns_setsid_descendant_and_passes() {
    let _ = std::process::Command::new("sh")
        .arg("-c")
        .arg("setsid sleep 15")
        .spawn();
}`,
}

// 同样的后代，但测试自己死循环：被预算掐掉时必须按时返回 `timeout`，不能被后代拖到 15 s。
const SETSID_ORPHAN_AND_HANGS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn spawns_setsid_descendant_and_hangs() {
    let _ = std::process::Command::new("sh")
        .arg("-c")
        .arg("setsid sleep 15")
        .spawn();
    loop {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}`,
}

// 第一条测试瞬时通过、第二条死循环：超时时已完成的逐条测试要保留。
const PARTIAL_RUN_TESTS = {
  module: HIDDEN_MODULE,
  code: `#[test]
fn a_passes() {
    assert_eq!(2 + 2, 4);
}

#[test]
fn b_hangs() {
    loop {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}`,
}

interface Inspect {
  HostConfig: {
    NetworkMode: string
    CapDrop: string[]
    Runtime: string
    Init: boolean
    ReadonlyRootfs: boolean
    Tmpfs: Record<string, string>
    PidsLimit: number
    Memory: number
    MemorySwap: number
    OomScoreAdj: number
  }
}

function probeSandbox(): string | null {
  try {
    execFileSync('docker', ['version', '--format', '{{.Server.Version}}'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch (error) {
    return `没有可用的 docker daemon（${error instanceof Error ? error.message : String(error)}）`
  }

  try {
    execFileSync('docker', ['image', 'inspect', IMAGE], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return `镜像 ${IMAGE} 不存在：GitHub 托管的 runner 不构建这个 1.3 GB 的镜像（构建命令见 docs/setup/smoke-rust.sh：sh docs/setup/smoke-rust.sh）`
  }

  return null
}

function containerExists(name: string): boolean {
  try {
    execFileSync('docker', ['container', 'inspect', name], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function runningExecutorContainers(label: string): string[] {
  const names = execFileSync('docker', ['ps', '--filter', `label=${label}`, '--format', '{{.Names}}'], {
    encoding: 'utf8',
  })
  return names
    .split('\n')
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .sort()
}

async function waitFor(condition: () => boolean, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`等待条件超时（${timeoutMs} ms）`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

async function waitForPoolContainers(
  pool: WorkerPool,
  expected: number,
  timeoutMs = 10_000,
): Promise<string[]> {
  let current: string[] = []
  await waitFor(() => {
    current = runningExecutorContainers(pool.containerLabel)
    return current.length === expected
  }, timeoutMs)
  return current
}

const skipReason = probeSandbox()
if (skipReason !== null) console.warn(`[协议缝] 跳过：${skipReason}`)
const seam = skipReason === null ? describe : describe.skip

seam('协议缝：真容器 + 真编译器', () => {
  beforeAll(() => {
    // 进容器的是**编好的** JS：容器里有 node 没有 tsc。每次跑都重新编一次，
    // 免得测到上次留下的旧 worker。
    execFileSync(join(PACKAGE_DIR, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.build.json'], {
      cwd: PACKAGE_DIR,
      stdio: 'inherit',
    })
  }, 120_000)

  it(
    '能编译的代码 → passed（tests 为 null 是合法输入）',
    async () => {
      const feedback = await runInSandbox({ source: COMPILES, tests: null }, { image: IMAGE })

      expect(feedback.status).toBe('passed')
      expect(feedback.diagnostics).toEqual([])
      expect(feedback.tests).toEqual([])
      expect(feedback.runMs).toBeNull()
      expect(feedback.stdout).toBe('')
      expect(feedback.stderr).toBe('')
      expect(feedback.truncated).toEqual({ stdout: false, stderr: false })
      // 编译耗时是驱动层测出来的真数字，不是 02b 演示里那个占位 0。
      expect(feedback.compileMs).toBeGreaterThan(0)
      // ADR 0005：工具链版本从容器里取，且就是钉死的那一个。
      expect(feedback.toolchain).toMatch(/^rustc 1\.83\.0/)
    },
    TEST_TIMEOUT,
  )

  it(
    '语法错误 → compile_error，诊断带行列与编译器原文',
    async () => {
      const feedback = await runInSandbox({ source: SYNTAX_ERROR }, { image: IMAGE })

      expect(feedback.status).toBe('compile_error')
      expect(feedback.runMs).toBeNull()
      expect(feedback.tests).toEqual([])

      const first = feedback.diagnostics[0]
      if (first === undefined) throw new Error('编译错误却没有任何诊断')
      expect(first.level).toBe('error')
      expect(first.message).toContain('expected expression')
      // 原文指向学员写的第 2 行第 20 列：注入的测试模块若混进来，这个位置就会变。
      expect(first.rendered).toContain('src/main.rs:2:20')
      expect(first.spans.some((span) => span.lineStart === 2 && span.columnStart === 20)).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'worker 启动先报 ready；同一个会话里两次 run 串行、按 runId 配对',
    async () => {
      const session = await openWorkerSession({ image: IMAGE })
      try {
        // ready 是握手里收到的第一行，版本取自容器里的 rustc。
        expect(session.toolchain).toMatch(/^rustc 1\.83\.0/)
        expect(session.container).toContain('code-learn-executor-')

        const first = await session.run({ runId: 'pair-a', source: COMPILES })
        const second = await session.run({
          runId: 'pair-b',
          source: 'fn main() {\n    let double = 21 * 2;\n    println!("{double}");\n}\n',
        })

        // 一问一答：两次回答分别回到各自问的那一次。
        expect(first.runId).toBe('pair-a')
        expect(second.runId).toBe('pair-b')
        expect(first.status).toBe('passed')
        expect(second.status).toBe('passed')
      } finally {
        await session.close()
      }
    },
    TEST_TIMEOUT,
  )

  it(
    '容器以无网络、cap 全丢、runc 启动',
    async () => {
      const session = await openWorkerSession({ image: IMAGE })
      try {
        const infos = JSON.parse(
          execFileSync('docker', ['inspect', session.container], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
          }),
        ) as Inspect[]
        const info = infos[0]
        if (info === undefined) throw new Error('docker inspect 没有返回容器')

        // 这条只证明「这两个 flag 真的传到了 docker」；行为层面的证明（CapEff 全 0、
        // 无网络、只读根、内存与 pids 上限）在下面「沙箱里逐条验证」那条用例里。
        expect(info.HostConfig.NetworkMode).toBe('none')
        expect(info.HostConfig.CapDrop).toContain('ALL')
        expect(info.HostConfig.Runtime).toBe(DEFAULT_RUNTIME)
      } finally {
        await session.close()
      }
    },
    TEST_TIMEOUT,
  )

  it(
    '请求带测试、全绿 → passed：逐条带测试函数名与通过状态，编译与运行耗时分开',
    async () => {
      const feedback = await runInSandbox(
        // 学员自己那条必失败的测试与注入的测试一起进同一个 crate：判定只看后者。
        { source: `${DOUBLER}${LEARNER_OWN_FAILING_TEST}`, tests: PASSING_HIDDEN_TESTS },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('passed')
      expect(feedback.diagnostics).toEqual([])
      expect(feedback.stdout).toBe('')
      expect(feedback.stderr).toBe('')
      expect(feedback.truncated).toEqual({ stdout: false, stderr: false })

      // 名字是测试函数名，不是 libtest 那个带模块前缀的全名（契约响应行的 `name`）。
      expect(feedback.tests.map((test) => test.name).sort()).toEqual(['doubles_negative', 'doubles_two'])
      expect(feedback.tests.every((test) => test.status === 'passed')).toBe(true)

      // 两段耗时分别报：编译阶段与运行阶段都真的跑过，各自有自己的数字。
      expect(feedback.compileMs).toBeGreaterThan(0)
      if (feedback.runMs === null) throw new Error('跑过测试却没有运行耗时')
      expect(feedback.runMs).toBeGreaterThan(0)
    },
    TEST_TIMEOUT,
  )

  it(
    '注入的测试里有一条断言失败 → test_failed：指得出是哪一条，并带 panic 文本',
    async () => {
      const feedback = await runInSandbox(
        { source: DOUBLER, tests: FAILING_HIDDEN_TESTS },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('test_failed')
      expect(feedback.diagnostics).toEqual([])
      expect(feedback.tests).toHaveLength(2)

      const failed = feedback.tests.find((test) => test.status === 'failed')
      if (failed === undefined) throw new Error('test_failed 却没有一条失败的测试')
      expect(failed.name).toBe('doubles_negative_numbers')
      // panic 文本是 libtest 捕获的那一段原文，不是我们重写的措辞。
      expect(failed.panic).toContain('assertion `left == right` failed')
      expect(failed.panic).toContain('left: -6')

      const passed = feedback.tests.find((test) => test.name === 'doubles_small_numbers')
      expect(passed?.status).toBe('passed')
      expect(passed?.panic).toBeUndefined()

      expect(feedback.compileMs).toBeGreaterThan(0)
      if (feedback.runMs === null) throw new Error('跑过测试却没有运行耗时')
      expect(feedback.runMs).toBeGreaterThan(0)
    },
    TEST_TIMEOUT,
  )

  it(
    '学员自己写的必失败 #[test] 不参与判定：只跑注入的那个模块',
    async () => {
      const feedback = await runInSandbox(
        { source: `${DOUBLER}${LEARNER_OWN_FAILING_TEST}`, tests: PASSING_HIDDEN_TESTS },
        { image: IMAGE },
      )

      // 学员那条测试若参与了判定，这里会是 test_failed 或多出一条 `learner_own_failing_test`。
      expect(feedback.status).toBe('passed')
      expect(feedback.tests.map((test) => test.name).sort()).toEqual(['doubles_negative', 'doubles_two'])
    },
    TEST_TIMEOUT,
  )

  it(
    '带测试 + 第 2 行语法错误 → compile_error：学员的行号不变，且不进入运行阶段',
    async () => {
      const feedback = await runInSandbox(
        { source: SYNTAX_ERROR, tests: PASSING_HIDDEN_TESTS },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('compile_error')

      // 注入在末尾之后：诊断仍指向学员写的第 2 行第 20 列，没有被测试模块推走。
      const first = feedback.diagnostics[0]
      if (first === undefined) throw new Error('编译错误却没有任何诊断')
      expect(first.level).toBe('error')
      expect(first.rendered).toContain('src/main.rs:2:20')
      expect(first.spans.some((span) => span.lineStart === 2 && span.columnStart === 20)).toBe(true)

      // 编译失败就停在编译阶段：没有运行耗时，也没有测试结果。
      expect(feedback.runMs).toBeNull()
      expect(feedback.tests).toEqual([])
      expect(feedback.stdout).toBe('')
      expect(feedback.compileMs).toBeGreaterThan(0)
    },
    TEST_TIMEOUT,
  )

  it(
    '注入的模块里一条 #[test] 都没有 → test_error，不是「全绿」（没有判定就不能说通过）',
    async () => {
      const feedback = await runInSandbox(
        { source: DOUBLER, tests: { module: HIDDEN_MODULE, code: '// 内容作者忘了写 #[test]' } },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('test_error')
      expect(feedback.tests).toEqual([])
    },
    TEST_TIMEOUT,
  )

  it(
    '容器加固参数：只读根、tmpfs、pids、内存、OOM 分数、--init',
    async () => {
      const session = await openWorkerSession({ image: IMAGE })
      try {
        const infos = JSON.parse(
          execFileSync('docker', ['inspect', session.container], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
          }),
        ) as Inspect[]
        const info = infos[0]
        if (info === undefined) throw new Error('docker inspect 没有返回容器')

        expect(info.HostConfig.ReadonlyRootfs).toBe(true)
        expect(info.HostConfig.Tmpfs).toEqual({
          '/dev/shm': 'ro,size=64m',
          '/tmp': 'rw,size=64m,mode=1777',
          '/work': 'rw,size=512m,mode=1777,exec',
        })
        expect(info.HostConfig.PidsLimit).toBe(512)
        expect(info.HostConfig.Memory).toBe(2 * 1024 * 1024 * 1024)
        expect(info.HostConfig.MemorySwap).toBe(2 * 1024 * 1024 * 1024)
        expect(info.HostConfig.OomScoreAdj).toBe(500)
        expect(info.HostConfig.Init).toBe(true)
      } finally {
        await session.close()
      }
    },
    TEST_TIMEOUT,
  )

  it(
    '沙箱里逐条验证：根只读、/work 与 /tmp 可写、/dev/shm 只读、cap 全丢、无网络、pids 512、内存上限、OOM 分数',
    async () => {
      const feedback = await runInSandbox(
        { source: 'fn main() {}\n', tests: HARDENING_TESTS },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('passed')
      expect(feedback.tests.map((test) => test.name).sort()).toEqual([
        'capabilities_are_all_dropped',
        'dev_shm_is_read_only',
        'pids_limit_is_enforced',
        'root_is_read_only',
        'run_phase_limits_are_visible',
        'there_is_no_network',
        'work_and_tmp_are_writable',
      ])
      expect(feedback.tests.every((test) => test.status === 'passed')).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    '编译阶段的输出超过 256 KiB → 单流截断并置位 truncated.stdout',
    async () => {
      const feedback = await runInSandbox({ source: MANY_WARNINGS, tests: null }, { image: IMAGE })

      expect(feedback.truncated.stdout).toBe(true)
      expect(feedback.truncated.stderr).toBe(false)
      // 02b 的规矩：输出不完整就只能 test_error，不能假装知道它是全绿。
      expect(feedback.status).toBe('test_error')
      expect(feedback.compileMs).toBeGreaterThan(0)
    },
    TEST_TIMEOUT,
  )

  it(
    '运行阶段的流被无限打印灌满 → truncated.stdout 置位，墙钟到点判 timeout',
    async () => {
      const feedback = await runInSandbox(
        { source: 'fn main() {}\n', tests: FLOODING_TESTS, limits: { runMs: 1_500 } },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('timeout')
      expect(feedback.truncated.stdout).toBe(true)
      // 02d 偏离第 4 条不变：运行阶段的 stdout 仍是空串；标记说的是被收下又被截断的那条 cargo 流。
      expect(feedback.stdout).toBe('')
    },
    TEST_TIMEOUT,
  )

  it(
    '死循环 → timeout：运行阶段墙钟到点，编译阶段已捕获的诊断仍在响应里',
    async () => {
      const feedback = await runInSandbox(
        { source: SLEEP_LOOP_SOURCE, tests: SLEEP_LOOP_TESTS },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('timeout')
      expect(
        feedback.diagnostics.some((diagnostic) => diagnostic.message.includes('unused variable')),
      ).toBe(true)
      if (feedback.runMs === null) throw new Error('跑过运行阶段却没有运行耗时')
      expect(feedback.runMs).toBeGreaterThanOrEqual(4_000)
      expect(feedback.runMs).toBeLessThan(10_000)
    },
    TEST_TIMEOUT,
  )

  it(
    '编译阶段超过预算 → timeout，不干等（默认 30 s 由 DEFAULT_LIMITS 钉住，这里用自定义预算走同一代码路径）',
    async () => {
      const started = Date.now()
      const feedback = await runInSandbox(
        { source: MANY_WARNINGS, tests: null, limits: { compileMs: 250 } },
        { image: IMAGE },
      )
      const elapsed = Date.now() - started

      expect(feedback.status).toBe('timeout')
      expect(feedback.runMs).toBeNull()
      // 被掐断时 rustc 是否已经吐出诊断取决于它的启动速度；保留已读前缀由
      // parseCompile.test.ts 的 readCompileDiagnosticsPrefix 用例固定。这里只断言
      // 预算到点就按 timeout 收场，不把“截到诊断”变成对机器速度的依赖。
      if (feedback.compileMs < 250) throw new Error(`compileMs 小于预算就收场了：${feedback.compileMs}`)
      expect(elapsed).toBeLessThan(15_000)
    },
    TEST_TIMEOUT,
  )

  it(
    '运行阶段的后代用 setsid 逃出进程组并攥着管道：Run 仍按时收场',
    async () => {
      const started = Date.now()
      const feedback = await runInSandbox(
        { source: 'fn main() {}\n', tests: SETSID_ORPHAN_PASSES, limits: { runMs: 1_500 } },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('passed')
      expect(Date.now() - started).toBeLessThan(10_000)
    },
    TEST_TIMEOUT,
  )

  it(
    '被预算掐掉时，逃出进程组的后代不能阻止 timeout 返回',
    async () => {
      const started = Date.now()
      const feedback = await runInSandbox(
        { source: 'fn main() {}\n', tests: SETSID_ORPHAN_AND_HANGS, limits: { runMs: 1_500 } },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('timeout')
      if (feedback.runMs === null) throw new Error('跑过运行阶段却没有运行耗时')
      expect(feedback.runMs).toBeGreaterThanOrEqual(1_000)
      expect(feedback.runMs).toBeLessThan(6_000)
      expect(Date.now() - started).toBeLessThan(15_000)
    },
    TEST_TIMEOUT,
  )

  it(
    '运行阶段被掐掉时保留已完成的那条测试（status 仍是 timeout）',
    async () => {
      const feedback = await runInSandbox(
        { source: 'fn main() {}\n', tests: PARTIAL_RUN_TESTS, limits: { runMs: 1_500 } },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('timeout')
      expect(feedback.tests.map((test) => test.name)).toEqual(['a_passes'])
      expect(feedback.tests[0]?.status).toBe('passed')
    },
    TEST_TIMEOUT,
  )

  it(
    '运行阶段的 2 s CPU 预算先于墙钟到点：纯 CPU 空转判 timeout',
    async () => {
      const feedback = await runInSandbox(
        { source: 'fn main() {}\n', tests: SPINNING_TESTS, limits: { runMs: 20_000 } },
        { image: IMAGE },
      )

      expect(feedback.status).toBe('timeout')
      if (feedback.runMs === null) throw new Error('跑过运行阶段却没有运行耗时')
      expect(feedback.runMs).toBeGreaterThanOrEqual(1_000)
      expect(feedback.runMs).toBeLessThan(10_000)
    },
    TEST_TIMEOUT,
  )

  it(
    '一次 fork 炸弹之后，紧接着的一次正常 Run 仍然通过',
    async () => {
      const bomb = await runInSandbox(
        { source: 'fn main() {}\n', tests: FORK_BOMB_TESTS, limits: { runMs: 1_500 } },
        { image: IMAGE },
      )
      expect(bomb.status).toBe('timeout')

      const normal = await runInSandbox({ source: COMPILES, tests: null }, { image: IMAGE })
      expect(normal.status).toBe('passed')
    },
    TEST_TIMEOUT,
  )

  it(
    '同一学员标识的连续两次 Run 复用同一个 worker 与同一个构建目录',
    async () => {
      const pool = new WorkerPool({ image: IMAGE, idleRecycleMs: 30_000 })
      try {
        const first = await pool.run({
          runId: 'reuse-a:run-1',
          source: 'fn main() {}\n',
          tests: {
            module: HIDDEN_MODULE,
            code: `#[test]
fn plants_build_marker() {
    std::fs::write("/work/crate/target/reuse-marker", "kept").unwrap();
}`,
          },
        })
        expect(first.status).toBe('passed')
        const created = await waitForPoolContainers(pool, 1)
        const container = created[0]
        if (container === undefined) throw new Error('第一次 Run 之后没有找到本池容器')

        const second = await pool.run({
          runId: 'reuse-a:run-2',
          source: 'fn main() {}\n',
          tests: {
            module: HIDDEN_MODULE,
            code: `#[test]
fn sees_build_marker() {
    assert_eq!(std::fs::read_to_string("/work/crate/target/reuse-marker").unwrap(), "kept");
}`,
          },
        })
        expect(second.status).toBe('passed')
        // 复用同一 worker：第二次 Run 之后还是同一个容器，没有新起容器。
        expect(await waitForPoolContainers(pool, 1)).toEqual([container])
      } finally {
        await pool.close()
      }
    },
    TEST_TIMEOUT,
  )

  it(
    '上一次 Run 的源码、残留文件与符号链接不会出现在下一次，构建目录仍保留',
    async () => {
      const pool = new WorkerPool({ image: IMAGE, idleRecycleMs: 30_000 })
      try {
        const first = await pool.run({
          runId: 'reset-a:run-1',
          source: 'fn main() {\n    println!("old");\n}\n\nfn old_source_marker() {}\n',
          tests: {
            module: HIDDEN_MODULE,
            code: `#[test]
fn plants_residue() {
    std::fs::write("/work/crate/target/reuse-marker", "kept").unwrap();
    std::fs::write("/work/crate/src/old_helper.rs", "// leftover").unwrap();
    std::fs::write("/tmp/poisoned-main", "// poisoned").unwrap();
    std::fs::remove_file("/work/crate/src/main.rs").unwrap();
    std::os::unix::fs::symlink("/tmp/poisoned-main", "/work/crate/src/main.rs").unwrap();
}`,
          },
        })
        expect(first.status).toBe('passed')

        const second = await pool.run({
          runId: 'reset-a:run-2',
          source: 'fn main() {}\n\nfn current_source_marker() {}\n',
          tests: {
            module: HIDDEN_MODULE,
            code: `#[test]
fn source_is_clean_and_build_dir_is_kept() {
    use std::path::Path;
    assert_eq!(std::fs::read_to_string("/work/crate/target/reuse-marker").unwrap(), "kept");
    assert!(!Path::new("/work/crate/src/old_helper.rs").exists(), "旧的源文件残留了");
    let main_rs = std::fs::read_to_string("/work/crate/src/main.rs").unwrap();
    let metadata = std::fs::symlink_metadata("/work/crate/src/main.rs").unwrap();
    assert!(!metadata.file_type().is_symlink(), "main.rs 还是符号链接");
    let old = ["old_", "source_marker"].concat();
    let current = ["current_", "source_marker"].concat();
    assert!(!main_rs.contains(&old), "上一次的源码漏进来了：{main_rs}");
    assert!(main_rs.contains(&current), "这一次的源码没写进去：{main_rs}");
    assert_eq!(std::fs::read_to_string("/tmp/poisoned-main").unwrap(), "// poisoned");
}`,
          },
        })
        expect(second.status).toBe('passed')
      } finally {
        await pool.close()
      }
    },
    TEST_TIMEOUT,
  )

  it(
    '不同学员标识的 worker 与构建产物互不可见',
    async () => {
      const pool = new WorkerPool({ image: IMAGE, idleRecycleMs: 30_000 })
      try {
        const a1 = await pool.run({
          runId: 'isolation-a:run-1',
          source: 'fn main() {}\n',
          tests: {
            module: HIDDEN_MODULE,
            code: `#[test]
fn a_plants() {
    std::fs::write("/work/crate/target/a-marker", "A").unwrap();
}`,
          },
        })
        expect(a1.status).toBe('passed')

        const b1 = await pool.run({
          runId: 'isolation-b:run-1',
          source: 'fn main() {}\n',
          tests: {
            module: HIDDEN_MODULE,
            code: `#[test]
fn b_is_isolated() {
    assert!(!std::path::Path::new("/work/crate/target/a-marker").exists());
    std::fs::write("/work/crate/target/b-marker", "B").unwrap();
}`,
          },
        })
        expect(b1.status).toBe('passed')
        const afterB = await waitForPoolContainers(pool, 2)

        const a2 = await pool.run({
          runId: 'isolation-a:run-2',
          source: 'fn main() {}\n',
          tests: {
            module: HIDDEN_MODULE,
            code: `#[test]
fn a_still_isolated() {
    assert_eq!(std::fs::read_to_string("/work/crate/target/a-marker").unwrap(), "A");
    assert!(!std::path::Path::new("/work/crate/target/b-marker").exists());
}`,
          },
        })
        expect(a2.status).toBe('passed')
        // 两个标识各一个容器，A 的第二次 Run 复用 A 的容器（不新建）。
        expect(await waitForPoolContainers(pool, 2)).toEqual(afterB)
      } finally {
        await pool.close()
      }
    },
    TEST_TIMEOUT,
  )

  it(
    '空闲回收：超过配置的空闲时长后回收 worker，同一个标识的下一次 Run 起新 worker',
    async () => {
      const pool = new WorkerPool({ image: IMAGE, idleRecycleMs: 400 })
      try {
        const first = await pool.run({ runId: 'idle-a:run-1', source: COMPILES })
        expect(first.status).toBe('passed')
        const created = await waitForPoolContainers(pool, 1)
        const firstContainer = created[0]
        if (firstContainer === undefined) throw new Error('第一次 Run 之后没有找到本池容器')

        await waitFor(() => !containerExists(firstContainer), 10_000)
        await waitForPoolContainers(pool, 0)

        const second = await pool.run({ runId: 'idle-a:run-2', source: COMPILES })
        expect(second.status).toBe('passed')
        const afterSecond = await waitForPoolContainers(pool, 1)
        expect(afterSecond[0]).not.toBe(firstContainer)
      } finally {
        await pool.close()
      }
    },
    TEST_TIMEOUT,
  )
})
