import { useEffect, useRef, useState, type RefObject } from 'react'
import type { LoopPass } from '../../core/events'
import { CALIBRATION, measureDelay, UNEVEN } from '../../core/technique/midiKit'
import { midi } from '../../ui/midi'
import { audio, currentAudio, errorText, stopAudio } from '../../ui/services'
import { CountInLength, countInBars } from '../../ui/countIn'
import { useKeyDown } from '../../ui/useKeyDown'
import { isTyping } from '../practice/keys'
import { DRUM_OF } from './drumPadKeys'

const beatNow = (at: number) => {
  const now = currentAudio()?.position()
  return now ? now.beat - now.lead - (Math.max(0, performance.now() - at) / 60_000) * now.tempo : undefined
}

interface Props {
  /** A kit or a piano keyboard, a guitar or bass that is listened to, or else the keys and the screen */
  source: 'kit' | 'piano' | 'strings' | 'keys'
  /** Where to put the function that hears of each note, for 'strings' */
  strokes?: RefObject<((at: number) => void) | null>
  delay: number
  onChange: (delay: number) => void
}

/** Plays a click and measures how late the strokes come */
export function TimingSetup({ source, strokes: outside, delay, onChange }: Props) {
  const [running, setRunning] = useState(false)
  const [count, setCount] = useState(0)
  const [message, setMessage] = useState('')
  const strokes = useRef<number[]>([])
  const stroke = (at: number) => {
    const beat = running ? beatNow(at) : undefined
    if (beat === undefined || beat < -0.5) return
    // An amplifier with an echo repeats each stroke.
    if (source === 'strings' && beat - (strokes.current.at(-1) ?? -Infinity) < 0.4) return
    strokes.current.push(beat)
    setCount(strokes.current.length)
  }
  const latest = useRef(stroke)
  useEffect(() => { latest.current = stroke })
  useEffect(() => (source === 'kit' || source === 'piano' ? midi.onStroke((s) => latest.current(s.at)) : undefined), [source])
  useEffect(() => {
    if (!outside) return
    outside.current = (at) => latest.current(at)
    return () => { outside.current = null }
  }, [outside])
  useEffect(() => stopAudio, [])
  useKeyDown((e) => {
    if (source !== 'keys' || !running || e.repeat || isTyping(e.target) || !DRUM_OF.has(e.code)) return
    e.preventDefault()
    stroke(e.timeStamp)
  })
  const finish = () => {
    setRunning(false)
    const found = measureDelay(strokes.current, CALIBRATION.tempo)
    if (!found) return setMessage(`Only ${strokes.current.length} strokes were heard. Play one on every click, and try again.`)
    const words = `Your strokes come ${Math.abs(found.delay)} ms ${found.delay < 0 ? 'before' : 'after'} the click, steady to ±${found.spread} ms.`
    if (found.spread > UNEVEN) return setMessage(`${words} That is too uneven to tell, so nothing was changed. Try again.`)
    onChange(found.delay)
    setMessage(`${words} The app allows for this from now on.`)
  }
  const start = async () => {
    strokes.current = []
    setCount(0)
    setMessage('')
    setRunning(true)
    const lead = 4 * countInBars()
    const beats = lead + CALIBRATION.beats
    const pass: LoopPass = {
      beats, lead, tempo: CALIBRATION.tempo,
      events: Array.from({ length: beats }, (_, beat) => ({ beat, click: beat % 4 === 0 ? 'accent' as const : 'beat' as const, countIn: true })),
    }
    let planned = false
    try {
      const started = await audio().loop(() => {
        if (planned) return null
        planned = true
        return pass
      }, [], finish)
      if (!started) setRunning(false)
    } catch (e) {
      setRunning(false)
      setMessage(errorText(e))
    }
  }
  return (
    <div role="group" aria-label={{ kit: 'Timing of the kit', piano: 'Timing of the keyboard', strings: 'Timing of what is heard', keys: 'Timing of keys and pads' }[source]}>
      <p>{{ kit: 'Hit your snare on every click', piano: 'Press any one key on every click', strings: 'Play any one note on every click', keys: 'Press F, or tap the pad, on every click' }[source]}, after the count-in. It takes about 15 seconds.</p>
      <div className="row">
        {running ? <button onClick={() => { stopAudio(); setRunning(false) }}>Stop</button> : <button className="primary" onClick={() => void start()}>Measure the delay</button>}
        {running && source === 'keys' && <button className="tap" onPointerDown={(e) => { e.preventDefault(); stroke(e.timeStamp) }}>Tap here</button>}
        {running && <span role="status">{count} heard</span>}
        <CountInLength />
        <label>Delay{' '}<input type="number" className="amount" min={-200} max={400} value={delay} onChange={(e) => onChange(Math.min(400, Math.max(-200, Number(e.target.value) || 0)))} /> ms</label>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  )
}

/** The latest messages, for finding out why something does not work */
export function MidiLog({ what }: { what: string }) {
  const [log, setLog] = useState('')
  return (
    <details onToggle={() => setLog(midi.messages)}>
      <summary>What the {what} has sent</summary>
      <p className="hint">If something does not work, copy this and add it to your report.</p>
      <textarea readOnly rows={10} aria-label={`What the ${what} has sent`} value={log} />
      <div className="row"><button onClick={() => setLog(midi.messages)}>Show the latest</button></div>
    </details>
  )
}
