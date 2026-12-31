import type { AlphaTabApi, model } from '@coderline/alphatab'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { hasStrings, type InstrumentId } from '../../core/instrument'
import type { BarRange } from '../../core/library/media'
import { SongClock } from '../../core/listen/songClock'
import { songHits, weakBars, type WeakBar } from '../../core/listen/songNotes'
import { StringJudge } from '../../core/listen/stringJudge'
import type { DrumKind } from '../../core/events'
import { drumKind, type DrumKey } from '../../core/technique/drumKey'
import { DrumJudge } from '../../core/technique/drumJudge'
import type { Hand } from '../../core/technique/piano'
import { PianoJudge } from '../../core/technique/pianoJudge'
import type { Timing } from '../../core/technique/timingJudge'
import { keyName } from '../../ui/Keyboard'
import { loadAlphaTab, songPart, type SongPart } from '../library/tabFile'
import { Panel } from '../../ui/Panel'
import { useDrumKey } from '../../ui/drumKey'
import { KitStatus } from '../technique/KitStatus'
import { ScoringChoice, useScoring } from '../technique/scoring'
import { useDrumInput } from '../technique/useDrumInput'
import { inWords, LATEST, summary } from '../technique/useDrumPads'
import { HandsChoice } from '../technique/usePianoInput'
import { useKeyboardSettings, useKeyPresses } from '../technique/usePianoKeyboard'
import { StringPanel } from './StringPanel'
import { useListening, useStrings } from './useStrings'
import { THINKING } from './useStringInput'

/** Milliseconds that the last note may come late before a time through is judged */
const PATIENCE = 150
/** Milliseconds to wait before judging a stroke, since the first one can come before the player has told where it is */
const BEHIND = 250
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

/** What is written for an instrument, and how it is compared with what is played */
interface Checked {
  part: SongPart
  clock: SongClock
  /** Times through that were judged */
  done: number[]
  score: (pass: number) => Timing
  weak: (passes: readonly number[]) => WeakBar[]
  strings?: StringJudge
  drums?: { judge: DrumJudge; kinds: ReadonlySet<DrumKind> }
  piano?: PianoJudge
}

function checkedPart(part: SongPart, instrument: InstrumentId, key: DrumKey, hands: Hand | 'both'): Checked {
  const base = { part, clock: new SongClock(), done: [] }
  if (instrument === 'drums') {
    const hits = part.isDrums ? songHits(part.all, key) : []
    const judge = new DrumJudge({ perBeat: [], hits }, part.length)
    return { ...base, drums: { judge, kinds: new Set(hits.map((h) => h.drum)) }, score: (pass) => judge.score(pass),
      weak: (passes) => weakBars(hits, (pass) => judge.played(pass).map((p) => p.hit as (typeof hits)[number]), passes) }
  }
  if (instrument === 'piano') {
    const judge = new PianoJudge(part.isDrums ? [] : part.all.map((n) => ({ hand: 'R' as const, ...n })), part.length, hands)
    return { ...base, piano: judge, score: (pass) => judge.score(pass), weak: (passes) => judge.weakBars(passes) }
  }
  const judge = new StringJudge(part.isDrums ? [] : part.notes, part.length)
  return { ...base, strings: judge, score: (pass) => judge.score(pass), weak: (passes) => judge.weakBars(passes) }
}

