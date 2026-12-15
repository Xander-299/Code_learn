import { rust } from '@codemirror/lang-rust'
import { EditorSelection, EditorState, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { useEffect, useRef } from 'react'

import type { DiagnosticLocation } from '../feedback/types'

type CodeEditorProps = {
  value: string
  onChange: (value: string) => void
  /** 诊断跳转目标；每次传入新对象都重新定位，即使行号相同。 */
  diagnosticTarget?: DiagnosticLocation | null
}

const setDiagnosticTarget = StateEffect.define<number | null>()

/** 当前诊断命中的行；用独立的行装饰，保证反馈面板拿走焦点后高亮仍留在编辑器里。 */
const diagnosticTargetField = StateField.define({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let next = decorations.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (!effect.is(setDiagnosticTarget)) continue
      const lineNumber = effect.value
      if (lineNumber === null || lineNumber < 1 || lineNumber > transaction.state.doc.lines) {
        next = Decoration.none
        continue
      }
      const line = transaction.state.doc.line(lineNumber)
      next = Decoration.set([
        Decoration.line({ class: 'cm-diagnostic-target' }).range(line.from),
      ])
    }
    return next
  },
  provide: (field) => EditorView.decorations.from(field),
})

/**
 * 中栏：单文件编辑器，Rust 语法高亮。
 * 不接语言服务，也不支持多文件——草稿持久化属于工单 08。
 */
export function CodeEditor({ value, onChange, diagnosticTarget = null }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  const hasDiagnosticTargetRef = useRef(false)
  // 编辑器只创建一次；初始内容随挂载固定下来。
  const initialDocRef = useRef(value)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const view = new EditorView({
      state: EditorState.create({
        doc: initialDocRef.current,
        extensions: [
          basicSetup,
          rust(),
          diagnosticTargetField,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString())
            }
          }),
        ],
      }),
      parent: host,
    })

    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [])

  // value 是受控入口：外部换了一整份代码（换题、恢复 Starting Code）时同步进编辑器。
  useEffect(() => {
    const view = viewRef.current
    if (!view) return

    const current = view.state.doc.toString()
    if (current === value) return

    view.dispatch({ changes: { from: 0, to: current.length, insert: value } })
  }, [value])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    if (diagnosticTarget === null) {
      if (hasDiagnosticTargetRef.current) {
        hasDiagnosticTargetRef.current = false
        view.dispatch({ effects: setDiagnosticTarget.of(null) })
      }
      return
    }

    hasDiagnosticTargetRef.current = true
    const lineNumber = Math.min(Math.max(diagnosticTarget.line, 1), view.state.doc.lines)
    const line = view.state.doc.line(lineNumber)
    const column = Math.min(Math.max(diagnosticTarget.column ?? 1, 1), line.length + 1)
    const position = line.from + column - 1
    view.dispatch({
      selection: EditorSelection.cursor(position),
      effects: [
        setDiagnosticTarget.of(lineNumber),
        EditorView.scrollIntoView(position, { y: 'center' }),
      ],
    })
    view.focus()
  }, [diagnosticTarget])

  return (
    <section
      className="panel code-editor"
      role="region"
      aria-label="代码编辑器"
      data-diagnostic-line={diagnosticTarget?.line}
      ref={hostRef}
    />
  )
}
