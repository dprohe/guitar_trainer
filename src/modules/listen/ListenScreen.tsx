import { useRef, useState } from 'react'
import type { StringedId } from '../../core/theory/fretboard'
import { offBy } from '../../core/voice/voice'
import { keyName } from '../../ui/Keyboard'
import { TimingSetup } from '../technique/TimingSetup'
import { TuneListening, type SoundTap } from './TuneListening'
import { useListening, useStrings } from './useStrings'

const SHOWN = 12

/** Lets the app hear a guitar or bass, and shows that it works */
export function ListenScreen({ instrument }: { instrument: StringedId }) {
  const { settings, change } = useListening()
  const [heard, setHeard] = useState<number[]>([])
  const stroke = useRef<((at: number) => void) | null>(null)
  const sound = useRef<SoundTap | null>(null)
  const { ready, status, tuning, changeTuning, input } = useStrings(settings.on, instrument, ({ midi, unsure }, at) => {
    stroke.current?.(at)
    // An echo would only show the same note again.
    setHeard((all) => (unsure && Math.round(all.at(-1) ?? 0) === Math.round(midi) ? all : [...all.slice(1 - SHOWN), midi]))
  }, (...piece) => sound.current?.(...piece))
  const last = heard.at(-1)
  return (
    <>
      <h2>Listening</h2>
      <p>The app can listen to your {instrument} and check your notes and timing in exercises with one note at a time. An amplifier or audio interface with a USB cable works best. With a
        microphone, use headphones, or the app also hears itself.</p>
      <label><input type="checkbox" checked={settings.on} onChange={(e) => change({ on: e.target.checked })} /> Listen to my {instrument}</label>
      {status}
      {ready && (
        <>
          <p data-testid="heard-note">{last !== undefined ? <><strong>{keyName(Math.round(last))}</strong> · {offBy(100 * (last - Math.round(last)))}</> : 'Play a few single notes.'}</p>
          {heard.length > 1 && <p className="hint" data-testid="heard-notes">Heard so far: {heard.map((midi) => keyName(Math.round(midi))).join(', ')}</p>}
          <h3>Timing</h3>
          <TimingSetup source="strings" strokes={stroke} delay={settings.delay} onChange={(delay) => change({ delay })} />
          <TuneListening key={`${instrument}/${input?.label}`} instrument={instrument} inputName={input?.label ?? ''} sound={sound} tuning={tuning} onChange={changeTuning} />
        </>
      )}
    </>
  )
}
