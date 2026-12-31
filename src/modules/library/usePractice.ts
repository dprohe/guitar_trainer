import { useCallback, useEffect, useRef, useState } from 'react'
import { useKeyDown } from '../../ui/useKeyDown'
import { resultId } from '../../core/instrument'
import type { MediaItem } from '../../core/library/media'
import { clampTempo, PERCENT, TempoCoach, type AutoTempo, type Settled } from '../../core/technique/coach'
import { rate as rate10, type Timing } from '../../core/technique/timingJudge'
import { useInstrument } from '../../ui/instrument'
import { errorText, repository } from '../../ui/services'
import { isTyping, type KeyBindings } from '../practice/keys'

export interface PlayerStart {
  speed: number
  auto: AutoTempo
  scores: number[]
  keys: KeyBindings
}

/** Shorter listens do not count as having played something */
export const MIN_PLAY_SECONDS = 20

/** Speed, ratings and automatic speed changes, which work the same for every kind of recording. */
export function usePractice(profileId: string, item: MediaItem, start: PlayerStart, onStarted?: () => void) {
  /** What everything about this song is filed under */
  const itemId = resultId(useInstrument(), item.id)
  const [coach] = useState(() => new TempoCoach(start.speed, start.auto, start.scores, PERCENT))
  const [speed, setSpeed] = useState(start.speed)
  const [auto, setAuto] = useState(start.auto)
  const [keys, setKeys] = useState(start.keys)
  const [pending, setPending] = useState<number | null>(null)
  const [recent, setRecent] = useState<{ score: number; tempo: number }[]>([])
  const [hasPlayed, setHasPlayed] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const seconds = useRef(0)
  /** The time through that has just ended has a score from the user, which counts instead of the automatic one. */
  const byHand = useRef(false)

  const report = useCallback((e: unknown) => setError(`Not saved: ${errorText(e)}`), [])
  useEffect(() => { if (hasPlayed) onStarted?.() }, [hasPlayed, onStarted])

  const saveSpeed = useCallback((value: number) => {
    repository.savePreference(profileId, `speed/${itemId}`, value).catch(report)
  }, [profileId, itemId, report])

  const record = useCallback(({ rating, change }: Settled) => {
    if (rating) {
      repository.addRating({ profileId, module: item.kind, itemId, ...rating }).catch(report)
      setRecent((r) => [...r.slice(-9), rating])
      setPending(null)
    }
    if (change) {
      setSpeed(coach.tempo)
      saveSpeed(coach.tempo)
      setMessage(`${change === 'up' ? 'Speeding up' : 'Slowing down'} to ${coach.tempo}%`)
    }
    return change !== undefined
  }, [coach, profileId, itemId, item.kind, report, saveSpeed])

  /** Call when a time through has ended. Returns whether the speed has changed. */
  const settle = useCallback(() => {
    byHand.current = coach.pending !== null
    return record(coach.settle())
  }, [coach, record])

  const settleRef = useRef(settle)
  useEffect(() => { settleRef.current = settle }, [settle])
  useEffect(() => () => {
    settleRef.current()
    if (seconds.current >= MIN_PLAY_SECONDS) {
      repository.addPlay({ profileId, module: item.kind, itemId, seconds: Math.round(seconds.current) }).catch(console.error)
    }
    seconds.current = 0
  }, [profileId, itemId, item.kind])

  /** Scores the time through that has just ended, from what was heard. Returns whether the speed has changed. */
  const scoreWith = useCallback((timing: Timing, playedAt: number) => {
    if (byHand.current || coach.pending !== null || playedAt !== coach.tempo) return false
    setMessage('')
    coach.rate(rate10(timing))
    return record(coach.settle())
  }, [coach, record])

  const changeSpeed = (value: number) => {
    const next = clampTempo(value, PERCENT)
    if (next === coach.tempo) return
    record(coach.setTempo(next))
    setPending(null)
    setSpeed(next)
    saveSpeed(next)
    setMessage('')
  }

  const rate = useCallback((score: number, playing: boolean) => {
    if (!hasPlayed) return
    setMessage('')
    coach.rate(score)
    if (playing) setPending(score)
    else settle()
  }, [coach, hasPlayed, settle])

  return {
    itemId, coach, speed, auto, keys, pending, recent, hasPlayed, message, error,
    setHasPlayed, setMessage, setError, report, settle, scoreWith, changeSpeed, rate,
    addSeconds: useCallback((value: number) => { seconds.current += value }, []),
    changeAuto: (next: AutoTempo) => {
      coach.auto = next
      setAuto(next)
      repository.savePreference(profileId, 'autoSpeed', next).catch(report)
    },
    changeKeys: (next: KeyBindings) => {
      setKeys(next)
      repository.saveLocalSetting('scoreKeys', next).catch(report)
    },
  }
}

export type Practice = ReturnType<typeof usePractice>

/** What the score buttons need */
export const ratingOf = ({ keys, hasPlayed, pending, coach, rate }: Practice, playing: boolean) =>
  ({ keys, disabled: !hasPlayed, pending, coach, onRate: (score: number) => rate(score, playing) })

/** Space plays and pauses; the rating keys rate. */
export function usePracticeKeys({ keys, rate }: Practice, playing: boolean, toggle: () => void, first?: (e: KeyboardEvent) => boolean) {
  useKeyDown((e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || isTyping(e.target)) return
    if (first?.(e)) {
      e.preventDefault()
      return
    }
    const score = keys[e.code]
    if (e.code === 'Space') toggle()
    else if (score !== undefined) rate(score, playing)
    else return
    e.preventDefault()
  })
}
