import { readFile } from 'node:fs/promises'

import { buildFeedback } from './buildFeedback.js'
import { runInSandbox } from './driver.js'
import { parseCompileOutput } from './parseCompile.js'
import { parseRunOutput } from './parseLibtest.js'

// 演示用的工具链标签。真实值由驱动层（02c）从 worker 的 ready 行里取；
// 这里写的是四份样例录制时的那个版本，见 fixtures/executor/README.md。重录时一起改。
const TOOLCHAIN = 'rustc 1.83.0'

const USAGE = `把 fixtures/executor/ 里的一份样例输出变成 Feedback JSON。

用法：
  pnpm exec tsx src/cli.ts compile <cargo JSON Lines 文件>   编译阶段：cargo test --no-run --message-format=json
  pnpm exec tsx src/cli.ts run <libtest 文本文件>            运行阶段：cargo test -- --test-threads=1
  pnpm exec tsx src/cli.ts sandbox <Rust 源文件>             把源码送进 Execution Sandbox（真容器、真编译器）编译一次

例（在仓库根目录）：
  pnpm --filter @code-learn/executor demo compile ../../fixtures/executor/compile-error.cargo-test-no-run.jsonl
  pnpm --filter @code-learn/executor demo run ../../fixtures/executor/tests-failed.cargo-test.txt
  pnpm --filter @code-learn/executor demo sandbox ../../fixtures/executor/cases/compile-error/main.rs
`

async function main(argv: readonly string[]): Promise<number> {
  const [kind, file] = argv
  if ((kind !== 'compile' && kind !== 'run' && kind !== 'sandbox') || file === undefined) {
    process.stderr.write(USAGE)
    return 2
  }

  if (kind === 'sandbox') return demoInSandbox(file)

  const stdout = await readFile(file, 'utf8')
  // 样例是录好的输出，进程的退出码与信号没有一起存档，所以解析时当作「不知道」：
  // 判定仍然只靠输出本身（`build-finished` 与 `test result:`）。
  const capture = { stdout, exitCode: null, signalCode: null }

  if (kind === 'compile') {
    const feedback = buildFeedback({
      runId: 'demo',
      toolchain: TOOLCHAIN,
      compile: { outcome: parseCompileOutput(capture), ms: 0, truncated: { stdout: false, stderr: false } },
      run: null,
    })
    process.stderr.write('注：样例里只有输出，没有耗时；compileMs 是占位 0。\n')
    process.stdout.write(`${JSON.stringify(feedback, null, 2)}\n`)
    return 0
  }

  // 两份 libtest 样例都是「编译已经成功」之后录的（见 fixtures/executor/README.md），
  // 编译那一段的输出与耗时都没有存档。这里如实按「编译通过、耗时未知」合成，
  // 不假装测过一个编译阶段。
  const feedback = buildFeedback({
    runId: 'demo',
    toolchain: TOOLCHAIN,
    compile: {
      outcome: { status: 'ok', diagnostics: [], errorReason: null },
      ms: 0,
      truncated: { stdout: false, stderr: false },
    },
    run: {
      outcome: parseRunOutput(capture),
      stdout,
      stderr: '',
      ms: null,
      truncated: { stdout: false, stderr: false },
    },
  })
  process.stderr.write('注：样例里只有运行阶段的输出；compileMs 是占位 0、runMs 是 null。\n')
  process.stdout.write(`${JSON.stringify(feedback, null, 2)}\n`)
  return 0
}

/**
 * 协议缝的演示：源码真的进容器、真的被 `cargo` 编一次。
 *
 * 需要 docker、工具链镜像，以及已经编好的 worker（`pnpm build`）：容器里有 node 没有 tsc，
 * 所以送进去的是 `dist/worker.js`，不是这份 TS。
 */
async function demoInSandbox(file: string): Promise<number> {
  const source = await readFile(file, 'utf8')
  try {
    const feedback = await runInSandbox({ source })
    process.stdout.write(`${JSON.stringify(feedback, null, 2)}\n`)
    // `test_error` 是平台自己的失败，脚本要能据此停手；`compile_error` 是学员的问题，不算失败。
    return feedback.status === 'test_error' ? 1 : 0
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }
}

process.exitCode = await main(process.argv.slice(2))
