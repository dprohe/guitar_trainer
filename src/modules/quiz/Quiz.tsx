import { useCallback, useEffect, useRef, useState } from 'react'
import { useKeyDown } from '../../ui/useKeyDown'
import { TONES, type Tone } from '../../audio/tones'
import type { Focus } from '../../core/quiz/focus'
import { judge } from '../../core/quiz/common'
import { parsePosition } from '../../core/theory/fretboard'
import type { ExerciseDefinition, QuizSettings } from '../../core/quiz/types'
import { useBack } from '../../ui/back'
import { useKeyboard, useNarrow } from '../../ui/device'
import { Panel } from '../../ui/Panel'
import { audio, errorText, repository, stopAudio } from '../../ui/services'
import { Shortcut } from '../../ui/Shortcut'
import { HelpButton, helpIsOpen } from '../help/Help'
import type { SessionControl } from '../practice/session'
import { Rhythm } from '../technique/DrumStaff'
import { Sheet } from '../technique/GrandStaff'
import { MoveAnswer } from '../voice/MoveAnswer'
import { PartAnswer } from '../voice/PartAnswer'
import { SingAnswer } from '../voice/SingAnswer'
import { QuestionKeys } from './QuestionKeys'
import { QuestionBoard } from './QuestionBoard'

interface Props {
  profileId: string
  exercise: ExerciseDefinition
  settings: QuizSettings
  custom: string[]
  tone: Tone
  onToneChange: (tone: Tone) => void
  focus: { focus: Focus; on: boolean }
  onFocusChange: (on: boolean) => void
  /** Missing in a practice session */
  onExit?: () => void
  session?: SessionControl
}

const HOTKEYS = '1234567890qwertyuiopasdfghjklzxcvbnm'
/** Shortest time to show that an answer was right */
const ADVANCE_MS = 1300
/** Breathing space between the end of the sound and the next question */
const PAUSE_MS = 250
/** The app's own note takes this long to die away in the room, for exercises that listen. */
const ECHO_MS = 350

