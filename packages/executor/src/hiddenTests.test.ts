import { describe, expect, it } from 'vitest'

import type { TestResult } from './feedback.js'
import { injectHiddenTests, readHiddenTestResults } from './hiddenTests.js'
import type { RunOutcome } from './parseLibtest.js'

/**
 * 注入与收回的纯函数测试。它们不需要容器与编译器，所以在 CI 里跑；**注入方式成立的理由**
 * （学员行号不变）在协议缝里由真编译器再证一次（`driver.test.ts`）。
 */

const MODULE = '__hidden_tests'

const SOURCE = 'fn main() {\n    println!("hi");\n}\n'

const outcomeOf = (
  tests: TestResult[],
  status: RunOutcome['status'] = 'passed',
): RunOutcome => ({ status, tests, errorReason: null, capturedOutput: '' })

describe('注入：包进独立模块、追加到源码末尾之后', () => {
  it('测试模块追加在末尾，学员的每一行原位不动', () => {
    const injected = injectHiddenTests(SOURCE, { module: MODULE, code: '#[test] fn a() { }' })
    if (typeof injected === 'string') throw new Error(`注入失败：${injected}`)

    const sourceLines = SOURCE.split('\n')
    // 前 sourceLines.length 行逐行相同：行号不变不是靠约定，是因为注入只往后写。
    expect(injected.mainRs.split('\n').slice(0, sourceLines.length)).toEqual(sourceLines)
    expect(injected.mainRs.startsWith(SOURCE)).toBe(true)
  })

  it('模块与 `use super::*;` 都在，测试代码原样进去（够得到学员的私有函数）', () => {
    const injected = injectHiddenTests(SOURCE, {
      module: MODULE,
      code: '#[test] fn a() { assert_eq!(double(2), 4); }',
    })
    if (typeof injected === 'string') throw new Error(`注入失败：${injected}`)

    expect(injected.mainRs).toContain(`mod ${MODULE} {`)
    expect(injected.mainRs).toContain('    use super::*;')
    expect(injected.mainRs).toContain('#[test] fn a() { assert_eq!(double(2), 4); }')
  })

  it('学员最后一行没有换行时，模块从新的一行开始（不粘在他那行后面）', () => {
    const injected = injectHiddenTests('fn main() {}', { module: MODULE, code: '#[test] fn a() { }' })
    if (typeof injected === 'string') throw new Error(`注入失败：${injected}`)

    expect(injected.mainRs).toContain(`}\n\nmod ${MODULE} {`)
  })

  it('模块名不是可用的 Rust 标识符 → 人读的原因，不拼一段编不过的源码出来', () => {
    for (const module of ['__hidden-tests', '1abc', '', '有中文']) {
      expect(injectHiddenTests(SOURCE, { module, code: '#[test] fn a() { }' })).toContain(
        '不是可用的 Rust 标识符',
      )
    }
  })
})

describe('收回：libtest 的名字 → 测试函数名', () => {
  it('去掉模块前缀，名字按测试函数名报出；通过/失败与 panic 都留着', () => {
    const tests = readHiddenTestResults(
      outcomeOf([
        { name: '__hidden_tests::doubles_two', status: 'passed' },
        { name: '__hidden_tests::doubles_negative', status: 'failed', panic: 'assertion failed' },
      ], 'test_failed'),
      MODULE,
    )

    expect(tests).toEqual([
      { name: 'doubles_two', status: 'passed' },
      { name: 'doubles_negative', status: 'failed', panic: 'assertion failed' },
    ])
  })

  it('一条都没跑 → 原因，不是「全绿」（没有判定就不能说通过）', () => {
    expect(readHiddenTestResults(outcomeOf([]), MODULE)).toContain('注入的测试一条都没跑')
  })

  it('过滤器是子串匹配：混进来一条不属于模块的测试 → 原因，不替学员判它', () => {
    const tests = readHiddenTestResults(
      outcomeOf([
        { name: '__hidden_tests::doubles_two', status: 'passed' },
        { name: 'my___hidden_tests_helper', status: 'failed' },
      ], 'test_failed'),
      MODULE,
    )

    expect(tests).toContain('不属于注入模块')
  })

  it('名字只剩模块前缀（`__hidden_tests::`）→ 原因', () => {
    expect(readHiddenTestResults(outcomeOf([{ name: `${MODULE}::`, status: 'passed' }]), MODULE)).toContain(
      '只有模块前缀',
    )
  })
})
