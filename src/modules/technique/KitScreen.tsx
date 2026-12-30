import { useEffect, useState } from 'react'
import type { DrumKind } from '../../core/events'
import { DRUM_KINDS, drumKind } from '../../core/technique/drumKey'
import {
  drumsOf, isNitro, learn, loudest, NITRO_MISSING, targetOf, toLearn, type KitSettings, type Learned, type Stroke, type Target,
} from '../../core/technique/midiKit'
import { DrumSounds } from '../../ui/DrumSounds'
import { useDrumKey } from '../../ui/drumKey'
import { midi, useMidi } from '../../ui/midi'
import { audio, repository } from '../../ui/services'
import { KitStatus } from './KitStatus'
import { MidiLog, TimingSetup } from './TimingSetup'
import { useKit } from './useKit'

const TARGETS: readonly { id: Target; name: string }[] = [...DRUM_KINDS, { id: 'half', name: 'Half-open hi-hat' }, { id: 'none', name: 'Nothing' }]
const nameOf = (target: Target) => TARGETS.find((t) => t.id === target)!.name

/** What to do where the name of the drum is not enough */
const ASK: Partial<Record<DrumKind, string>> = {
  rim: 'Hit the rim of your snare', pedal: 'Press your hi-hat pedal, without hitting the hi-hat', hat: 'Hold the hi-hat pedal down and hit the hi-hat',
  open: 'Lift your foot off the pedal and hit the hi-hat', bell: 'Hit the bell in the middle of your ride cymbal', kick: 'Play your bass drum',
}
/** Milliseconds in which one stroke can set off several pads */
const TOGETHER = 80
const NEXT_AFTER = 900

function PadSetup({ kit, onDone }: { kit: KitSettings; onDone: (notes: Record<string, Target>) => void }) {
  const { key } = useDrumKey()
  const [drums] = useState(() => toLearn(key))
  const [at, setAt] = useState(0)
  const [learned, setLearned] = useState<Learned>({})
  const [heard, setHeard] = useState<Stroke>()
  const [problem, setProblem] = useState('')
  const drum = drums[at]
  useEffect(() => {
    if (!drum || heard) return
    let strokes: Stroke[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = midi.onStroke((s) => {
      // What is to be ignored must not hide the stroke that comes with it.
      if (!learn(learned, drum, s)) return
      strokes.push(s)
      timer ??= setTimeout(() => {
        const stroke = loudest(strokes)!
        strokes = []
        timer = undefined
        const result = learn(learned, drum, stroke)!
        if ('taken' in result) return setProblem(`That is the same signal as ${nameOf(result.taken).toLowerCase()}. Try again, or skip this one.`)
        setProblem('')
        setLearned(result.learned)
        setHeard(stroke)
      }, TOGETHER)
    })
    return () => { off(); clearTimeout(timer) }
  }, [drum, heard, learned])
  const go = (to: number) => { setHeard(undefined); setProblem(''); setAt(to) }
  useEffect(() => {
    if (!heard) return
    // Time to see that it worked, and for the pad to come to rest.
    const timer = setTimeout(() => { setHeard(undefined); setAt((n) => n + 1) }, NEXT_AFTER)
    return () => clearTimeout(timer)
  }, [heard])
  const finish = () => onDone({ ...kit.notes, ...learned })
  if (!drum) {
    return (
      <div data-testid="pad-setup">
        <p><strong>Done.</strong> {Object.keys(learned).length} signals are assigned.</p>
        <div className="row"><button className="primary" onClick={finish}>Save</button><button onClick={() => { setLearned({}); go(0) }}>Start again</button></div>
      </div>
    )
  }
  return (
    <div data-testid="pad-setup">
      <p className="hint">{at + 1} of {drums.length}</p>
      <p className="ask" role="status">{heard ? `✓ ${drumKind(drum).name}` : `${ASK[drum] ?? `Hit your ${drumKind(drum).name.toLowerCase()}`} now`}</p>
      <p className="hint">{heard ? `Signal ${heard.note}, force ${heard.velocity} of 127` : 'Listening…'}</p>
      {problem && <p role="alert">{problem}</p>}
      <div className="row">
        <button disabled={at === 0} onClick={() => go(at - 1)}>Previous</button>
        <button onClick={() => go(at + 1)}>Skip</button>
        <button onClick={finish}>Save and stop</button>
        <button onClick={() => onDone(kit.notes)}>Cancel</button>
      </div>
    </div>
  )
}

export function KitScreen() {
  const { kit, change } = useKit()
  const { key, change: changeKey } = useDrumKey()
  const { status, devices } = useMidi()
  const [learning, setLearning] = useState(false)
  const [last, setLast] = useState<Stroke>()
  const [padDelay, setPadDelay] = useState(0)
  useEffect(() => { void repository.localSetting('padDelay', 0).then(setPadDelay, console.error) }, [])
  useEffect(() => {
    if (!kit.on || learning) return
    return midi.onStroke((s) => {
      setLast(s)
      const [drum] = drumsOf(targetOf(kit, s.note))
      if (drum && kit.sound) audio().hit(drum, s.velocity / 100)
    })
  }, [kit, learning])
  useEffect(() => {
    if (kit.on && kit.sound) void audio().prepareDrums(DRUM_KINDS.map((d) => d.id))
  }, [kit.on, kit.sound])
  const ready = kit.on && status === 'ready' && devices.length > 0
  const target = last && targetOf(kit, last.note)
  const nitro = devices.some(isNitro) && NITRO_MISSING.join() !== [...NITRO_MISSING].filter((d) => key.missing.includes(d)).join()
  return (
    <>
      <h2>Electronic kit</h2>
      <p>Connect your kit to this device with a USB cable, and switch it on. The app then hears which drum you hit, when, and how hard.</p>
      <KitStatus kit={kit} change={change} />
      {kit.on && kit.sound && <div className="row"><DrumSounds /></div>}
      {ready && (
        <>
          <h3>Pads</h3>
          {learning ? <PadSetup kit={kit} onDone={(notes) => { change({ notes }); setLearning(false) }} /> : (
            <>
              <p>The app knows the signals of the Alesis Nitro Max and many others. Hit a few pads to see if they are right. If not, teach the app yours.</p>
              <p data-testid="last-stroke">{last ? (
                <>Signal {last.note}, force {last.velocity} of 127:{' '}
                  <select aria-label={`Drum for signal ${last.note}`} value={target} onChange={(e) => change({ notes: { ...kit.notes, [last.note]: e.target.value as Target } })}>
                    {TARGETS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select></>
              ) : 'Hit a pad.'}</p>
              <div className="row">
                <button onClick={() => setLearning(true)}>Set up the pads one by one</button>
                {Object.keys(kit.notes).length > 0 && <button onClick={() => change({ notes: {} })}>Back to the usual signals</button>}
                {nitro && <button onClick={() => changeKey({ ...key, missing: NITRO_MISSING })}>Choose the drums of a Nitro Max in the drum key</button>}
              </div>
            </>
          )}
          <h3>Timing</h3>
          <TimingSetup source="kit" delay={kit.delay} onChange={(delay) => change({ delay })} />
        </>
      )}
      <h3>Keys and pads on the screen</h3>
      <TimingSetup source="keys" delay={padDelay} onChange={(delay) => { setPadDelay(delay); repository.saveLocalSetting('padDelay', delay).catch(console.error) }} />
      {kit.on && <MidiLog what="kit" />}
    </>
  )
}
