import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import { DEFAULT_IMAGE } from '@code-learn/executor'

import { buildApp } from '../app.js'
import type { Curriculum, ExerciseDocument } from '../curriculum/types.js'
import type { Feedback } from './contract.js'
import type { RunRecord } from './realExecutor.js'

/**
 * 06 的生产路径：**HTTP `/api/run` → 默认真执行器（带题库）→ 真 worker 池 → 真容器 → rustc**。
 *
 * 与 04 的测试专用注入包装不同，这里的 **Hidden Test** 与 **Test Label** 全部来自题库：
 * `judge: tests` 的题由 `realExecutor` 把 `--tests--` 交给 worker、把结果按函数名对回
 * `--labels--`；`judge: compile` 的题 `tests: null`，不注入任何测试。
 *
 * 需要 Linux 上的 Docker 与工具链镜像（与执行器协议缝同一前提），GitHub 托管的 runner 上
 * 跳过并打印原因。runtime 用默认的 `runc`（ADR 0009 的本地档）。
 */

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'packages', 'executor')
const IMAGE = process.env['EXECUTOR_IMAGE'] ?? DEFAULT_IMAGE
const TEST_TIMEOUT = 60_000

// 第 2 行的 `1 +;` 是故意的：诊断必须指到学员写的那一行上，注入的测试模块不改变行号。
const SYNTAX_ERROR = 'fn main() {\n    let total = 1 +;\n    println!("{total}");\n}\n'

/** 一道 `judge: tests` 题（basics-01）的正确解：`count_words` 是**私有**函数。 */
const SOLVES_BASICS_01 = `fn main() {
    println!("{}", count_words("hello rust world"));
}

fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}
`

/** 学员把函数改成另一个名字：学员代码自身能编译，注入的 Hidden Test 找不到 `count_words`。 */
const RENAMED_BASICS_01 = `fn main() {
    println!("{}", count_word("hello rust world"));
}

fn count_word(text: &str) -> usize {
    text.split_whitespace().count()
}
`

/** 学员在 Hidden Test 调用到的函数里 println!：通过时也应该在 Feedback.stdout 里看到。 */
const PRINTING_BASICS_01 = `fn main() {
    println!("main 不运行");
}

fn count_words(text: &str) -> usize {
    println!("count_words: {text}");
    text.split_whitespace().count()
}
`

/** 学员打印远超 256 KiB；判定仍应来自测试行，而不是因为尾部汇总被截掉就落平台错误。 */
const NOISY_PASSING_BASICS_01 = `fn main() {
    println!("main 不运行");
}

fn count_words(text: &str) -> usize {
    println!("{}", "x".repeat(300 * 1024));
    text.split_whitespace().count()
}
`

/** 编译通过但隐藏测试断言失败（全部返回 0）。 */
const WRONG_BASICS_01 = `fn main() {
    println!("{}", count_words("hello rust world"));
}

fn count_words(_text: &str) -> usize {
    0
}
`

/** 学员自己写的必失败 `#[test]`：它不参与判定（只跑注入的 `__hidden_tests` 模块）。 */
const SOLVES_BASICS_01_WITH_OWN_FAILING_TEST = `${SOLVES_BASICS_01}
#[test]
fn learner_own_failing_test() {
    assert_eq!(1, 2, "学员自己写的测试，故意必失败");
}
`

/** 生产路径下的死循环：隐藏测试调用 `count_words` 时撞上运行阶段预算。 */
const HOSTILE_LOOP = `fn main() {}

fn count_words(_text: &str) -> usize {
    loop {
        std::hint::spin_loop();
    }
}
`

/** 生产路径下的 fork 炸弹：每次调用都 spawn 一个 `sleep`。 */
const HOSTILE_FORK = `fn main() {}

fn count_words(_text: &str) -> usize {
    loop {
        let _ = std::process::Command::new("sh").arg("-c").arg("sleep 30").spawn();
    }
}
`

/** 生产路径下的巨量输出：绕过 libtest 的捕获直接往 fd 1 写。 */
const HOSTILE_FLOOD = `fn main() {}

fn count_words(_text: &str) -> usize {
    use std::io::Write;
    use std::os::fd::FromRawFd;
    let mut out = unsafe { std::fs::File::from_raw_fd(1) };
    let line = "X".repeat(1024);
    loop {
        out.write_all(line.as_bytes()).unwrap();
    }
}
`