/** Listens to the instrument while a tab file plays, and tells how close that was to the track that is shown. */
export function useSongCheck({ api, score, track, bars, instrument, playing, speed, wanted, onPass, onBar }: Options) {
  const strings = hasStrings(instrument) ? instrument : undefined
  const isDrums = instrument === 'drums'
  const isPiano = instrument === 'piano'
  const { settings, change } = useListening(wanted && !!strings)
  const keyboard = useKeyboardSettings(wanted && isPiano)
  const { key: drumKey } = useDrumKey()
  const [hands, setHands] = useState<Hand | 'both'>('both')
  const [part, setPart] = useState<SongPart>()
  const [scoring, setScoring] = useScoring(isDrums ? 'drumScoring' : isPiano ? 'pianoScoring' : 'stringScoring', wanted && instrument !== 'voice')
  const [last, setLast] = useState('')
  const [result, setResult] = useState<Timing>()
  const [weak, setWeak] = useState<WeakBar[]>([])

  const checkedRef = useRef<Checked>(undefined)
  /** Where in the song something was played */
  const placeOf = (at: number) => {
    const checked = checkedRef.current
    const place = checked?.clock.at(at)
    return checked && place && place.position <= checked.part.length + PATIENCE / 1000 ? { checked, ...place } : null
  }
  const tell = (name: string, late: number | 'extra' | null) => {
    if (late !== null) setLast(`${name}: ${late === 'extra' ? 'not written here' : inWords(late)}`)
  }
  const [kinds, setKinds] = useState<ReadonlySet<DrumKind>>(new Set())
  const drums = useDrumInput(wanted && isDrums, (d) => kinds.has(d), (can, at, delay, force) => {
    window.setTimeout(() => {
      const place = placeOf(at - delay)
      if (place?.checked.drums) tell(drumKind(can[0]!).name, place.checked.drums.judge.strike(place.pass, place.position, can, 60 * place.speed, force))
    }, BEHIND)
  })
  const active = wanted && (strings ? settings.on : isDrums ? drums.listening : isPiano && keyboard.settings.on)
  useKeyPresses({ ...keyboard.settings, on: active && isPiano }, ({ note, velocity, at }) => {
    window.setTimeout(() => {
      const place = placeOf(at - keyboard.settings.delay)
      if (place?.checked.piano) tell(keyName(note), place.checked.piano.press(place.pass, place.position, note, 60 * place.speed, velocity))
    }, BEHIND)
  }, () => undefined)
  /** Milliseconds until the last note of a time through has surely arrived */
  const waitFor = PATIENCE + (strings ? THINKING : BEHIND) + Math.max(0, strings ? settings.delay : isDrums ? drums.delay : keyboard.settings.delay)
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

  const checked = useMemo(() => part && checkedPart(part, instrument, drumKey, hands), [part, instrument, drumKey, hands])
  useEffect(() => {
    checkedRef.current = checked
    setKinds(checked?.drums?.kinds ?? new Set())
  }, [checked])
  const single = part?.notes.filter((n) => !n.muted).length ?? 0

  const latest = useRef({ onPass, scoring, waitFor, speed })
  useEffect(() => { latest.current = { onPass, scoring, waitFor, speed } })

  useEffect(() => {
    if (!api || !active || !checked) return
    const { clock, done } = checked
    /** What is still to be judged, once the last notes have been heard */
    const waiting = new Map<number, { timer: number; speed: number }>()
    const settle = (pass: number, playedAt: number) => {
      waiting.delete(pass)
      const timing = checked.score(pass)
      if (timing.hit === 0) return
      done.push(pass)
      setResult(timing)
      setWeak(checked.weak(done.slice(-LATEST)))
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
        waiting.set(pass, { speed: playedAt, timer: window.setTimeout(() => settle(pass, playedAt), latest.current.waitFor) })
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

  const { ready, status } = useStrings(active && !!strings, strings ?? 'guitar', (note, at) => {
    const place = placeOf(at - settings.delay)
    if (place?.checked.strings) tell(keyName(Math.round(note.midi)), place.checked.strings.hear(place.pass, place.position, note, 60 * place.speed))
  })

  const weakest = weak.length > 0 && (
    <div className="row" data-testid="weak-bars">Hardest so far:
      {weak.slice(0, NAMED).map(({ bar, missed, of }) => <button key={bar} onClick={() => onBar(bar)}>Bar {bar} <span className="hint">missed {missed} of {of}</span></button>)}
    </div>
  )
  const nothing = { panel: null as ReactNode, onKey: drums.onKey }
  if (!wanted || instrument === 'voice') return nothing
  if (!strings) {
    const missing = checked && (isDrums ? checked.drums!.kinds.size === 0 : checked.part.isDrums || checked.part.all.length === 0)
    const twoHands = isPiano && part?.all.some((n) => n.hand === 'L') && part.all.some((n) => n.hand === 'R')
    return { ...nothing, panel: (
      <Panel id="song-input" title={<>Check my playing{active && <span className="hint"> on</span>}</>}>
        {isDrums ? drums.controls : <KitStatus kit={keyboard.settings} change={keyboard.change} what="keyboard" />}
        {active && (
          <>
            {twoHands && <HandsChoice hands={hands} onChange={(next) => { setHands(next); setResult(undefined); setWeak([]) }} />}
            {missing ? <p>There is nothing for {isDrums ? 'drums' : 'piano'} in this part. Choose another one under <strong>Tracks</strong>.</p>
              : <p data-testid="stroke">{last ? <strong>{last}</strong> : playing ? 'Play along.' : 'Press Play to have your notes and timing checked.'}</p>}
            {result && <p data-testid="pad-score">Last time through: <strong>{summary(result)}</strong></p>}
            {weakest}
            <ScoringChoice on={scoring} onChange={setScoring} />
            <p className="hint">Mute your own part under <strong>Tracks</strong> to hear only yourself. If you are always early or late, measure the delay
              under <strong>{isDrums ? 'Electronic kit' : 'Keyboard'}</strong> in Technique.</p>
          </>
        )}
      </Panel>
    ) }
  }
  return { ...nothing, panel: (
    <StringPanel {...{ instrument: strings, settings, change, status, ready, playing, last, scoring }} score={result} onScoring={setScoring}>
      {part && single === 0 && <p>There are no single notes to check in this part. Chords cannot be checked.</p>}
      {part && single > 0 && single < part.notes.length && <p className="hint">Checks the {single} single notes. Chords and muted strings are left out.</p>}
      {weakest}
    </StringPanel>
  ) }
}
