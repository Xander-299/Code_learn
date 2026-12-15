import { randomUUID } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { failureFeedback } from './feedback.js'
import type { Feedback } from './feedback.js'
import { DEFAULT_LIMITS, encodeLine, LineSplitter, readReady, readResult } from './protocol.js'
import type { HiddenTests, Limits, RunRequest, WorkerFile, WorkerMessage } from './protocol.js'
import { excerpt, messageOf } from './text.js'
import { buildWorkerBundle } from './workerBundle.js'

/**
 * 宿主侧的驱动层（规格「协议」）：起一个容器、把 worker 送进去、说一次 `run`、读回一条 `result`。
 *
 * 容器按**一次调用**起，容器里的 worker 常驻整个会话；跨 Run 复用 worker 与构建目录是 02f 的活，
 * 本张只管「一问一答」这一层。
 *
 * 规格「沙箱加固」的**容器参数**（无网络、cap 全丢、只读根文件系统、pids 512、内存 2 GiB、
 * OOM 分数偏高、`--init`）在 `src/driver.ts` 的 `docker create` 里；两段的墙钟 / CPU / 输出
 * 上限在 worker 里（`src/phaseRunner.ts`）。驱动只负责起、送 worker、问、收。
 */

/** 与 `infra/executor-image` 的构建结果一致（02a）。 */
export const DEFAULT_IMAGE = 'code-learn/executor:rust1.83.0-node26.15.0'

/** ADR 0009 的 `local` 档：本机就是 `runc`。`hosted` 档切 gVisor 是配置项。 */
export const DEFAULT_RUNTIME = 'runc'

const MAX_CONTAINER_STDERR = 2000

/**
 * 只读根文件系统下唯一可写的两个 tmpfs（规格「沙箱加固」：只有构建目录与临时目录可写且有配额）。
 *
 * `/work` 必须 `exec`：cargo 要在 `/work/crate/target` 里跑测试二进制；Docker 的 tmpfs 默认
 * 是 `noexec`，漏掉这一位第二个 `cargo` 调用就会以 `Permission denied (os error 13)` 失败。
 */
const WORK_TMPFS = '/work:rw,size=512m,mode=1777,exec'
const TMP_TMPFS = '/tmp:rw,size=64m,mode=1777'

/**
 * Docker 默认还会挂一块可写的 `/dev/shm`（64 MiB，在 `HostConfig.Tmpfs` 里看不到）。
 * 「只有构建目录与临时目录可写」这句话要对它成立，就显式把它设成只读。
 */
const SHM_TMPFS = '/dev/shm:ro,size=64m'

/** 规格「资源上限」表里容器级别的三条（编译 2 GiB、pids 512、OOM 偏向沙箱）。 */
const CONTAINER_PIDS_LIMIT = 512
const CONTAINER_MEMORY_BYTES = 2 * 1024 * 1024 * 1024
const CONTAINER_OOM_SCORE_ADJ = 500

/**
 * 容器启动后的 bootstrap（`node -e` 跑）：从 stdin 读**第一条** `worker` 消息，把文件解到
 * `/tmp/executor`（tmpfs 可写），再 `import('/tmp/executor/worker.js')`。
 *
 * 为什么走 stdin 而不是 `docker cp`：`--read-only` 之后 daemon 直接拒绝 cp
 * （`container rootfs is marked read-only`），而挂在 `/tmp` 上的 tmpfs 会把先拷进去的文件盖掉。
 *
 * 不用 `readline`：它会多读并吞掉排在后面的 `run` 行；这里手动读一行，把剩下的字节
 * `unshift` 回 stdin，再交给 worker 的行协议。
 */
const CONTAINER_BOOTSTRAP = String.raw`const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const stdin = process.stdin;
const dir = '/tmp/executor';
stdin.setEncoding('utf8');
let buffer = '';
const onData = (chunk) => {
  buffer += chunk;
  const end = buffer.indexOf('\n');
  if (end === -1) return;
  stdin.removeListener('data', onData);
  stdin.pause();
  const line = buffer.slice(0, end);
  const rest = buffer.slice(end + 1);
  if (rest !== '') stdin.unshift(rest);
  let message;
  try {
    message = JSON.parse(line);
  } catch (error) {
    process.stderr.write('[bootstrap] 第一条消息不是 JSON：' + String(error) + '\n');
    process.exit(1);
  }
  if (message === null || message.type !== 'worker' || !Array.isArray(message.files)) {
    process.stderr.write('[bootstrap] 第一条消息不是 worker 包\n');
    process.exit(1);
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const file of message.files) {
    const target = path.join(dir, file.name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, zlib.gunzipSync(Buffer.from(file.body, 'base64')));
  }
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  import(path.join(dir, 'worker.js')).catch((error) => {
    process.stderr.write('[bootstrap] worker 起不来：' + String(error) + '\n');
    process.exit(1);
  });
};
stdin.on('data', onData);
`