const BASICS_01_TESTS = [
  { name: 'counts_three_words', label: '三个单词按空白切开，应返回 3' },
  { name: 'collapses_runs_of_whitespace', label: '多个连续空格只算一个分隔，首尾空白不算单词' },
]

/** libtest 的返回顺序不是契约的一部分：断言时按函数名排序。 */
function byName<T extends { name: string }>(tests: T[]): T[] {
  return [...tests].sort((left, right) => left.name.localeCompare(right.name))
}

function compileOnlyCurriculum(): Curriculum {
  const exercise: ExerciseDocument = {
    id: 'compile-01',
    title: '修好编译错误',
    language: 'rust',
    judge: 'compile',
    goal: '让这段代码编译通过。',
    startingCode: 'fn main() {\n    // TODO: 修好编译错误\n}\n',
    hints: [],
    tests: null,
    labels: null,
    solution: 'fn main() {}\n',
  }
  return {
    chapters: [
      { id: 'compile', title: '编译', exercises: [{ id: exercise.id, title: exercise.title }] },
    ],
    exercises: new Map([[exercise.id, exercise]]),
  }
}

function testsOnlyCurriculum(tests: string, labels: Record<string, string>): Curriculum {
  const exercise: ExerciseDocument = {
    id: 'tests-01',
    title: '常量断言',
    language: 'rust',
    judge: 'tests',
    goal: '让这段代码与 Hidden Test 一起编译通过。',
    startingCode: 'fn main() {}\n',
    hints: [],
    tests,
    labels,
    solution: 'fn main() {}\n',
  }
  return {
    chapters: [
      { id: 'tests', title: '测试', exercises: [{ id: exercise.id, title: exercise.title }] },
    ],
    exercises: new Map([[exercise.id, exercise]]),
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
    return `镜像 ${IMAGE} 不存在：GitHub 托管的 runner 不构建这个 1.3 GB 的镜像（构建命令见 docs/setup/smoke-rust.sh）`
  }

  return null
}

const skipReason = probeSandbox()
if (skipReason !== null) console.warn(`[真执行器接缝] 跳过：${skipReason}`)
const seam = skipReason === null ? describe : describe.skip

