import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

import type { WorkerFile } from './protocol.js'

/**
 * 把 worker 的构建产物（`dist/`）打成一条 `worker` 消息里的文件表。
 *
 * 只读根文件系统之后，02c 的 `docker cp` 被 daemon 拒绝（容器根只读），而 `/tmp` 上的 tmpfs
 * 会把先拷进去的文件盖掉；所以 worker 改由驱动层在**容器启动后的第一条 stdin 消息**里送进去，
 * bootstrap 把它解到 `/tmp/executor` 再起 `worker.js`。`gzip` 后 `base64`，`dist/` 实测约
 * 50 KB 一条消息。
 */
export function buildWorkerBundle(dir: string): WorkerFile[] {
  const names = walk(dir)
  if (!names.includes('worker.js')) {
    throw new Error(`worker 构建产物里没有 worker.js：${dir}（先跑 pnpm build）`)
  }
  return names.map((name) => ({
    name,
    body: gzipSync(readFileSync(join(dir, name))).toString('base64'),
  }))
}

/** 相对路径、排好序，免得同一份产物两次打出的消息顺序不同。 */
function walk(dir: string, prefix = ''): string[] {
  const names: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) {
      names.push(...walk(join(dir, entry.name), relative))
    } else if (entry.isFile()) {
      names.push(relative)
    }
  }
  return names.sort()
}
