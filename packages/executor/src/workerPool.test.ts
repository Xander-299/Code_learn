import { describe, expect, it } from 'vitest'

import { DEFAULT_IDLE_RECYCLE_MS, learnerKeyOf, WorkerPool } from './workerPool.js'

describe('worker 复用：学员标识与空闲回收', () => {
  it('默认空闲回收是规格的 60 秒', () => {
    expect(DEFAULT_IDLE_RECYCLE_MS).toBe(60_000)
  })

  it('学员标识取 runId 第一个冒号之前的前缀；缺少正长度前缀就报错', () => {
    expect(learnerKeyOf('learner-a:run-1')).toBe('learner-a')
    expect(learnerKeyOf('learner-a:run-2')).toBe('learner-a')
    expect(learnerKeyOf('learner-b:run-1')).toBe('learner-b')
    expect(() => learnerKeyOf('no-delimiter')).toThrow('runId 缺少学员标识前缀')
    expect(() => learnerKeyOf(':leading-colon')).toThrow('runId 缺少学员标识前缀')
  })

  it('WorkerPool.run 要求带学员标识前缀的 runId', async () => {
    const pool = new WorkerPool()
    try {
      await expect(pool.run({ source: 'fn main() {}\n' })).rejects.toThrow(
        'WorkerPool.run 需要带学员标识前缀的 runId',
      )
      await expect(pool.run({ runId: 'no-delimiter', source: 'fn main() {}\n' })).rejects.toThrow(
        'runId 缺少学员标识前缀',
      )
    } finally {
      await pool.close()
    }
  })

  it('每个 WorkerPool 都带一个唯一的容器 label，供外部筛选本池容器', () => {
    const first = new WorkerPool()
    const second = new WorkerPool()
    expect(first.containerLabel).toMatch(/^code-learn\.executor-pool=/)
    expect(first.containerLabel).not.toBe(second.containerLabel)
  })
})
