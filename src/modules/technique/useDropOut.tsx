import { useCallback, useEffect, useRef, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { LoopPass } from '../../core/events'
import { describeSilence, HEARD_BARS, silence, SILENT_BARS, SilentBars, USUAL_DROP_OUT, type DropOut } from '../../core/technique/dropOut'
import type { BarTiming } from '../../core/technique/timingJudge'
import { currentAudio, repository } from '../../ui/services'

const position = () => currentAudio()?.position() ?? null
const barsText = (n: number) => (n === 1 ? '1 bar' : `${n} bars`)
/** The latest bars that are compared */
const LATEST = 60

/** Lets the metronome, and all else that plays, go silent for some bars. The lengths are kept for each profile; it is off until it is switched on. */
export function useDropOut(profileId: string, beatsPerBar: number, playing: boolean) {
  const [on, setOn] = useState(false)
  const [settings, setSettings] = useState(USUAL_DROP_OUT)
  const [silent, setSilent] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const live = useRef({ on, settings })
  useEffect(() => { live.current = { on, settings } })
  const [bars] = useState(() => new SilentBars())
  /** Which bars are silent in each time through */
  const passes = useRef(new Map<number, boolean[]>())
  const timed = useRef<{ heard: BarTiming[]; silent: BarTiming[] }>({ heard: [], silent: [] })

  useEffect(() => { repository.preference(profileId, 'dropOut', USUAL_DROP_OUT).then(setSettings, console.error) }, [profileId])
  const change = (part: Partial<DropOut>) => {
    const next = { ...settings, ...part }
    setSettings(next)
    repository.savePreference(profileId, 'dropOut', next).catch(console.error)
  }

  /** Takes the sound out of a time through, which are numbered from 1 after each start */
  const apply = useCallback((pass: LoopPass, number: number, barLength = beatsPerBar): LoopPass => {
    if (number === 1) {
      passes.current.clear()
      timed.current = { heard: [], silent: [] }
    }
    const { on: active, settings: now } = live.current
    if (!active) return pass
    const before = passes.current.has(number - 1)
    const quiet = bars.next(Math.round((pass.beats - pass.lead) / barLength), now, !before || pass.lead > 0)
    passes.current.set(number, quiet)
    return silence(pass, barLength, quiet)
  }, [bars, beatsPerBar])

  const isSilent = useCallback((now: PassInfo | null) => {
    const beat = now ? now.beat - now.lead : -1
    return beat >= 0 && passes.current.get(now!.number)?.[Math.floor(beat / beatsPerBar)] === true
  }, [beatsPerBar])
  /** For anything that moves with the music, which would give the beat away */
  const shownPosition = useCallback(() => {
    const now = position()
    return isSilent(now) ? null : now
  }, [isSilent])

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => setSilent(isSilent(position())), 40)
    return () => { clearInterval(timer); setSilent(false) }
  }, [playing, isSilent])

  /** Hears how each bar of a time through was played */
  const onBars = useCallback((number: number, all: readonly BarTiming[]) => {
    const quiet = passes.current.get(number)
    if (!quiet) return
    const t = timed.current
    all.forEach((bar, i) => t[quiet[i] ? 'silent' : 'heard'].push(bar))
    timed.current = { heard: t.heard.slice(-LATEST), silent: t.silent.slice(-LATEST) }
    setResult(describeSilence(timed.current.heard, timed.current.silent))
  }, [])

  /** Whether each bar of a time through was silent, or undefined if this was off */
  const barsOf = useCallback((number: number) => passes.current.get(number), [])

  const choice = (
    <>
      <label><input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); setResult(null) }} /> Go silent for some bars</label>
      {on && <>
        <label>Heard{' '}<select value={settings.heard} onChange={(e) => { change({ heard: Number(e.target.value) }); e.target.blur() }}>
          {HEARD_BARS.map((n) => <option key={n} value={n}>{barsText(n)}</option>)}</select></label>
        <label>Silent{' '}<select value={settings.silent} onChange={(e) => { change({ silent: Number(e.target.value) }); e.target.blur() }}>
          {SILENT_BARS.map((n) => <option key={n} value={n}>{barsText(n)}</option>)}</select></label>
        <label><input type="checkbox" checked={settings.random} onChange={(e) => change({ random: e.target.checked })} /> At random, up to that many</label>
      </>}
    </>
  )
  return { on, silent, apply, shownPosition, onBars, barsOf, choice,
    note: on ? <p className="hint">Each time through with a silent bar is left out of automatic scores. You can still score it yourself.</p> : null,
    status: silent ? <strong data-testid="silent">Silent: keep the beat</strong> : null,
    result: on && result ? <p data-testid="silence-result">{result}</p> : null }
}