export interface DriverOptions {
  /** 镜像 tag。默认 {@link DEFAULT_IMAGE}。 */
  image?: string
  /** 容器 runtime。默认 {@link DEFAULT_RUNTIME}（`runc`）。 */
  runtime?: string
  /** `docker` 可执行文件，默认从 `PATH` 里取。 */
  docker?: string
  /** worker 的构建产物目录（含 `worker.js`）。默认自动找 `dist`。 */
  workerDir?: string
  /** 附加在容器上的 Docker label（`key=value`）；worker 池用它唯一标识自己的容器。 */
  label?: string
  /** 失败原因的落点，默认打到 stderr。 */
  log?: (line: string) => void
}

export interface SandboxRunRequest {
  /** **Learner** 的源码，原样写进容器里的 `src/main.rs`。 */
  source: string
  /**
   * 一组 **Hidden Test**。`null` 是合法输入（没有测试的 Run）：那时只编译，不进运行阶段，
   * `runMs` 是 null。非 null 时 worker 把 `code` 包进 `module` 模块、追加到源码末尾之后，
   * 编译成功才只跑那个模块（规格「注入与过滤」）。
   */
  tests?: HiddenTests | null
  /** 缺的字段按规格「资源上限」的 30 s / 5 s 补齐。 */
  limits?: Partial<Limits>
  /** 不给就由驱动层生成一个；响应按它配对。 */
  runId?: string
}

/** 一个起好的 worker 会话：`ready` 已经收到，可以按顺序问。 */
export interface WorkerSession {
  /** 容器名，用来 `docker inspect` / 清理。 */
  readonly container: string
  /** worker 报的工具链版本（`rustc --version` 的原文）。 */
  readonly toolchain: string
  run(request: SandboxRunRequest): Promise<Feedback>
  close(): Promise<void>
}

/**
 * 宿主侧的一次调用：源码进去，**Feedback** 出来。容器在调用前后各起停一次。
 *
 * 容器起不来也返回一份 `test_error` 的 **Feedback**（而不是抛异常）：调用方永远拿到一份
 * 可解析的答复，原因走 `log`。
 */
export async function runInSandbox(
  request: SandboxRunRequest,
  options: DriverOptions = {},
): Promise<Feedback> {
  const log = options.log ?? writeToStderr
  const runId = request.runId ?? randomUUID()

  let session: WorkerSession
  try {
    session = await openWorkerSession(options)
  } catch (error) {
    log(`Execution Sandbox 起不来：${messageOf(error)}`)
    return failureFeedback(runId, '')
  }

  try {
    return await session.run({ ...request, runId })
  } finally {
    await session.close()
  }
}

