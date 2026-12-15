import { describe, expect, it } from 'vitest'

import {
  COMPILE_CPU_MS,
  OUTPUT_LIMIT_BYTES,
  RUN_CPU_MS,
  RUN_MEMORY_LIMIT_KIB,
  TERM_GRACE_MS,
} from './budgets.js'

describe('规格「资源上限」的固定值', () => {
  it('CPU / 运行内存 / 单流输出 / 宽限期与规格表一致', () => {
    expect(COMPILE_CPU_MS).toBe(20_000)
    expect(RUN_CPU_MS).toBe(2_000)
    expect(RUN_MEMORY_LIMIT_KIB).toBe(512 * 1024)
    expect(OUTPUT_LIMIT_BYTES).toBe(256 * 1024)
    expect(TERM_GRACE_MS).toBe(2_000)
  })
})
