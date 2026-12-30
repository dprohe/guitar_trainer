import { useEffect, useRef, useState } from 'react'
import type { LoopPass } from '../../core/events'
import { CALIBRATION, measureDelay, UNEVEN } from '../../core/technique/midiKit'
import { midi } from '../../ui/midi'
import { audio, currentAudio, errorText, stopAudio } from '../../ui/services'
import { useKeyDown } from '../../ui/useKeyDown'
import { isTyping } from '../practice/keys'
import { DRUM_OF } from './drumPadKeys'

const LEAD = 4
const beatNow = (at: number) => {
  const now = currentAudio()?.position()
  return now ? now.beat - now.lead - (Math.max(0, performance.now() - at) / 60_000) * now.tempo : undefined
}

/** Plays a click and measures how late the strokes come. `source` is a kit or a piano keyboard, or else the keys and the screen. */
export function TimingSetup({ source, delay, onChange }: { source: 'kit' | 'piano' | 'keys'; delay: number; onChange: (delay: number) => void }) {
  const [running, setRunning] = useState(false)
  const [count, setCount] = useState(0)
  const [message, setMessage] = useState('')
  const strokes = useRef<number[]>([])
  const stroke = (at: number) => {
    const beat = running ? beatNow(at) : undefined
    if (beat === undefined || beat < -0.5) return
    strokes.current.push(beat)
    setCount(strokes.current.length)
  }
  const latest = useRef(stroke)
  useEffect(() => { latest.current = stroke })
  useEffect(() => (source !== 'keys' ? midi.onStroke((s) => latest.current(s.at)) : undefined), [source])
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
    const beats = LEAD + CALIBRATION.beats
    const pass: LoopPass = {
      beats, lead: LEAD, tempo: CALIBRATION.tempo,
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
    <div role="group" aria-label={{ kit: 'Timing of the kit', piano: 'Timing of the keyboard', keys: 'Timing of keys and pads' }[source]}>
      <p>{{ kit: 'Hit your snare on every click', piano: 'Press any one key on every click', keys: 'Press F, or tap the pad, on every click' }[source]}, after four clicks to get ready. It takes about 15 seconds.</p>
      <div className="row">
        {running ? <button onClick={() => { stopAudio(); setRunning(false) }}>Stop</button> : <button className="primary" onClick={() => void start()}>Measure the delay</button>}
        {running && source === 'keys' && <button className="tap" onPointerDown={(e) => { e.preventDefault(); stroke(e.timeStamp) }}>Tap here</button>}
        {running && <span role="status">{count} heard</span>}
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
