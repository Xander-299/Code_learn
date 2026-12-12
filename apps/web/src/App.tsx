import { useState } from 'react'

import { CodeEditor } from './components/CodeEditor'
import { FeedbackPanel } from './components/FeedbackPanel'
import { GoalPanel } from './components/GoalPanel'
import { firstExercise } from './exercise/firstExercise'
import './app.css'

export function App() {
  // 编辑中的代码只存在组件本地；草稿持久化属于工单 08。
  const [code, setCode] = useState(firstExercise.startingCode)

  return (
    <main className="workspace">
      <GoalPanel exercise={firstExercise} />
      <CodeEditor value={code} onChange={setCode} />
      <FeedbackPanel />
    </main>
  )
}
