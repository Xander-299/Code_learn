import { rust } from '@codemirror/lang-rust'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { useEffect, useRef } from 'react'

type CodeEditorProps = {
  value: string
  onChange: (value: string) => void
}

/**
 * 中栏：单文件编辑器，Rust 语法高亮。
 * 不接语言服务，也不支持多文件——草稿持久化属于工单 08。
 */
export function CodeEditor({ value, onChange }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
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

  return (
    <section
      className="panel code-editor"
      role="region"
      aria-label="代码编辑器"
      ref={hostRef}
    />
  )
}
