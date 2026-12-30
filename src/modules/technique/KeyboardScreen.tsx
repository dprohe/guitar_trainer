import { useState } from 'react'
import { Keyboard, keyName } from '../../ui/Keyboard'
import { useMidi } from '../../ui/midi'
import { KitStatus } from './KitStatus'
import { MidiLog, TimingSetup } from './TimingSetup'
import { useKeyboardSettings, useKeyPresses } from './usePianoKeyboard'

/** The keys of most small keyboards, C2 to C7, up to the next B */
const RANGE = [36, 95] as const

/** Connects a piano keyboard, and shows that it works */
export function KeyboardScreen() {
  const { settings, change } = useKeyboardSettings()
  const { status, devices } = useMidi()
  const [held, setHeld] = useState<ReadonlySet<number>>(new Set())
  const [last, setLast] = useState<{ note: number; velocity: number }>()
  useKeyPresses(settings, ({ note, velocity }) => {
    setLast({ note, velocity })
    setHeld((h) => new Set(h).add(note))
  }, (note) => setHeld((h) => new Set([...h].filter((n) => n !== note))))
  const ready = settings.on && status === 'ready' && devices.length > 0
  return (
    <>
      <h2>Keyboard</h2>
      <p>Connect a digital piano or keyboard to this device with a USB cable, and switch it on. The app then sees which keys you press, when, and how hard.</p>
      <KitStatus kit={settings} change={change} what="keyboard" />
      {ready && (
        <>
          <p data-testid="last-key">{last ? `${keyName(last.note)}, force ${last.velocity} of 127` : 'Press a few keys.'}</p>
          <Keyboard range={RANGE} label="Keys that are pressed" mark={(midi) => (held.has(midi) ? { text: '', look: 'strong', says: 'pressed' } : undefined)} />
          <p className="hint">Middle C should be C4 here. If it is another C, change the octave or transposition on your keyboard.</p>
          <h3>Timing</h3>
          <TimingSetup source="piano" delay={settings.delay} onChange={(delay) => change({ delay })} />
        </>
      )}
      {settings.on && <MidiLog what="keyboard" />}
    </>
  )
}