export function Quiz({ profileId, exercise, settings, custom, tone, onToneChange, focus: { focus, on: focusOn }, onFocusChange, onExit, session }: Props) {
  const newQuestion = useCallback(
    () => {
      const make = () => exercise.generate(settings, Math.random, custom)
      return focusOn ? focus.choose(make, Math.random) : make()
    }, [exercise, settings, custom, focus, focusOn])
  const [question, setQuestion] = useState(newQuestion)
  const [picked, setPicked] = useState<string[]>([])
  const [response, setResponse] = useState<string[]>()
  const [score, setScore] = useState({ right: 0, total: 0 })
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [volume, setVolume] = useState(0.8)
  const [error, setError] = useState('')
  /** When the question had been fully heard or shown; answers are timed from here */
  const readyAt = useRef<number | null>(null)
  const replays = useRef(0)
  /** When the current sound finishes */
  const soundEnd = useRef(0)

  const keyboard = useKeyboard()
  const narrow = useNarrow()
  useBack(onExit)

  const answered = response !== undefined
  const correct = answered && judge(question, response)
  /** Several things are picked before the answer is checked */
  const builds = question.response === 'notes' || question.response === 'shape' || question.response === 'keys'
  const canPlay = question.listen || answered

  useEffect(() => {
    readyAt.current = question.listen ? null : performance.now()
    replays.current = 0
    soundEnd.current = 0
    return stopAudio
  }, [question])

  // The right answer, to compare with what was sung
  const wrongAfter = answered && !correct ? question.after : undefined
  useEffect(() => {
    if (!wrongAfter) return
    soundEnd.current = Infinity
    audio().play(wrongAfter, question.tempo).then(
      (playback) => { if (playback) soundEnd.current = playback.end },
      (e: unknown) => { soundEnd.current = 0; setError(errorText(e)) },
    )
  }, [wrongAfter, question])

  // Plays a listening question when it appears, and again when the sound changes so
  // it can be compared. Other questions are played once answered, to tie them to the ear.
  const playNow = question.listen || answered
  useEffect(() => {
    audio().setTone(exercise.neck ? 'bass' : tone)
    if (!playNow) return
    audio().play(question.sounds ?? question.events, question.tempo).then(
      (playback) => {
        if (!playback) return
        readyAt.current ??= playback.lastOnset
        soundEnd.current = playback.end
      },
      (e: unknown) => setError(errorText(e)),
    )
  }, [question, tone, playNow, exercise])

  useEffect(() => audio().setVolume(volume), [volume])

  const due = session?.due ?? false
  const onDone = session?.onDone
  const next = useCallback(() => {
    if (due) {
      onDone?.()
      return
    }
    setResponse(undefined)
    setPicked([])
    setQuestion(newQuestion())
  }, [newQuestion, due, onDone])

  const replay = useCallback(() => {
    if (!canPlay || readyAt.current === null) return
    if (!answered) replays.current++
    // Nothing is listened to from now on, not only from when it is heard.
    if (question.response === 'sing') soundEnd.current = Infinity
    audio().play((answered ? question.after : undefined) ?? question.sounds ?? question.events, question.tempo).then(
      (playback) => { if (playback) soundEnd.current = playback.end },
      (e: unknown) => { soundEnd.current = 0; setError(errorText(e)) },
    )
  }, [question, answered, canPlay])

  const submit = useCallback((ids: string[]) => {
    // Ignore clicks that arrive before the question has been heard.
    if (answered || ids.length === 0 || readyAt.current === null) return
    const isRight = judge(question, ids)
    setResponse(ids)
    setScore((s) => ({ right: s.right + (isRight ? 1 : 0), total: s.total + 1 }))
    const result = {
      itemId: question.itemId, correct: isRight, dimensions: question.dimensions,
      responseMs: Math.max(0, Math.round(performance.now() - readyAt.current)),
    }
    focus.add(result)
    repository.addAttempt({
      ...result, profileId, module: exercise.module, exercise: exercise.id,
      answerId: question.recordAs?.(ids) ?? ids.join(' '), replays: replays.current,
    }).catch((e: unknown) => setError(`This answer was not saved: ${errorText(e)}`))
  }, [answered, question, profileId, exercise, focus])

  const isQuiet = useCallback(() => readyAt.current !== null && performance.now() > soundEnd.current + ECHO_MS, [])

  const choose = useCallback((id: string) => {
    if (answered) return
    if (question.response === 'notes' || question.response === 'keys') {
      setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
    } else if (question.response === 'shape') {
      // A string can only sound one note, so a new one replaces the old.
      const { string } = parsePosition(id)
      setPicked((p) => [...p.filter((x) => parsePosition(x).string !== string), ...(p.includes(id) ? [] : [id])])
    } else submit([id])
  }, [answered, question, submit])

  useEffect(() => {
    if (!correct || !autoAdvance) return
    // Checked again after each wait, because a replay may have started meanwhile.
    let timer = setTimeout(function advance() {
      const left = helpIsOpen() ? PAUSE_MS : soundEnd.current + PAUSE_MS - performance.now()
      if (left > 0) timer = setTimeout(advance, left)
      else next()
    }, ADVANCE_MS)
    return () => clearTimeout(timer)
  }, [correct, autoAdvance, next])

  useKeyDown((e) => {
    if (e.target instanceof HTMLSelectElement || helpIsOpen()) return
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
    const isPress = e.key === ' ' || e.key === 'Enter'
    // Lets the fretboard be used with Tab and Enter. While drawing, Space marks and Enter checks.
    const presses = question.response === 'shape' ? e.key === ' ' : isPress
    if (presses && !answered && e.target instanceof HTMLElement && e.target.classList.contains('spot')) return
    if (e.key === ' ') replay()
    else if (e.key === 'Enter') {
      if (answered) next()
      else if (builds) submit(picked)
      else return
    } else if (e.key === 'Escape') onExit?.()
    else {
      const index = HOTKEYS.indexOf(e.key.toLowerCase())
      const option = e.key.length === 1 && index >= 0 ? question.options[index] : undefined
      if (!option) return
      choose(option.id)
    }
    // Otherwise Space and Enter would also press the focused button.
    e.preventDefault()
  })

  const mark = (id: string) =>
    !answered ? '' : question.answers.includes(id) ? 'right' : response.includes(id) ? 'wrong' : ''
  const single = question.response === 'choice' && question.options.find((o) => o.id === question.answers[0])

  // Only offered after answering, because the notes would give the answer away.
  const wrongId = answered && !correct && exercise.showConfusions ? question.recordAs?.(response) ?? response[0] : undefined
  const explained = answered ? [...new Set([question.itemId, ...(wrongId ? [wrongId] : [])])] : []

  const actions = (
    <div className="row">
      {builds && !answered && (
        <button className="primary" disabled={picked.length === 0} onClick={() => submit(picked)}>Check<Shortcut k="Enter" /></button>
      )}
      <button className={question.listen && !question.part ? 'primary' : ''} disabled={!canPlay} onClick={replay}>Play again<Shortcut k="Space" /></button>
      <button disabled={!answered} onClick={next}>Next<Shortcut k="Enter" /></button>
    </div>
  )
  const feedback = (
    <div role="status" className="feedback">
      {answered && (
        <>
          <strong>{correct ? '✓ Correct' : single ? `✗ That was ${single.label}` : '✗ Not quite'}</strong>
          <div>{question.reveal}</div>
          {exercise.itemHelp && (
            <div className="row">{explained.map((id) => <HelpButton key={id} kind={exercise.itemHelp!} id={id} named />)}</div>
          )}
        </>
      )}
    </div>
  )

  const Singing = question.sing?.move === undefined ? SingAnswer : MoveAnswer

  return (
    <section>
      <div className="row spread">
        {onExit ? <button onClick={onExit}>End<Shortcut k="Esc" /></button> : <strong>{exercise.title}</strong>}
        <span data-testid="score">{score.right} of {score.total} correct</span>
      </div>
      <h2>{question.ask}</h2>
      {question.hint && <p className="hint">{question.hint}</p>}
      {question.notes && (
        <p className="notes" data-testid="notes">{question.notes.map((n, i) => <span key={i}>{n}</span>)}</p>
      )}
      {question.board && <QuestionBoard neck={exercise.neck} question={question} response={response} picked={picked} onChoose={choose} />}
      {question.sheet && <Sheet sheet={question.sheet} />}
      {question.sing && <Singing question={question} sing={question.sing} answered={answered} isQuiet={isQuiet} onSung={submit} onError={setError} />}
      {question.part && <PartAnswer question={question} part={question.part} answered={answered} isQuiet={isQuiet} onSung={submit} onError={setError} />}
      {question.keys && <QuestionKeys question={question} response={response} picked={picked} onChoose={choose} onPlayed={submit} onNext={next} />}
      {question.rhythm && <div className="scroll" data-testid="rhythm"><Rhythm part={question.rhythm} /></div>}
      <div className={question.options.some((o) => o.rhythm) ? 'answers rhythms' : 'answers'}>
        {question.options.map((o, i) => (
          <button key={o.id} className={mark(o.id)} disabled={answered} onClick={() => choose(o.id)}
            aria-pressed={question.response === 'notes' ? (response ?? picked).includes(o.id) : undefined}>
            {keyboard && <kbd>{HOTKEYS[i]?.toUpperCase()}</kbd>} {o.rhythm ? <span role="img" aria-label={o.label}><Rhythm part={o.rhythm} /></span> : o.label}
          </button>
        ))}
      </div>
      {narrow ? <div className="dock">{feedback}{actions}</div> : <>{actions}{feedback}</>}
      <Panel id="quiz" title="Options"><div className="row">
        <label><input type="checkbox" checked={autoAdvance}
          onChange={(e) => setAutoAdvance(e.target.checked)} /> Continue when correct</label>
        <label><input type="checkbox" checked={focusOn}
          onChange={(e) => onFocusChange(e.target.checked)} /> Ask more about weak spots</label>
        <label>Volume{' '}<input type="range" min={0} max={1} step={0.05} value={volume}
          onChange={(e) => setVolume(Number(e.target.value))} /></label>
        {!exercise.neck && !question.sounds && <label>Sound{' '}
          <select value={tone} onChange={(e) => {
            onToneChange(e.target.value as Tone)
            e.target.blur() // gives the answer keys back to the quiz
          }}>
            {TONES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>}
      </div></Panel>
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  )
}
