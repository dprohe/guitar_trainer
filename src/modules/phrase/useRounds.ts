import { useEffect, useRef, useState } from 'react'
import type { Tone } from '../../audio/tones'
import { phraseSounds } from '../../core/quiz/phrases'
import type { Question } from '../../core/quiz/types'
import { countInBars } from '../../ui/countIn'
import { audio, errorText } from '../../ui/services'

/** What came back: which notes were right, and the response to save */
export interface Outcome { response: string[]; marks: boolean[]; extra: number }

export interface Listener {
  /** False while the input is being opened */
  ready: boolean
  /** Milliseconds after the turn until everything has arrived */
  wait: number
  /** Called before each time through */
  begin: () => void
  /** Null if nothing was heard */
  result: () => Outcome | null
}

export type Stage = 'ready' | 'call' | 'turn' | 'waiting' | 'right' | 'stopped'

/** Between a wrong answer and the next time through */
const PAUSE_MS = 900
/** After this many times without an answer, it stops. */
const PATIENCE = 4

/**
 * Plays the phrase, leaves time for the answer, and goes on until it is right. `turn` holds the performance.now() at which the
 * answer begins, and is null while nothing is judged. `again` starts from the beginning whenever it changes.
 */
export function useRounds(question: Question, tone: Tone, again: number, turn: { current: number | null }, listener: Listener,
  events: { onTurn: (at: number) => void; onAnswer: (outcome: Outcome) => boolean; onError: (text: string) => void }) {
  const [stage, setStage] = useState<Stage>('ready')
  const latest = useRef({ listener, events })
  useEffect(() => { latest.current = { listener, events } })
  const { ready } = listener
  /** The value of `again` at the last long count-in. When one question follows another, the hands are already on the instrument. */
  const begun = useRef<number>(undefined)
  useEffect(() => {
    if (!ready) return
    let current = true
    let timers: ReturnType<typeof setTimeout>[] = []
    let silent = 0
    const phrase = question.phrase!
    const msPerBeat = 60_000 / question.tempo
    const later = (ms: number, then: () => void) => { timers.push(setTimeout(then, ms)) }
    const round = (bars: number) => {
      timers = []
      turn.current = null
      setStage(bars > 0 ? 'ready' : 'call')
      latest.current.listener.begin()
      const { events: sounds, turn: turnBeat } = phraseSounds(phrase, question.tempo, bars)
      audio().setTone(tone)
      audio().play(sounds, question.tempo).then((playback) => {
        if (!playback || !current) return
        const at = playback.lastOnset - (Math.max(...sounds.map((s) => s.beat)) - turnBeat) * msPerBeat
        turn.current = at
        begun.current = again
        if (bars > 0) later(at - phrase.length * msPerBeat - performance.now(), () => setStage('call'))
        later(at - performance.now(), () => { setStage('turn'); latest.current.events.onTurn(at) })
        later(at + phrase.length * msPerBeat + latest.current.listener.wait - performance.now(), finish)
      }, (e: unknown) => { if (current) latest.current.events.onError(errorText(e)) })
    }
    const finish = () => {
      turn.current = null
      const outcome = latest.current.listener.result()
      if (outcome) {
        silent = 0
        if (latest.current.events.onAnswer(outcome)) { setStage('right'); return }
      } else if (++silent >= PATIENCE) { setStage('stopped'); return }
      setStage('waiting')
      later(outcome ? PAUSE_MS : 0, () => round(0))
    }
    round(begun.current === again ? 1 : countInBars())
    return () => {
      current = false
      turn.current = null
      for (const t of timers) clearTimeout(t)
      audio().stop()
    }
  }, [question, tone, again, ready, turn])
  return stage
}
