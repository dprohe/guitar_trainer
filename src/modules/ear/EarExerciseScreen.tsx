import { useEffect, useState } from 'react'
import { EAR_EXERCISES } from '../../core/quiz/ear'
import type { EarExercise, QuizSettings } from '../../core/quiz/types'
import { errorText, repository, stopAudio } from '../../ui/services'
import { Progress } from './Progress'
import { Quiz } from './Quiz'
import { Setup } from './Setup'

interface Props {
  profileId: string
  exercise: EarExercise
}

export function EarExerciseScreen({ profileId, exercise }: Props) {
  const [view, setView] = useState<'setup' | 'quiz' | 'progress'>('setup')
  const [settings, setSettings] = useState<QuizSettings>()
  const [custom, setCustom] = useState<string[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    Promise.all([repository.settings(profileId, exercise), repository.customProgressions()]).then(
      ([saved, progressions]) => {
        if (!current) return
        setSettings(saved ?? EAR_EXERCISES[exercise].defaults)
        setCustom(progressions)
      },
      (e: unknown) => setError(errorText(e)),
    )
    return () => {
      current = false
      stopAudio()
    }
  }, [profileId, exercise])

  const change = (next: QuizSettings) => {
    setSettings(next)
    repository.saveSettings(profileId, exercise, next).catch((e: unknown) => setError(errorText(e)))
  }
  const show = (next: typeof view) => {
    stopAudio()
    setView(next)
  }

  if (error) return <p role="alert" className="error">{error}</p>
  if (!settings) return <p>Loading…</p>
  if (view === 'quiz') {
    return <Quiz profileId={profileId} exercise={exercise} settings={settings} custom={custom}
      onExit={() => show('setup')} />
  }
  return (
    <>
      <div className="row tabs">
        <button aria-pressed={view === 'setup'} onClick={() => show('setup')}>Practice</button>
        <button aria-pressed={view === 'progress'} onClick={() => show('progress')}>Progress</button>
      </div>
      {view === 'setup'
        ? <Setup exercise={exercise} settings={settings} custom={custom} onChange={change}
            onCustomAdded={(text) => setCustom([...custom, text])} onStart={() => show('quiz')} />
        : <Progress profileId={profileId} exercise={exercise} custom={custom} />}
    </>
  )
}
