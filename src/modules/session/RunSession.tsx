import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatTime } from '../../core/library/media'
import { isQuiz, moduleTitle } from '../../core/session/activities'
import { fitSteps, type Step } from '../../core/session/plan'
import { totalSeconds, type StepRecord } from '../../core/session/record'
import { useBack } from '../../ui/back'
import { useKeepAwake } from '../../ui/device'
import { errorText, repository } from '../../ui/services'
import type { SessionControl } from '../practice/session'
import { ActivityView } from './ActivityView'

interface Props {
  profileId: string
  name: string
  steps: Step[]
  /** Receives the saved session's id, or undefined if nothing was done */
  onEnd: (sessionId?: string) => void
}

/** Time to rate what was just played */
const BREAK_SECONDS = 8
/** A backing track may be very long, so it is stopped this long after time is up */
const IMPROV_GRACE = 60
const MORE = 120
/** A longer gap in the clock means that the computer was asleep */
const ASLEEP = 60
const clock = (seconds: number) => formatTime(Math.max(0, Math.ceil(seconds)), 0)

export function RunSession({ profileId, name, steps: planned, onEnd }: Props) {
  const [steps, setSteps] = useState(planned)
  const [index, setIndex] = useState(0)
  /** Seconds spent on this activity, leaving out pauses */
  const [elapsed, setElapsed] = useState(0)
  const [paused, setPaused] = useState(false)
  useKeepAwake(!paused)
  // Leaving is a choice of its own, so Back only pauses.
  useBack(() => setPaused(true))
  /** After the last repeat, there is a moment to rate it */
  const [resting, setResting] = useState(false)
  /** Seconds until moving on; null while waiting for the user */
  const [left, setLeft] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [start] = useState(() => ({ id: crypto.randomUUID(), at: Date.now() }))
  const [stepStart, setStepStart] = useState(start.at)
  const [done, setDone] = useState<StepRecord[]>([])
  const [budget, setBudget] = useState(() => totalSeconds(planned))

  const step = steps[index]!
  const { module } = step.activity
  const isLast = index === steps.length - 1
  const due = step.plays === null && elapsed >= step.seconds
  const cut = module === 'improv' && elapsed >= step.seconds + IMPROV_GRACE

  useEffect(() => {
    if (paused) return
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      const passed = (now - last) / 1000
      last = now
      if (passed < ASLEEP) setElapsed((e) => e + passed)
    }, 500)
    return () => clearInterval(timer)
  }, [paused])

  /** Notes what was done so far, then carries on with `then`. */
  const finishStep = (then: (records: StepRecord[]) => void) => {
    const at = Date.now()
    const record: StepRecord = {
      module, itemId: step.activity.itemId, title: step.activity.title, startedAt: stepStart, endedAt: at, seconds: Math.round(elapsed),
    }
    // Skipped at once: nothing worth noting.
    const records = elapsed < 5 ? done : [...done, record]
    setDone(records)
    if (records.length === 0) {
      then(records)
      return
    }
    repository.saveSession({ id: start.id, profileId, name, startedAt: start.at, endedAt: at, steps: records })
      .then(() => then(records), (e: unknown) => setError(`This session was not saved: ${errorText(e)}`))
  }
  const ending = useRef(false)
  const end = () => {
    if (ending.current) return
    ending.current = true
    finishStep((records) => onEnd(records.length ? start.id : undefined))
  }
  const advance = () => {
    if (isLast) {
      end()
      return
    }
    finishStep(() => {})
    const spent = totalSeconds(done) + elapsed
    setSteps([...steps.slice(0, index + 1), ...fitSteps(steps.slice(index + 1), budget - spent)])
    setIndex(index + 1)
    setStepStart(Date.now())
    setElapsed(0)
    setPaused(false)
    setResting(false)
    setLeft(null)
  }

  /** For timers and the activity, which should not start over whenever the clock ticks. */
  const latest = useRef({ advance, resting })
  useEffect(() => { latest.current = { advance, resting } })

  useEffect(() => {
    if (left === null || paused) return
    const timer = setTimeout(() => {
      if (left > 1) setLeft(left - 1)
      else latest.current.advance()
    }, 1000)
    return () => clearTimeout(timer)
  }, [left, paused])

  const quiz = isQuiz(module)
  const onDone = useCallback(() => {
    if (latest.current.resting) return
    latest.current.resting = true
    if (quiz) latest.current.advance()
    else {
      setResting(true)
      setLeft(BREAK_SECONDS)
    }
  }, [quiz])
  const onPlay = useCallback(() => {
    setPaused(false)
    setResting(false)
    setLeft(null)
  }, [])
  const control = useMemo((): SessionControl =>
    ({ paused, due, cut, plays: step.plays, onPlay, onDone }), [paused, due, cut, step.plays, onPlay, onDone])

  const more = () => {
    if (step.plays === null) {
      // Counted from now if the time was already up.
      const seconds = Math.max(step.seconds, elapsed) + MORE
      setBudget(budget + seconds - step.seconds)
      setSteps(steps.with(index, { ...step, seconds }))
    } else {
      setBudget(budget + step.activity.playSeconds)
      setSteps(steps.with(index, { ...step, plays: step.plays + 1, seconds: step.seconds + step.activity.playSeconds }))
    }
    setResting(false)
    setLeft(null)
  }

  const next = steps[index + 1]
  const status = resting ? (left === null ? 'Waiting. Press Next when you are ready.' : `Rate that one if you like. ${isLast ? 'Finishing' : 'Moving on'} in ${left} s.`)
    : due ? (quiz ? 'Time’s up. Moving on after this question.' : module === 'improv'
      ? 'Time’s up. Moving on when the track ends, or within a minute.' : 'Time’s up. Moving on after this repeat.')
      : ''
  return (
    <>
      <section className="session-bar" aria-label="Practice session">
        <div className="row spread">
          <span><strong>{name}</strong> · {index + 1} of {steps.length} · {moduleTitle(module)}</span>
          <span data-testid="clock">{step.plays === null ? `${clock(step.seconds - elapsed)} left`
            : `${step.plays === 1 ? '1 play' : `${step.plays} plays`} · ${clock(elapsed)} so far`}</span>
        </div>
        <div className="row">
          <button aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? 'Resume session' : 'Pause session'}</button>
          <button onClick={more}>{step.plays === null ? '+2 min' : '+1 play'}</button>
          {left !== null && <button onClick={() => setLeft(null)}>Wait</button>}
          <button className={resting ? 'primary' : ''} onClick={advance}>{isLast ? 'Finish' : 'Next'}</button>
          {!isLast && <button onClick={end}>End session</button>}
          <span role="status">{paused ? 'Paused' : status}</span>
        </div>
        {next && <div className="hint">Up next: {next.activity.title} ({moduleTitle(next.activity.module)})</div>}
        {error && <p role="alert" className="error">{error} <button onClick={() => onEnd()}>Leave anyway</button></p>}
      </section>
      <ActivityView key={index} profileId={profileId} activity={step.activity} session={control} />
    </>
  )
}
