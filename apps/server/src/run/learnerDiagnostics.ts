import type { Diagnostic } from './contract.js'

const LEARNER_LOCATION = /src\/main\.rs:(\d+)(?::(\d+))?/g
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')

/**
 * 学员源码占用的最大行号。
 *
 * `injectHiddenTests` 把注入模块接在源码之后（必要时补一个或两个换行），所以大于这个
 * 行号的位置都属于注入的 **Hidden Test**，不能进入学员可见的 Diagnostic。
 */
function learnerLineCount(source: string): number {
  return source.split('\n').length - (source.endsWith('\n') ? 1 : 0)
}

/**
 * `judge: tests` 的诊断过滤：只留下不会带出注入模块源码或行号的条目。
 *
 * 一条 Diagnostic 保留，当且仅当：
 * - 它自己的每个 span 都完全落在学员源码行数之内；
 * - 它的 `message` 与 `rendered` 中出现的每个 `src/main.rs:<line>` 位置都在范围内。
 *
 * 第二个条件不能省：rustc 的 `rendered` 会印出子诊断，子诊断的 span 不一定在顶层
 * `message.spans` 里；即使顶层 span 落在学员代码上，原文也可能带出隐藏模块的代码片段。
 * 没有 span、也没有源码位置引用的诊断（例如链接器错误）说的是这次构建本身，可以保留。
 */
export function learnerDiagnostics(
  diagnostics: readonly Diagnostic[],
  source: string,
): Diagnostic[] {
  const maxLine = learnerLineCount(source)
  return diagnostics.filter((diagnostic) => {
    for (const span of diagnostic.spans) {
      if (
        !Number.isInteger(span.lineStart) ||
        !Number.isInteger(span.lineEnd) ||
        span.lineStart < 1 ||
        span.lineEnd < span.lineStart ||
        span.lineEnd > maxLine
      ) {
        return false
      }
    }

    const visibleText = `${diagnostic.message}\n${diagnostic.rendered}`.replace(
      ANSI_ESCAPE,
      '',
    )
    for (const match of visibleText.matchAll(LEARNER_LOCATION)) {
      const line = Number(match[1])
      if (!Number.isInteger(line) || line < 1 || line > maxLine) return false
    }

    return true
  })
}
