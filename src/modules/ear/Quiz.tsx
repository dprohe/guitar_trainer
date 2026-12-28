import { useCallback, useEffect, useRef, useState } from 'react'
import { TONES, type Tone } from '../../audio/tones'
import { EAR_EXERCISES, generateQuestion } from '../../core/quiz/ear'
import type { EarExercise, QuizSettings } from '../../core/quiz/types'
import { audio, errorText, repository, stopAudio } from '../../ui/services'

interface Props {
  profileId: string
  exercise: EarExercise
  settings: QuizSettings
  custom: string[]
  tone: Tone
  onToneChange: (tone: Tone) => void
  onExit: () => void
}

const HOTKEYS = '1234567890qwertyuiopasdfghjklzxcvbnm'
const ADVANCE_MS = 1300

export function Quiz({ profileId, exercise, settings, custom, tone, onToneChange, onExit }: Props) {
  const definition = EAR_EXERCISES[exercise]
  const newQuestion = useCallback(
    () => generateQuestion(exercise, settings, Math.random, custom), [exercise, settings, custom])
  const [question, setQuestion] = useState(newQuestion)
  const [answer, setAnswer] = useState<string>()
  const [score, setScore] = useState({ right: 0, total: 0 })
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [volume, setVolume] = useState(0.8)
  const [error, setError] = useState('')
  /** When the first playback of this question finished; answers are timed from here */
  const heardAt = useRef<number | null>(null)
  const replays = useRef(0)

  useEffect(() => {
    heardAt.current = null
    replays.current = 0
    return stopAudio
  }, [question])

  // Runs for each new question, and again when the sound changes so it can be compared.
  useEffect(() => {
    audio().setTone(tone)
    audio().play(question.events, question.tempo).then(
      (playback) => { if (playback) heardAt.current ??= playback.lastOnset },
      (e: unknown) => setError(errorText(e)),
    )
  }, [question, tone])

  useEffect(() => audio().setVolume(volume), [volume])

  const next = useCallback(() => {
    setAnswer(undefined)
    setQuestion(newQuestion())
  }, [newQuestion])

  const replay = useCallback(() => {
    if (heardAt.current === null) return
    if (answer === undefined) replays.current++
    audio().play(question.events, question.tempo).catch((e: unknown) => setError(errorText(e)))
  }, [question, answer])

  const choose = useCallback((id: string) => {
    // Ignore clicks that arrive before the question has been heard.
    if (answer !== undefined || heardAt.current === null) return
    const correct = id === question.answerId
    setAnswer(id)
    setScore((s) => ({ right: s.right + (correct ? 1 : 0), total: s.total + 1 }))
    repository.addAttempt({
      profileId, module: definition.module, exercise,
      itemId: question.answerId, answerId: id, correct,
      responseMs: Math.max(0, Math.round(performance.now() - heardAt.current)),
      replays: replays.current, dimensions: question.dimensions,
    }).catch((e: unknown) => setError(`This answer was not saved: ${errorText(e)}`))
  }, [answer, question, profileId, exercise, definition.module])

  const correct = answer === question.answerId
  useEffect(() => {
    if (!correct || !autoAdvance) return
    const timer = setTimeout(next, ADVANCE_MS)
    return () => clearTimeout(timer)
  }, [correct, autoAdvance, next])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement) return
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
      if (e.key === ' ') replay()
      else if (e.key === 'Enter') { if (answer === undefined) return; next() }
      else if (e.key === 'Escape') onExit()
      else {
        const index = HOTKEYS.indexOf(e.key.toLowerCase())
        const option = e.key.length === 1 && index >= 0 ? question.options[index] : undefined
        if (!option) return
        choose(option.id)
      }
      // Otherwise Space and Enter would also press the focused button.
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [replay, next, choose, onExit, answer, question])

  const label = (id: string) => question.options.find((o) => o.id === id)?.label ?? id
  const mark = (id: string) =>
    answer === undefined ? '' : id === question.answerId ? 'right' : id === answer ? 'wrong' : ''

  return (
    <section>
      <div className="row spread">
        <button onClick={onExit}>End (Esc)</button>
        <span data-testid="score">{score.right} of {score.total} correct</span>
      </div>
      <h2>{definition.prompt}</h2>
      <div className="row">
        <button className="primary" onClick={replay}>Play again (Space)</button>
        <button disabled={answer === undefined} onClick={next}>Next (Enter)</button>
        <label><input type="checkbox" checked={autoAdvance}
          onChange={(e) => setAutoAdvance(e.target.checked)} /> Continue when correct</label>
        <label>Volume{' '}<input type="range" min={0} max={1} step={0.05} value={volume}
          onChange={(e) => setVolume(Number(e.target.value))} /></label>
        <label>Sound{' '}
          <select value={tone} onChange={(e) => {
            onToneChange(e.target.value as Tone)
            e.target.blur() // gives the answer keys back to the quiz
          }}>
            {TONES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      <div className="answers">
        {question.options.map((o, i) => (
          <button key={o.id} className={mark(o.id)} disabled={answer !== undefined} onClick={() => choose(o.id)}>
            <kbd>{HOTKEYS[i]?.toUpperCase()}</kbd> {o.label}
          </button>
        ))}
      </div>
      <div role="status" className="feedback">
        {answer !== undefined && (
          <>
            <strong>{correct ? '✓ Correct' : `✗ That was ${label(question.answerId)}`}</strong>
            <div>{question.reveal}</div>
          </>
        )}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  )
}