seam('真执行器接缝：HTTP → 真 worker → 真编译器', () => {
  beforeAll(() => {
    // 容器里跑的是编好的 dist/（包括 worker.js），不是 TypeScript 源码。
    execFileSync(join(PACKAGE_DIR, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.build.json'], {
      cwd: PACKAGE_DIR,
      stdio: 'inherit',
    })
  }, 120_000)

  let app: ReturnType<typeof buildApp> | null = null

  afterEach(async () => {
    if (app !== null) {
      await app.close()
      app = null
    }
  })

  /** 不注入 `runExecutor`：走 `buildApp()` 默认的真执行器 + 真题库（生产接线）。 */
  function productionApp(records?: RunRecord[], curriculum?: Curriculum) {
    return buildApp({
      ...(curriculum === undefined ? {} : { curriculum }),
      realExecutor: {
        poolOptions: { image: IMAGE, idleRecycleMs: 30_000 },
        ...(records === undefined
          ? {}
          : { recordRun: (record: RunRecord) => records.push(record) }),
      },
    })
  }

  it(
    '语法错误经 /api/run 返回真实 rustc 的 compile_error：诊断原文、行号与 API 的 runId',
    async () => {
      const records: RunRecord[] = []
      app = productionApp(records)

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'basics-01', code: SYNTAX_ERROR, learnerId: '06-compile-error' },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.runId).toMatch(/^[0-9a-f-]{36}$/)
      expect(body.status).toBe('compile_error')
      expect(Object.hasOwn(body, 'sampleSolution')).toBe(false)
      expect(body.tests).toEqual([])
      expect(body.toolchain).toMatch(/^rustc 1\.83\.0/)
      expect(body.durationMs).toBeGreaterThan(0)

      const first = body.diagnostics[0]
      if (first === undefined) throw new Error('编译错误却没有任何诊断')
      expect(first.rendered).toContain('src/main.rs:2:20')
      expect(first.spans.some((span) => span.lineStart === 2 && span.columnStart === 20)).toBe(true)

      expect(records).toHaveLength(1)
      expect(records[0]?.status).toBe('compile_error')
      expect(records[0]?.worker).toBe('cold')
      expect(records[0]?.runMs).toBeNull()
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：注入模块自身编译失败时仍是 compile_error，过滤掉隐藏测试源码与注入行号',
    async () => {
      app = productionApp()

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'basics-01',
          code: RENAMED_BASICS_01,
          learnerId: '07-hidden-compile-error',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('compile_error')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toEqual([])

      const learnerLines =
        RENAMED_BASICS_01.split('\n').length - (RENAMED_BASICS_01.endsWith('\n') ? 1 : 0)
      expect(
        body.diagnostics.every((diagnostic) =>
          diagnostic.spans.every(
            (span) => span.lineStart >= 1 && span.lineEnd <= learnerLines,
          ),
        ),
      ).toBe(true)
      const visible = JSON.stringify(body.diagnostics)
      expect(visible).not.toContain('assert_eq!(count_words')
      expect(visible).not.toContain('src/main.rs:14')
      expect(visible).not.toContain('__hidden_tests')
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：注入模块的 unused import warning 不进入 passed 的 Feedback',
    async () => {
      const hiddenTests = `#[test]
fn always_ok() {
    assert_eq!(1, 1);
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, { always_ok: '常量断言应通过' }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'tests-01', code: 'fn main() {}\n', learnerId: '07-hidden-warning' },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('passed')
      expect(body.diagnostics).toEqual([])
      expect(body.tests).toEqual([
        { name: 'always_ok', label: '常量断言应通过', status: 'passed' },
      ])
      expect(JSON.stringify(body)).not.toContain('__hidden_tests')
      expect(JSON.stringify(body)).not.toContain('src/main.rs:')
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：Hidden Test 全绿 → passed，逐条带题库的 Test Label；同一学员第二次走热路径',
    async () => {
      const records: RunRecord[] = []
      app = productionApp(records)
      const payload = { exerciseId: 'basics-01', code: SOLVES_BASICS_01, learnerId: '06-tests-pass' }

      const first = await app.inject({ method: 'POST', url: '/api/run', payload })
      const second = await app.inject({ method: 'POST', url: '/api/run', payload })

      expect(first.statusCode).toBe(200)
      const firstBody = first.json() as Feedback
      expect(firstBody.status).toBe('passed')
      expect(firstBody.sampleSolution).toContain('text.split_whitespace().count()')
      expect(firstBody.sampleSolution).not.toContain('```')
      expect(
        byName(firstBody.tests).map((test) => ({
          name: test.name,
          label: test.label,
          status: test.status,
        })),
      ).toEqual(byName(BASICS_01_TESTS).map((test) => ({ ...test, status: 'passed' })))
      expect((second.json() as Feedback).status).toBe('passed')
      expect(records.map((record) => record.worker)).toEqual(['cold', 'warm'])
      expect(records[0]?.runMs).not.toBeNull()
      expect(records[0]?.durationMs).toBeGreaterThan(0)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：Hidden Test 调用到的学员 println! 出现在 Feedback.stdout',
    async () => {
      app = productionApp()

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'basics-01',
          code: PRINTING_BASICS_01,
          learnerId: '07-learner-stdout',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('passed')
      expect(body.stdout).toContain('count_words: hello rust world')
      expect(body.stdout).toContain('count_words:   a   b ')
      expect(body.stdout).not.toContain('main 不运行')
      expect(body.stdout).not.toContain('running 2 tests')
      expect(body.stdout).not.toContain('test result:')
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：学员打印超过 256 KiB 仍按测试判定，stdout 截断并置位 truncated.stdout',
    async () => {
      app = productionApp()

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'basics-01',
          code: NOISY_PASSING_BASICS_01,
          learnerId: '07-learner-noisy-stdout',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('passed')
      expect(body.tests).toHaveLength(2)
      expect(body.tests.every((test) => test.status === 'passed')).toBe(true)
      expect(body.stdout.length).toBeGreaterThan(0)
      expect(Buffer.byteLength(body.stdout, 'utf8')).toBeLessThanOrEqual(256 * 1024)
      expect(body.truncated.stdout).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：两条失败 Hidden Test 各打印 300 KiB 仍是 test_failed，两条 panic 都在',
    async () => {
      const hiddenTests = `#[test]
fn fails_big_one() {
    println!("{}", "a".repeat(300 * 1024));
    assert_eq!(1, 2);
}

#[test]
fn fails_big_two() {
    println!("{}", "b".repeat(300 * 1024));
    assert_eq!(2, 3);
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, {
          fails_big_one: '第一条大段打印后断言失败',
          fails_big_two: '第二条大段打印后断言失败',
        }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'tests-01',
          code: 'fn main() {}\n',
          learnerId: '07-two-failing-noisy',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('test_failed')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toHaveLength(2)
      expect(body.tests.every((test) => test.status === 'failed')).toBe(true)
      expect(body.tests.every((test) => (test.panic ?? '').includes('assertion'))).toBe(true)
      expect(body.tests.map((test) => test.label)).toEqual([
        '第一条大段打印后断言失败',
        '第二条大段打印后断言失败',
      ])
      expect(body.stdout.length).toBeGreaterThan(0)
      expect(Buffer.byteLength(body.stdout, 'utf8')).toBeLessThanOrEqual(256 * 1024)
      expect(body.truncated.stdout).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：段体打印 300 KiB 形似骨架的 failures: 行仍按判定，不落 test_error',
    async () => {
      const hiddenTests = `#[test]
fn noisy_pass_lookalike() {
    for _ in 0..30_000 {
        println!("failures:");
    }
}

#[test]
fn noisy_fail_lookalike() {
    for _ in 0..30_000 {
        println!("failures:");
    }
    assert_eq!(1, 2);
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, {
          noisy_pass_lookalike: '大段形似 failures 行的通过测试',
          noisy_fail_lookalike: '大段形似 failures 行的失败测试',
        }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'tests-01',
          code: 'fn main() {}\n',
          learnerId: '07-lookalike-lines',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('test_failed')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toHaveLength(2)
      expect(body.tests.map((test) => test.status).sort()).toEqual(['failed', 'passed'])
      expect(Buffer.byteLength(body.stdout, 'utf8')).toBeLessThanOrEqual(256 * 1024)
      expect(body.truncated.stdout).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：两条失败测试的大 panic 仍 test_failed，panic 截断有标记且名单完整',
    async () => {
      const hiddenTests = `#[test]
fn huge_panic_one() {
    panic!("assertion failed: {}", "z".repeat(300 * 1024));
}

#[test]
fn huge_panic_two() {
    panic!("assertion failed: {}", "y".repeat(300 * 1024));
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, {
          huge_panic_one: '第一条 panic 很大的失败测试',
          huge_panic_two: '第二条 panic 很大的失败测试',
        }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'tests-01',
          code: 'fn main() {}\n',
          learnerId: '07-huge-panics',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('test_failed')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toHaveLength(2)
      expect(body.tests.every((test) => test.status === 'failed')).toBe(true)
      expect(body.tests.every((test) => (test.panic ?? '').includes('assertion failed'))).toBe(
        true,
      )
      expect(body.tests.every((test) => (test.panic ?? '').includes('已截断'))).toBe(true)
      expect(body.truncated.stdout).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：段体重复伪造已知测试名段标题与同名 panic 头时预算不重置、输出有界且仍 test_failed',
    async () => {
      const hiddenTests = `#[test]
fn looping_fake_headers() {
    for _ in 0..100 {
        println!("---- __hidden_tests::looping_fake_headers stdout ----");
        println!("thread '__hidden_tests::looping_fake_headers' panicked at src/main.rs:1:1:");
        println!("{}", "x".repeat(4096));
    }
    assert_eq!(1, 2);
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, {
          looping_fake_headers: '反复伪造段标题与 panic 头仍应失败',
        }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'tests-01',
          code: 'fn main() {}\n',
          learnerId: '07-looping-fake-headers',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('test_failed')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toHaveLength(1)
      expect(body.tests[0]?.status).toBe('failed')
      expect(body.tests[0]?.panic).toBeTruthy()
      expect(Buffer.byteLength(body.stdout, 'utf8')).toBeLessThanOrEqual(256 * 1024)
      expect(body.truncated.stdout).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：段体伪造完整 successes 关闭块后的 300 KiB 文本不消耗骨架预算',
    async () => {
      const hiddenTests = `#[test]
fn fail_small_after_fake() {
    assert_eq!(1, 2);
}

#[test]
fn pass_fake_close_block() {
    println!("successes:");
    println!();
    println!("    __hidden_tests::pass_fake_close_block");
    println!();
    println!("failures:");
    println!("test __hidden_tests::fake ... ok");
    println!("running 9 tests");
    println!("test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s");
    println!("{}", "x".repeat(300 * 1024));
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, {
          fail_small_after_fake: '伪造关闭块后的另一条失败测试',
          pass_fake_close_block: '伪造完整 successes 关闭块的通过测试',
        }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'tests-01',
          code: 'fn main() {}\n',
          learnerId: '07-fake-close-block',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('test_failed')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toHaveLength(2)
      const failed = body.tests.find((test) => test.name === 'fail_small_after_fake')
      expect(failed?.status).toBe('failed')
      expect(failed?.panic).toContain('assertion')
      expect(body.truncated.stdout).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：段体伪造完整 failures 关闭块与 summary 后仍按真实测试判定并保留 panic',
    async () => {
      const hiddenTests = `#[test]
fn fake_fail_close_block() {
    println!("failures:");
    println!();
    println!("    __hidden_tests::fake_fail_close_block");
    println!();
    println!("test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s");
    println!("{}", "x".repeat(300 * 1024));
    assert_eq!(1, 2);
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, {
          fake_fail_close_block: '伪造失败关闭块后真实断言仍要可见',
        }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'tests-01',
          code: 'fn main() {}\n',
          learnerId: '07-fake-failure-close',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('test_failed')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toHaveLength(1)
      expect(body.tests[0]?.status).toBe('failed')
      expect(body.tests[0]?.panic).toContain('assertion')
      expect(Buffer.byteLength(body.stdout, 'utf8')).toBeLessThanOrEqual(256 * 1024)
      expect(body.truncated.stdout).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：全通过时段体伪造完整 successes 关闭块与 summary 后仍 passed',
    async () => {
      const hiddenTests = `#[test]
fn fake_success_close_block() {
    println!("successes:");
    println!();
    println!("    __hidden_tests::fake_success_close_block");
    println!();
    println!("test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s");
    println!("{}", "x".repeat(300 * 1024));
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, {
          fake_success_close_block: '伪造通过关闭块后仍按真实测试 passed',
        }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'tests-01',
          code: 'fn main() {}\n',
          learnerId: '07-fake-success-close',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('passed')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toHaveLength(1)
      expect(body.tests[0]?.status).toBe('passed')
      expect(Buffer.byteLength(body.stdout, 'utf8')).toBeLessThanOrEqual(256 * 1024)
      expect(body.truncated.stdout).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：通过/失败段体裸写 test result 汇总行仍按真实测试判定',
    async () => {
      const hiddenTests = `#[test]
fn fail_bare_summary() {
    println!("test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s");
    assert_eq!(1, 2);
}

#[test]
fn pass_bare_summary() {
    println!("test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s");
    println!("hello");
}
`
      app = productionApp(
        undefined,
        testsOnlyCurriculum(hiddenTests, {
          fail_bare_summary: '失败段体裸写汇总行仍失败',
          pass_bare_summary: '通过段体裸写汇总行仍通过',
        }),
      )

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'tests-01',
          code: 'fn main() {}\n',
          learnerId: '07-bare-summary-lines',
        },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('test_failed')
      expect(body.status).not.toBe('test_error')
      expect(body.tests).toHaveLength(2)
      expect(body.tests.map((test) => test.status).sort()).toEqual(['failed', 'passed'])
      expect(body.stdout).toContain('hello')
      expect(body.stdout).not.toContain('test result:')
      const failed = body.tests.find((test) => test.name === 'fail_bare_summary')
      expect(failed?.panic).toContain('assertion')
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: tests：只要有一条 Hidden Test 断言失败 → test_failed（不是 passed），带 Test Label 与 panic',
    async () => {
      app = productionApp()

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'basics-01', code: WRONG_BASICS_01, learnerId: '06-tests-fail' },
      })

      const body = response.json() as Feedback
      expect(response.statusCode).toBe(200)
      expect(body.status).toBe('test_failed')
      expect(body.tests.map((test) => ({ name: test.name, label: test.label }))).toEqual(
        expect.arrayContaining(BASICS_01_TESTS),
      )
      expect(body.tests).toHaveLength(BASICS_01_TESTS.length)
      expect(body.tests.every((test) => test.status === 'failed')).toBe(true)
      expect(body.tests.every((test) => (test.panic ?? '').includes('assertion'))).toBe(true)
    },
    TEST_TIMEOUT,
  )

  it(
    '只跑注入的 __hidden_tests：学员自己写的必失败 #[test] 不参与判定；隐藏测试能调用私有函数',
    async () => {
      app = productionApp()

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'basics-01',
          code: SOLVES_BASICS_01_WITH_OWN_FAILING_TEST,
          learnerId: '06-own-test',
        },
      })

      const body = response.json() as Feedback
      expect(body.status).toBe('passed')
      expect(byName(body.tests).map((test) => test.name)).toEqual(
        byName(BASICS_01_TESTS).map((test) => test.name),
      )
    },
    TEST_TIMEOUT,
  )

  it(
    'judge: compile：编译成功即 passed、不注入也不跑任何测试；编译失败仍是 compile_error',
    async () => {
      const records: RunRecord[] = []
      const curriculum = compileOnlyCurriculum()
      app = productionApp(records, curriculum)

      const compilesWithFailingTest = `fn main() {}

#[test]
fn learner_own_failing_test() {
    assert_eq!(1, 2);
}
`
      const passed = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'compile-01', code: compilesWithFailingTest, learnerId: '06-compile-ok' },
      })

      const passedBody = passed.json() as Feedback
      expect(passed.statusCode).toBe(200)
      expect(passedBody.status).toBe('passed')
      expect(passedBody.sampleSolution).toBe('fn main() {}\n')
      expect(passedBody.tests).toEqual([])
      expect(records[0]?.runMs).toBeNull()

      // 只有 `cargo build` 会放过 `#[cfg(test)]` 里编不过的代码；`cargo test --no-run` 会红。
      const cfgTestOnlyBroken = `fn main() {}

#[cfg(test)]
mod tests {
    #[test]
    fn does_not_compile_in_test_build() {
        let value: u32 = "不是数字";
        let _ = value;
    }
}
`
      const built = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'compile-01',
          code: cfgTestOnlyBroken,
          learnerId: '06-compile-cfg-test',
        },
      })
      expect((built.json() as Feedback).status).toBe('passed')

      const failed = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: {
          exerciseId: 'compile-01',
          code: 'fn main() {\n    let value: u32 = "不是数字";\n    println!("{value}");\n}\n',
          learnerId: '06-compile-error-2',
        },
      })

      const failedBody = failed.json() as Feedback
      expect(failedBody.status).toBe('compile_error')
      expect(failedBody.tests).toEqual([])
      expect(failedBody.diagnostics.length).toBeGreaterThan(0)
    },
    120_000,
  )

  it(
    '生产路径下 judge: tests 的死循环 → timeout（不是 passed）',
    async () => {
      const records: RunRecord[] = []
      app = productionApp(records)

      const response = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'basics-01', code: HOSTILE_LOOP, learnerId: '06-timeout-learner' },
      })

      expect(response.statusCode).toBe(200)
      const body = response.json() as Feedback
      expect(body.status).toBe('timeout')
      expect(body.durationMs).toBeGreaterThan(0)
      expect(records).toHaveLength(1)
      expect(records[0]?.status).toBe('timeout')
      expect(records[0]?.runMs).not.toBeNull()
    },
    TEST_TIMEOUT,
  )

  it(
    '生产路径下 fork 炸弹与巨量输出被沙箱收掉，另一个学员仍能拿到反馈',
    async () => {
      app = productionApp()

      const fork = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'basics-01', code: HOSTILE_FORK, learnerId: '06-fork-learner' },
      })
      expect((fork.json() as Feedback).status).toBe('timeout')

      const flood = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'basics-01', code: HOSTILE_FLOOD, learnerId: '06-flood-learner' },
      })
      const floodBody = flood.json() as Feedback
      expect(floodBody.status).toBe('timeout')
      expect(floodBody.truncated.stdout).toBe(true)

      const healthy = await app.inject({ method: 'GET', url: '/api/health' })
      expect(healthy.statusCode).toBe(200)

      const normal = await app.inject({
        method: 'POST',
        url: '/api/run',
        payload: { exerciseId: 'basics-01', code: SOLVES_BASICS_01, learnerId: '06-normal-learner' },
      })
      expect(normal.statusCode).toBe(200)
      const normalBody = normal.json() as Feedback
      expect(normalBody.status).toBe('passed')
      expect(
        byName(normalBody.tests).map((test) => ({
          name: test.name,
          label: test.label,
          status: test.status,
        })),
      ).toEqual(byName(BASICS_01_TESTS).map((test) => ({ ...test, status: 'passed' })))
    },
    120_000,
  )
})