/** 起一个容器并把 worker 送进去，等它的 `ready`。 */
export async function openWorkerSession(options: DriverOptions = {}): Promise<WorkerSession> {
  const bin = options.docker ?? 'docker'
  const runtime = options.runtime ?? DEFAULT_RUNTIME
  const image = options.image ?? DEFAULT_IMAGE
  const workerDir = options.workerDir ?? defaultWorkerDir()
  const log = options.log ?? writeToStderr

  const container = `code-learn-executor-${randomUUID()}`
  const workerFiles = buildWorkerBundle(workerDir)

  // 规格「沙箱加固（不可协商）」的全部启动参数；每一条都在工单 02e 的验收清单里有对应验证。
  const created = await dockerRun(bin, [
    'create',
    ...(options.label === undefined ? [] : ['--label', options.label]),
    '--rm',
    '-i',
    '--network=none',
    '--cap-drop=ALL',
    '--runtime',
    runtime,
    '--init',
    '--read-only',
    '--tmpfs',
    WORK_TMPFS,
    '--tmpfs',
    TMP_TMPFS,
    '--tmpfs',
    SHM_TMPFS,
    '--pids-limit',
    String(CONTAINER_PIDS_LIMIT),
    '--memory',
    String(CONTAINER_MEMORY_BYTES),
    '--memory-swap',
    String(CONTAINER_MEMORY_BYTES),
    '--oom-score-adj',
    String(CONTAINER_OOM_SCORE_ADJ),
    '--user',
    '10001:10001',
    '--name',
    container,
    image,
    'node',
    '-e',
    CONTAINER_BOOTSTRAP,
  ])
  if (created.code !== 0) {
    throw new Error(`docker create 失败（镜像 ${image} 不在？）：${excerpt(created.stderr.trim(), 300)}`)
  }

  // `start -a -i` 把容器的 stdin/stdout 接到宿主：那两条流就是行协议。
  const child = spawn(bin, ['start', '-a', '-i', container], { stdio: 'pipe' })
  const session = new ContainerSession({ bin, container, child, log })
  try {
    // 第一条 stdin 消息是 worker 的构建产物：bootstrap 解到 /tmp/executor 后起 worker.js。
    await session.boot(workerFiles)
    await session.handshake()
  } catch (error) {
    await session.close()
    throw error
  }
  return session
}

class ContainerSession implements WorkerSession {
  readonly container: string
  private readonly bin: string
  private readonly child: ChildProcessWithoutNullStreams
  private readonly log: (line: string) => void
  private readonly splitter = new LineSplitter()
  private readonly lines: string[] = []
  private readonly exited: Promise<void>
  private stderrTail = ''
  private waiter: ((line: string | null) => void) | null = null
  private ended = false
  private toolchainValue = ''
  private tail: Promise<void> = Promise.resolve()
  private closing: Promise<void> | null = null

