import { useEffect, useState } from 'react'
import type { Tone } from '../../audio/tones'
import { Focus } from '../../core/quiz/focus'
import type { ExerciseDefinition, QuizSettings } from '../../core/quiz/types'
import { errorText, repository, stopAudio } from '../../ui/services'
import type { SessionControl } from '../practice/session'
import { USUAL_RANGE, type VoiceRange } from '../../core/voice/voice'
import { RangeScreen } from '../voice/RangeScreen'
import { Progress } from './Progress'
import { Quiz } from './Quiz'
import { Setup } from './Setup'

interface Props {
  profileId: string
  exercise: ExerciseDefinition
  /** Set when opened by a practice session: goes straight to the questions */
  session?: SessionControl
}

/** The settings can be left without anything to ask, which a session has to get around. */
function usable(exercise: ExerciseDefinition, settings: QuizSettings, custom: string[]): QuizSettings {
  try {
    exercise.generate(settings, Math.random, custom)
    return settings
  } catch {
    return exercise.defaults
  }
}

export function ExerciseScreen({ profileId, exercise, session }: Props) {
  const inSession = session !== undefined
  const sings = exercise.module === 'singing'
  const [view, setView] = useState<'setup' | 'quiz' | 'progress' | 'range'>('setup')
  const [settings, setSettings] = useState<QuizSettings>()
  const [custom, setCustom] = useState<string[]>([])
  const [tone, setTone] = useState<Tone>('pluck')
  /** What the quiz learns from, so that it can ask more about weak spots */
  const [focus, setFocus] = useState<{ focus: Focus; on: boolean }>()
  /** Changes when answers were deleted, so that the quiz forgets them too */
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    Promise.all([repository.settings(profileId, exercise.id), repository.customProgressions(), repository.tone(),
      repository.attempts(profileId, exercise.module, exercise.id), repository.preference(profileId, 'quizFocus', true),
      sings ? repository.preference<VoiceRange>(profileId, 'voiceRange', USUAL_RANGE) : undefined]).then(
      ([saved, progressions, savedTone, attempts, focusOn, range]) => {
        if (!current) return
        const merged = { ...exercise.defaults, ...saved, ...(range && { range }) }
        setSettings(inSession ? usable(exercise, merged, progressions) : merged)
        setCustom(progressions)
        setTone(savedTone)
        setFocus({ focus: new Focus(attempts.sort((a, b) => a.at - b.at)), on: focusOn })
      },
      (e: unknown) => setError(errorText(e)),
    )
    return () => {
      current = false
      stopAudio()
    }
  }, [profileId, exercise, inSession, version, sings])

  const change = (next: QuizSettings) => {
    setSettings(next)
    repository.saveSettings(profileId, exercise.id, next).catch((e: unknown) => setError(errorText(e)))
  }
  const changeRange = (range: VoiceRange) => {
    setSettings({ ...settings!, range })
    repository.savePreference(profileId, 'voiceRange', range).catch((e: unknown) => setError(errorText(e)))
  }
  const changeTone = (next: Tone) => {
    setTone(next)
    repository.saveTone(next).catch((e: unknown) => setError(errorText(e)))
  }
  const changeFocus = (on: boolean) => {
    if (focus) setFocus({ ...focus, on })
    repository.savePreference(profileId, 'quizFocus', on).catch((e: unknown) => setError(errorText(e)))
  }
  const show = (next: typeof view) => {
    stopAudio()
    setView(next)
  }

  if (error) return <p role="alert" className="error">{error}</p>
  if (!settings || !focus) return <p>Loading…</p>
  if (session) {
    // Closed while paused, so that the pause does not count as thinking time.
    if (session.paused) return <section><h2>Paused</h2><p>A new question will be ready when you resume.</p></section>
    return <Quiz profileId={profileId} exercise={exercise} settings={settings} custom={custom}
      tone={tone} onToneChange={changeTone} focus={focus} onFocusChange={changeFocus} session={session} />
  }
  if (view === 'quiz') {
    return <Quiz profileId={profileId} exercise={exercise} settings={settings} custom={custom}
      tone={tone} onToneChange={changeTone} focus={focus} onFocusChange={changeFocus} onExit={() => show('setup')} />
  }
  return (
    <>
      <div className="row tabs">
        <button aria-pressed={view === 'setup'} onClick={() => show('setup')}>Practice</button>
        <button aria-pressed={view === 'progress'} onClick={() => show('progress')}>Progress</button>
        {sings && <button aria-pressed={view === 'range'} onClick={() => show('range')}>Your range</button>}
      </div>
      {view === 'range' ? <RangeScreen range={settings.range!} onChange={changeRange} /> : view === 'setup'
        ? <Setup exercise={exercise} settings={settings} custom={custom} onChange={change}
            onCustomAdded={(text) => setCustom([...custom, text])} onCustomDeleted={(text) => setCustom(custom.filter((c) => c !== text))} onStart={() => show('quiz')} />
        : <Progress profileId={profileId} exercise={exercise} custom={custom} onDeleted={() => setVersion((v) => v + 1)} />}
    </>
  )
}
