import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { App } from '../App'
import { firstExercise } from '../exercise/firstExercise'

afterEach(() => {
  cleanup()
})

describe('三栏骨架', () => {
  it('三栏各自存在，且是三个独立的可命名区域', () => {
    render(<App />)

    expect(screen.getByRole('region', { name: 'Goal' })).toBeTruthy()
    expect(screen.getByRole('region', { name: '代码编辑器' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Feedback' })).toBeTruthy()
    expect(screen.getAllByRole('region')).toHaveLength(3)
  })

  it('左栏显示标题与 Goal，中栏载入 Starting Code', () => {
    const { container } = render(<App />)

    expect(screen.getByRole('heading', { name: firstExercise.title })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Goal' }).textContent).toContain(
      firstExercise.goal,
    )

    expect(container.querySelector('.cm-content')?.textContent).toContain('fn main()')
  })

  it('编辑器把 Rust 源码渲染成多种高亮 token，而不是一整块纯文本', () => {
    const { container } = render(<App />)

    const tokens = [...container.querySelectorAll<HTMLElement>('.cm-line span')]
    const tokenClasses = new Set(tokens.map((token) => token.className))

    // 有 token，说明渲染出了高亮结构。
    expect(tokens.length).toBeGreaterThan(0)
    // 且 token 不止一种类别——否则等于没有区分，纯文本也能满足第一条。
    expect(tokenClasses.size).toBeGreaterThan(1)
  })

  it('右栏给出 Feedback 的占位说明', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: 'Feedback' })).toBeTruthy()
    expect(
      screen.getByRole('region', { name: 'Feedback' }).textContent,
    ).toContain('编译器的 Diagnostic')
  })
})
