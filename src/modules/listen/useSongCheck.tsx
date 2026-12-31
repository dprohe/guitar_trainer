import type { AlphaTabApi, model } from '@coderline/alphatab'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { hasStrings, type InstrumentId } from '../../core/instrument'
import type { BarRange } from '../../core/library/media'
import { SongClock } from '../../core/listen/songClock'
import { StringJudge } from '../../core/listen/stringJudge'
import type { Timing } from '../../core/technique/timingJudge'
import { keyName } from '../../ui/Keyboard'
import { loadAlphaTab, songPart, type SongPart } from '../library/tabFile'
import { inWords, LATEST } from '../technique/useDrumPads'
import { StringPanel, useStringScoring } from './StringPanel'
import { useListening, useStrings } from './useStrings'
import { THINKING } from './useStringInput'

/** Milliseconds that the last note may come late before a time through is judged */
const PATIENCE = 150
/** Bars that are named as the hardest */
const NAMED = 3

interface Options {
  api: AlphaTabApi | undefined
  score: model.Score | undefined
  track: number | undefined
  bars: BarRange | null
  instrument: InstrumentId
  playing: boolean
  /** In percent */
  speed: number
  /** Not for improvising, where the notes are up to the player */
  wanted: boolean
  onPass: (score: Timing, speed: number) => void
  /** Chooses the bar to practice */
  onBar: (bar: number) => void
}

/** Milliseconds from when the player hands out its sound until it is heard */
const latency = (api: AlphaTabApi) => {
  const { context } = (api.player?.output ?? {}) as { context?: AudioContext | null }
  return (context?.outputLatency || 0) * 1000
}

/** Listens to a guitar or bass while a tab file plays, and tells how close that was to the track that is shown. */
export function useSongCheck({ api, score, track, bars, instrument, playing, speed, wanted, onPass, onBar }: Options) {
  const strings = hasStrings(instrument) ? instrument : undefined
  const { settings, change } = useListening(wanted && !!strings)
  const [part, setPart] = useState<SongPart>()
  const [scoring, setScoring] = useStringScoring(wanted && !!strings)
  const [last, setLast] = useState('')
  const [result, setResult] = useState<Timing>()
  const [weak, setWeak] = useState<{ bar: number; missed: number; of: number }[]>([])
  const active = wanted && !!strings && settings.on
  const [from, to] = [bars?.from, bars?.to]

  useEffect(() => {
    if (!active || !score || track === undefined) return
    let current = true
    loadAlphaTab().then((at) => {
      if (!current) return
      setPart(songPart(at, score, track, from && to ? { from, to } : null))
      setLast('')
      setResult(undefined)
      setWeak([])
    }).catch(console.error)
    return () => { current = false }
  }, [active, score, track, from, to])

  const checked = useMemo(() => part && { part, judge: new StringJudge(part.notes, part.length), clock: new SongClock(), done: [] as number[] }, [part])
  const single = part?.notes.filter((n) => !n.muted).length ?? 0

  const latest = useRef({ onPass, scoring, delay: settings.delay, speed })
  useEffect(() => { latest.current = { onPass, scoring, delay: settings.delay, speed } })

  useEffect(() => {
    if (!api || !active || !checked) return
    const { clock, judge, done } = checked
    /** What is still to be judged, once the last notes have been heard */
    const waiting = new Map<number, { timer: number; speed: number }>()
    const settle = (pass: number, playedAt: number) => {
      waiting.delete(pass)
      const timing = judge.score(pass)
      if (timing.hit === 0) return
      done.push(pass)
      setResult(timing)
      setWeak(judge.weakBars(done.slice(-LATEST)))
      if (latest.current.scoring) latest.current.onPass(timing, playedAt)
    }
    const off = [
      api.playerPositionChanged.on((e) => {
        if (api.playerState === 1) clock.update(performance.now() + latency(api), checked.part.secondsAt(e.currentTick), api.playbackSpeed)
      }),
      api.playerFinished.on(() => {
        const [pass, playedAt] = [clock.wholePass, latest.current.speed]
        clock.stop(performance.now() + latency(api))
        if (pass === null || waiting.has(pass) || done.includes(pass)) return
        waiting.set(pass, { speed: playedAt, timer: window.setTimeout(() => settle(pass, playedAt), PATIENCE + THINKING + Math.max(0, latest.current.delay)) })
      }),
      api.playerStateChanged.on((e) => { if (e.state !== 1) clock.stop(performance.now() + latency(api)) }),
    ]
    return () => {
      off.forEach((stop) => stop())
      // The next song of a setlist can come before the last one is judged.
      for (const [pass, { timer, speed: playedAt }] of [...waiting]) {
        clearTimeout(timer)
        settle(pass, playedAt)
      }
    }
  }, [api, active, checked])

  const { ready, status } = useStrings(active, strings ?? 'guitar', useCallback((note, at) => {
    const place = checked?.clock.at(at - latest.current.delay)
    if (!checked || !place || place.position > checked.part.length + PATIENCE / 1000) return
    const late = checked.judge.hear(place.pass, place.position, note, 60 * place.speed)
    if (late !== null) setLast(`${keyName(Math.round(note.midi))}: ${late === 'extra' ? 'not written here' : inWords(late)}`)
  }, [checked]))

  if (!wanted || !strings) return null
  return (
    <StringPanel {...{ instrument: strings, settings, change, status, ready, playing, last, scoring }} score={result} onScoring={setScoring}>
      {part && single === 0 && <p>There are no single notes to check in this part. Chords cannot be checked.</p>}
      {part && single > 0 && single < part.notes.length && <p className="hint">Checks the {single} single notes. Chords and muted strings are left out.</p>}
      {weak.length > 0 && (
        <div className="row" data-testid="weak-bars">Hardest so far:
          {weak.slice(0, NAMED).map(({ bar, missed, of }) => <button key={bar} onClick={() => onBar(bar)}>Bar {bar} <span className="hint">missed {missed} of {of}</span></button>)}
        </div>
      )}
    </StringPanel>
  )
}