  constructor(input: {
    bin: string
    container: string
    child: ChildProcessWithoutNullStreams
    log: (line: string) => void
  }) {
    this.bin = input.bin
    this.container = input.container
    this.child = input.child
    this.log = input.log

    this.child.stdout.setEncoding('utf8')
    this.child.stdout.on('data', (chunk: string) => {
      for (const line of this.splitter.push(chunk)) this.deliver(line)
    })
    this.child.stderr.setEncoding('utf8')
    this.child.stderr.on('data', (chunk: string) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-MAX_CONTAINER_STDERR)
    })

    this.exited = new Promise<void>((resolve) => {
      this.child.on('close', () => {
        this.finish()
        resolve()
      })
      this.child.on('error', (error) => {
        this.stderrTail = `${this.stderrTail}\n${error.message}`.slice(-MAX_CONTAINER_STDERR)
        this.finish()
        resolve()
      })
    })
  }

  get toolchain(): string {
    return this.toolchainValue
  }

  /**
   * 会话最开始：把 worker 的构建产物作为第一条 stdin 消息送进去。
   *
   * bootstrap（容器命令 `node -e …`）读到它、解到 `/tmp/executor`、再起 `worker.js`。
   * 这条消息没有回执——worker 起来后的第一行仍然是 `ready`（`handshake` 的事）。
   */
  async boot(files: readonly WorkerFile[]): Promise<void> {
    const message: WorkerMessage = { type: 'worker', files: [...files] }
    await new Promise<void>((resolve, reject) => {
      this.child.stdin.write(encodeLine(message), (error) => {
        if (error !== null && error !== undefined) reject(error)
        else resolve()
      })
    })
  }

  /** worker 的第一行必须是 `ready`：没有它，容器里的工具链是什么就无从知道。 */
  async handshake(): Promise<void> {
    const line = await this.nextLine()
    if (line === null) throw new Error(`worker 没有发 ready 就退出了${this.exitSummary()}`)
    const ready = readReady(line)
    if (typeof ready === 'string') throw new Error(`第一行不是 ready：${ready}${this.exitSummary()}`)
    this.toolchainValue = ready.toolchain
  }

  /**
   * 问一次。**串行**：上一次的回答没回来，下一次就不发——行协议是一问一答，
   * 抢跑会让「哪条回答对应哪次请求」只能靠猜。
   */
  run(request: SandboxRunRequest): Promise<Feedback> {
    const result = this.tail.then(() => this.exchange(request))
    this.tail = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  close(): Promise<void> {
    this.closing ??= this.shutdown()
    return this.closing
  }

  private async exchange(request: SandboxRunRequest): Promise<Feedback> {
    const runId = request.runId ?? randomUUID()
    if (this.ended) return this.failure(runId, `会话已经结束${this.exitSummary()}`)

    const wire: RunRequest = {
      type: 'run',
      runId,
      source: request.source,
      tests: request.tests ?? null,
      limits: { ...DEFAULT_LIMITS, ...request.limits },
    }

    try {
      this.child.stdin.write(encodeLine(wire))
    } catch (error) {
      return this.failure(runId, `往 worker 写请求失败：${messageOf(error)}${this.exitSummary()}`)
    }

    const line = await this.nextLine()
    if (line === null) return this.failure(runId, `worker 在回 result 之前就退出了${this.exitSummary()}`)

    const feedback = readResult(line, runId)
    if (typeof feedback === 'string') return this.failure(runId, `响应行读不出来：${feedback}`)
    return feedback
  }

  private async shutdown(): Promise<void> {
    if (!this.ended) {
      // 先关 stdin 让 worker 收工；容器若还活着，`rm -f` 会把它连同附着的客户端一起收掉。
      try {
        this.child.stdin.end()
      } catch {
        // 管道已经断了，没什么可关的。
      }
      await dockerRun(this.bin, ['rm', '-f', this.container]).catch(() => undefined)
    }
    await this.exited
  }

  private failure(runId: string, reason: string): Feedback {
    // 原因只进日志：响应行按契约不许多带字段。容器 stderr 里是 worker 自己写的解释。
    const tail = this.stderrTail.trim()
    this.log(`${reason}${tail === '' ? '' : `（容器 stderr：\n${tail}）`}`)
    return failureFeedback(runId, this.toolchainValue)
  }

  private deliver(line: string): void {
    if (line.trim() === '') return
    const waiter = this.waiter
    if (waiter !== null) {
      this.waiter = null
      waiter(line)
      return
    }
    this.lines.push(line)
  }

  private nextLine(): Promise<string | null> {
    const buffered = this.lines.shift()
    if (buffered !== undefined) return Promise.resolve(buffered)
    if (this.ended) return Promise.resolve(null)
    return new Promise<string | null>((resolve) => {
      this.waiter = resolve
    })
  }

  private finish(): void {
    this.ended = true
    for (const line of this.splitter.flush()) this.deliver(line)
    const waiter = this.waiter
    if (waiter !== null) {
      this.waiter = null
      waiter(null)
    }
  }

  private exitSummary(): string {
    const code = this.child.exitCode
    const tail = this.stderrTail.trim()
    const codeText = code === null ? '仍在运行' : `退出码 ${code}`
    return `（容器${codeText}${tail === '' ? '' : `；容器 stderr：\n${tail}`}）`
  }
}

interface DockerResult {
  code: number
  stdout: string
  stderr: string
}

function dockerRun(bin: string, args: readonly string[]): Promise<DockerResult> {
  return new Promise((resolve, reject) => {
    execFile(bin, [...args], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error === null) {
        resolve({ code: 0, stdout, stderr })
        return
      }
      if (typeof error.code === 'number') {
        resolve({ code: error.code, stdout, stderr })
        return
      }
      // 起不来（docker 不在 PATH 上、daemon 没跑）是另一回事，往上抛。
      reject(new Error(`docker 无法执行：${error.message}`))
    })
  })
}

/**
 * 找 worker 的构建产物：从 `dist/worker.js` 跑时就是自己那一层，从 `src/` 跑时在 `../dist`。
 *
 * 容器里没有 `tsc`，worker 必须是**已经编好的 JS**，所以驱动层对着构建产物跑，不对着源码跑。
 */
function defaultWorkerDir(): string {
  const here = dirname(fileURLToPath(import.meta.url))
  for (const candidate of [here, join(here, '..', 'dist')]) {
    if (existsSync(join(candidate, 'worker.js'))) return candidate
  }
  throw new Error(
    `找不到 worker.js：先在 packages/executor 里跑 pnpm build（查过 ${[
      join(here, 'worker.js'),
      join(here, '..', 'dist', 'worker.js'),
    ].join('、')}）`,
  )
}

function writeToStderr(line: string): void {
  process.stderr.write(`[executor] ${line}\n`)
}
