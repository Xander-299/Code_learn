import { useEffect, useRef, useState } from 'react'

import { fetchCurriculum, fetchExercise } from './api/curriculum'
import { runExercise } from './api/run'
import { ChapterNav } from './components/ChapterNav'
import { CodeEditor } from './components/CodeEditor'
import { FeedbackPanel } from './components/FeedbackPanel'
import { GoalPanel } from './components/GoalPanel'
import type { Curriculum } from './curriculum/types'
import type { Exercise } from './exercise/types'
import type { DiagnosticLocation, Feedback } from './feedback/types'
import './app.css'

export function App() {
  const [curriculum, setCurriculum] = useState<Curriculum | null>(null)
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null)
  const [exercise, setExercise] = useState<Exercise | null>(null)
  // 编辑中的代码只存在组件本地；草稿持久化属于工单 08。
  const [code, setCode] = useState('')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [diagnosticTarget, setDiagnosticTarget] = useState<DiagnosticLocation | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  // 每次切换 Exercise 都加一；在途 Run 的结果回来时用它判断是否已经过期。
  const selectionTokenRef = useRef(0)

  useEffect(() => {
    let cancelled = false
    fetchCurriculum()
      .then((next) => {
        if (cancelled) return
        setCurriculum(next)
        const firstExerciseId =
          next.chapters.flatMap((chapter) => chapter.exercises)[0]?.id ?? null
        selectionTokenRef.current += 1
        setSelectedExerciseId(firstExerciseId)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setLoadError(cause instanceof Error ? cause.message : '题库加载失败')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (selectedExerciseId === null) return
    let cancelled = false
    fetchExercise(selectedExerciseId)
      .then((next) => {
        if (cancelled) return
        setExercise(next)
        setCode(next.startingCode)
        setFeedback(null)
        setDiagnosticTarget(null)
        setError(null)
        setLoadError(null)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setExercise(null)
        setLoadError(cause instanceof Error ? cause.message : 'Exercise 加载失败')
      })
    return () => {
      cancelled = true
    }
  }, [selectedExerciseId])

  function selectExercise(exerciseId: string) {
    selectionTokenRef.current += 1
    setRunning(false)
    setDiagnosticTarget(null)
    setSelectedExerciseId(exerciseId)
  }

  async function handleRun() {
    if (exercise === null || exercise.id !== selectedExerciseId) return
    const exerciseId = exercise.id
    const selectionToken = selectionTokenRef.current
    setRunning(true)
    setDiagnosticTarget(null)
    setError(null)
    try {
      const next = await runExercise(exerciseId, code)
      if (selectionTokenRef.current !== selectionToken) return
      setFeedback(next)
    } catch (cause) {
      if (selectionTokenRef.current !== selectionToken) return
      setFeedback(null)
      setError(cause instanceof Error ? cause.message : '运行请求失败')
    } finally {
      if (selectionTokenRef.current === selectionToken) {
        setRunning(false)
      }
    }
  }

  return (
    <div className="app-shell">
      <header className="run-bar">
        <button
          type="button"
          className="run-bar__run"
          onClick={handleRun}
          disabled={running || exercise === null || exercise.id !== selectedExerciseId}
        >
          运行
        </button>
      </header>
      <main className="workspace">
        <div className="panel left-column">
          {curriculum !== null ? (
            <ChapterNav
              curriculum={curriculum}
              selectedExerciseId={selectedExerciseId}
              onSelect={selectExercise}
            />
          ) : null}
          {loadError !== null ? (
            <p className="left-column__error" role="alert">
              {loadError}
            </p>
          ) : null}
          <GoalPanel exercise={exercise} />
        </div>
        <CodeEditor value={code} onChange={setCode} diagnosticTarget={diagnosticTarget} />
        <FeedbackPanel
          feedback={feedback}
          error={error}
          onDiagnosticLocation={setDiagnosticTarget}
        />
      </main>
    </div>
  )
}
