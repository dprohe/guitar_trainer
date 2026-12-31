import { useCallback, useEffect, useRef, useState } from 'react'
import { useKeyDown } from '../../ui/useKeyDown'
import type { SoundEvent } from '../../core/events'
import { clampTempo, MAX_TEMPO, MIN_TEMPO } from '../../core/technique/coach'
import { useKeepAwake } from '../../ui/device'
import { audio, errorText, repository, stopAudio } from '../../ui/services'
import { Shortcut } from '../../ui/Shortcut'
import { isTyping } from '../practice/keys'
import { TempoButtons } from '../practice/TempoButtons'
import { useDropOut } from './useDropOut'

interface Settings {
  tempo: number
  beats: number
  perBeat: number
}
const DEFAULTS: Settings = { tempo: 100, beats: 4, perBeat: 1 }

export function Metronome({ profileId }: { profileId: string }) {
  const [settings, setSettings] = useState<Settings>()
  const [playing, setPlaying] = useState(false)
  const [beat, setBeat] = useState(-1)
  const [error, setError] = useState('')
  const latest = useRef(DEFAULTS)
  const taps = useRef<number[]>([])
  useKeepAwake(playing)
  // Each time through is one bar here, of any number of beats.
  const dropOut = useDropOut(profileId, settings?.beats ?? DEFAULTS.beats, playing)
  const { apply: dropBars, shownPosition } = dropOut
  const plan = useRef(dropBars)
  useEffect(() => { plan.current = dropBars }, [dropBars])

  useEffect(() => {
    let current = true
    repository.preference(profileId, 'metronome', DEFAULTS).then(
      (s) => { if (current) { latest.current = s; setSettings(s) } }, (e: unknown) => setError(errorText(e)))
    return () => { current = false; stopAudio() }
  }, [profileId])

  const change = useCallback((part: Partial<Settings>) => {
    latest.current = { ...latest.current, ...part }
    setSettings(latest.current)
    repository.savePreference(profileId, 'metronome', latest.current).catch((e: unknown) => setError(errorText(e)))
  }, [profileId])

  const toggle = useCallback(async () => {
    if (playing) {
      stopAudio()
      setPlaying(false)
      return
    }
    setPlaying(true)
    try {
      audio().setAudible({ notes: true, clicks: true })
      // One bar at a time, so changes are picked up from the next bar.
      let bar = 0
      await audio().loop(() => {
        const { tempo, beats, perBeat } = latest.current
        const events = Array.from({ length: beats * perBeat }, (_, i): SoundEvent => ({
          beat: i / perBeat, click: i === 0 ? 'accent' : i % perBeat === 0 ? 'beat' : 'sub',
        }))
        return plan.current({ events, beats, lead: 0, tempo }, ++bar, beats)
      }, [])
    } catch (e) {
      setPlaying(false)
      setError(errorText(e))
    }
  }, [playing])

  useEffect(() => {
    if (!playing) return
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const now = shownPosition()
      setBeat(now ? Math.floor(now.beat) : -1)
    }
    draw()
    return () => { cancelAnimationFrame(frame); setBeat(-1) }
  }, [playing, shownPosition])

  const tap = useCallback(() => {
    const now = performance.now()
    // A pause of over two seconds starts a new count.
    if (now - (taps.current.at(-1) ?? 0) > 2000) taps.current = []
    taps.current = [...taps.current.slice(-7), now]
    const count = taps.current.length - 1
    if (count >= 1) change({ tempo: clampTempo((60_000 * count) / (now - taps.current[0]!)) })
  }, [change])

  useKeyDown((e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || isTyping(e.target)) return
    if (e.code === 'Space') void toggle()
    else if (e.code === 'KeyT') tap()
    else return
    e.preventDefault()
  })

  if (!settings) return error ? <p role="alert" className="error">{error}</p> : <p>Loading…</p>
  const { tempo, beats, perBeat } = settings
  return (
    <section>
      <div className="row">
        <button className="primary" onClick={() => void toggle()}>{playing ? 'Stop' : 'Start'}<Shortcut k="Space" /></button>
        <TempoButtons value={tempo} unit="BPM" onChange={(next) => change({ tempo: clampTempo(next) })} />
        <button onClick={tap}>Tap tempo<Shortcut k="T" /></button>
      </div>
      <input type="range" aria-label="Tempo" className="wide" min={MIN_TEMPO} max={MAX_TEMPO} value={tempo}
        onChange={(e) => change({ tempo: Number(e.target.value) })} />
      <div className="row">
        <label>Beats per bar{' '}
          <select value={beats} onChange={(e) => change({ beats: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>Clicks per beat{' '}
          <select value={perBeat} onChange={(e) => change({ perBeat: Number(e.target.value) })}>
            {[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <div className="row">{dropOut.choice}</div>
      <div className="beats" aria-hidden="true">
        {Array.from({ length: beats }, (_, i) => <span key={i} className={i === beat ? 'on' : ''}>{i + 1}</span>)}
      </div>
      <p role="status">{dropOut.status}</p>
      <p className="hint">While it is running, changes take effect from the next bar or two.</p>
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  )
}
