import { useEffect, useRef, useState } from 'react'

import { fetchCurriculum, fetchExercise } from './api/curriculum'
import { getLearnerId, runExercise } from './api/run'
import { ChapterNav } from './components/ChapterNav'
import { CodeEditor } from './components/CodeEditor'
import { FeedbackPanel } from './components/FeedbackPanel'
import { GoalPanel } from './components/GoalPanel'
import type { Curriculum } from './curriculum/types'
import { loadDraft, saveDraft } from './drafts'
import type { Exercise } from './exercise/types'
import type { DiagnosticLocation, Feedback } from './feedback/types'
import { loadProgress, recordRunProgress, type Progress } from './progress'
import './app.css'

export function App() {
  const [curriculum, setCurriculum] = useState<Curriculum | null>(null)
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null)
  const [exercise, setExercise] = useState<Exercise | null>(null)
  const [code, setCode] = useState('')
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [diagnosticTarget, setDiagnosticTarget] = useState<DiagnosticLocation | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [queuedWaitSeconds, setQueuedWaitSeconds] = useState<number | null>(null)
  const [learnerId] = useState(() => getLearnerId())
  const [progress, setProgress] = useState<Progress>(() => loadProgress(learnerId))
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
        const savedDraft = loadDraft(next.id)
        if (savedDraft === null) saveDraft(next.id, next.startingCode)
        setCode(savedDraft ?? next.startingCode)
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
    setQueuedWaitSeconds(null)
    setDiagnosticTarget(null)
    setSelectedExerciseId(exerciseId)
  }

  function handleCodeChange(nextCode: string) {
    setCode(nextCode)
    // 切题后的加载窗口里 exercise 还是旧题，不能把新编辑写进旧题的草稿。
    if (exercise !== null && exercise.id === selectedExerciseId) {
      saveDraft(exercise.id, nextCode)
    }
  }

  /** 一键恢复 **Starting Code**；只重置编辑器与草稿，不改已完成进度和上次 Feedback。 */
  function restoreStartingCode() {
    if (exercise === null || exercise.id !== selectedExerciseId) return
    saveDraft(exercise.id, exercise.startingCode)
    setCode(exercise.startingCode)
    setDiagnosticTarget(null)
  }

  async function handleRun() {
    if (exercise === null || exercise.id !== selectedExerciseId) return
    const exerciseId = exercise.id
    const selectionToken = selectionTokenRef.current
    setRunning(true)
    setQueuedWaitSeconds(null)
    setDiagnosticTarget(null)
    setError(null)
    try {
      const next = await runExercise(exerciseId, code, {
        onQueued: (retryAfterMs) => {
          if (selectionTokenRef.current !== selectionToken) return false
          setQueuedWaitSeconds(Math.max(1, Math.ceil(retryAfterMs / 1000)))
          return true
        },
        shouldContinue: () => selectionTokenRef.current === selectionToken,
      })
      // 进度属于那次 Run 对应的 Exercise；即使已经切题也如实记下，旧的 Feedback 则不落到新题。
      setProgress(recordRunProgress(learnerId, exerciseId, next.status))
      if (selectionTokenRef.current !== selectionToken) return
      setFeedback(next)
    } catch (cause) {
      if (selectionTokenRef.current !== selectionToken) return
      setFeedback(null)
      setError(cause instanceof Error ? cause.message : '运行请求失败')
    } finally {
      if (selectionTokenRef.current === selectionToken) {
        setRunning(false)
        setQueuedWaitSeconds(null)
      }
    }
  }

  return (
    <div className="app-shell">
      <header className="run-bar">
        <button
          type="button"
          className="run-bar__restore"
          onClick={restoreStartingCode}
          disabled={running || exercise === null || exercise.id !== selectedExerciseId}
        >
          恢复 Starting Code
        </button>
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
              progress={progress}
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
        <CodeEditor
          value={code}
          onChange={handleCodeChange}
          diagnosticTarget={diagnosticTarget}
        />
        <FeedbackPanel
          feedback={feedback}
          error={error}
          queuedWaitSeconds={queuedWaitSeconds}
          onDiagnosticLocation={setDiagnosticTarget}
        />
      </main>
    </div>
  )
}
