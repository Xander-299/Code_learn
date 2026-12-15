import type { TestResult } from './feedback.js'
import type { RunOutcome } from './parseLibtest.js'
import type { HiddenTests } from './protocol.js'
import { excerpt } from './text.js'

/**
 * 一组 **Hidden Test** 的两个方向：怎么进到学员的源码里，以及 libtest 回来的名字怎么收回成
 * 测试函数名。
 *
 * 两件事都只跟模块名有关，所以 `parseLibtest` 仍然只认 libtest 的原文——把「哪条属于我们」
 * 的判断留给注入方，解析器就不必知道模块名是从哪来的。
 */

/** 模块名要拼进 `mod <名字> { … }`；拼不进去是平台自己的错，不是学员的。 */
const RUST_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/

/** 注入后的整段 `src/main.rs`：学员源码在前，测试模块在其末尾之后。 */
export interface InjectedSource {
  mainRs: string
}

/**
 * 把一组 **Hidden Test** 包进独立模块，**追加到学员源码末尾之后**（ADR 0006）。
 *
 * 只往后加，学员的那些行一个字节都不动，所以**行号完全不变**——这是注入方式成立的全部理由。
 * `use super::*;` 让测试够得到学员没有 `pub` 的函数（ADR 0006 的第二条）。
 *
 * 模块名不是可用的 Rust 标识符时返回人读的原因：那时编译会失败，而失败的错会指到学员代码
 * 之外的行上，看起来像学员写错了。这种错是平台自己造成的，不该进 `compile_error`。
 */
export function injectHiddenTests(source: string, tests: HiddenTests): InjectedSource | string {
  if (!RUST_IDENTIFIER.test(tests.module)) {
    return `请求里的模块名不是可用的 Rust 标识符：${excerpt(tests.module, 60)}`
  }

  // 学员最后一行没有换行时也要让模块从新的一行开始，否则会粘在他写的那行后面。
  const separator = source.endsWith('\n') ? '\n' : '\n\n'
  // 测试代码**原样**进去，不重新缩进、也不裁掉尾部空白：多行字符串里的缩进是内容的一部分，动它会改语义。
  const body = tests.code
  const block =
    body === ''
      ? `mod ${tests.module} {\n    use super::*;\n}`
      : `mod ${tests.module} {\n    use super::*;\n\n${body}\n}`

  return { mainRs: `${source}${separator}${block}\n` }
}

/**
 * 把 libtest 回来的全名收回成**测试函数名**，并核对「跑的全是我们注入的那些」。
 *
 * 过滤器是**子串匹配**，不是精确匹配：学员自己写一条名字里含模块名的 `#[test]`，它也会被
 * 跑进来，于是判定里混进一条不是我们写的测试。那时宁可落 `test_error`，也不替学员判一条
 * 别人的测试——`test_error` 与 `test_failed` 混用是最伤信任的失败模式（规格「协议」）。
 *
 * 一条都没跑成（模块里根本没有 `#[test]`）同样不是「通过」：没有判定，就不能说全绿。
 */
export function readHiddenTestResults(
  outcome: RunOutcome,
  module: string,
): TestResult[] | string {
  if (outcome.tests.length === 0) {
    return `注入的测试一条都没跑：模块 ${module} 里没有任何 #[test]`
  }

  const prefix = `${module}::`
  const results: TestResult[] = []
  for (const test of outcome.tests) {
    if (!test.name.startsWith(prefix)) {
      return `跑进来一条不属于注入模块的测试：${test.name}`
    }
    const name = test.name.slice(prefix.length)
    if (name === '') return `libtest 全名里只有模块前缀：${test.name}`
    results.push({ ...test, name })
  }
  return results
}
