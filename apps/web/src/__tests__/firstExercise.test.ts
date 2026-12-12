import { describe, expect, it } from 'vitest'

import { firstExercise } from '../exercise/firstExercise'

describe('firstExercise', () => {
  it('id 是 kebab-case ASCII', () => {
    expect(firstExercise.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it('title 非空', () => {
    expect(firstExercise.title.trim().length).toBeGreaterThan(0)
  })

  it('Goal 非空且不超过 200 字', () => {
    expect(firstExercise.goal.trim().length).toBeGreaterThan(0)
    expect([...firstExercise.goal].length).toBeLessThanOrEqual(200)
  })

  it('Starting Code 是含 fn main() 的单个 Rust 文件，并标出待改处', () => {
    expect(firstExercise.startingCode).toContain('fn main()')
    expect(firstExercise.startingCode).toContain('// TODO')
  })

  it('记录 language 与 judge——工单 05、06 要靠它们分流', () => {
    expect(firstExercise.language).toBe('rust')
    expect(firstExercise.judge).toBe('tests')
  })
})
