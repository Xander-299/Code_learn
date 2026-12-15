import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

import { describe, expect, it } from 'vitest'

import { buildWorkerBundle } from './workerBundle.js'

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'executor-bundle-'))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('worker 包（第一条 stdin 消息）', () => {
  it('把目录里的文件按相对路径排好序，gzip 后 base64', () => {
    withTempDir((dir) => {
      mkdirSync(join(dir, 'nested'))
      writeFileSync(join(dir, 'worker.js'), 'export const x = 1\n')
      writeFileSync(join(dir, 'nested', 'helper.js'), 'export const y = 2\n')

      const files = buildWorkerBundle(dir)
      expect(files.map((file) => file.name)).toEqual(['nested/helper.js', 'worker.js'])

      const worker = files.find((file) => file.name === 'worker.js')
      if (worker === undefined) throw new Error('包里没有 worker.js')
      expect(gunzipSync(Buffer.from(worker.body, 'base64')).toString('utf8')).toBe(
        'export const x = 1\n',
      )
    })
  })

  it('没有 worker.js 时直接失败，交出人读的原因', () => {
    withTempDir((dir) => {
      writeFileSync(join(dir, 'other.js'), 'export {}\n')
      expect(() => buildWorkerBundle(dir)).toThrow(/worker\.js/)
    })
  })
})
