import { useEffect, useState } from 'react'
import { checkRange, HoldFinder, RANGE_LIMITS, sungName, USUAL_RANGE, type VoiceRange } from '../../core/voice/voice'
import { errorText, repository } from '../../ui/services'
import { usePitch } from './usePitch'

const NOTES = Array.from({ length: RANGE_LIMITS[1] - RANGE_LIMITS[0] + 1 }, (_, i) => RANGE_LIMITS[0] + i)
/** Longer than for an answer: a note that only just comes out should not become part of the range. */
const HOLD_MS = 2000
const inLimits = (midi: number) => Math.max(RANGE_LIMITS[0], Math.min(RANGE_LIMITS[1], Math.round(midi)))

function problemOf(range: VoiceRange): string {
  try { checkRange(range); return '' } catch (e) { return errorText(e) }
}

/** Finds the lowest and then the highest note by singing them. */
function Measure({ onDone }: { onDone: (range?: VoiceRange) => void }) {
  const [low, setLow] = useState<number>()
  const [high, setHigh] = useState<number>()
  const [step, setStep] = useState<'low' | 'high'>('low')
  const [finder] = useState(() => new HoldFinder(HOLD_MS))
  const [heard, setHeard] = useState<{ midi: number | null; progress: number }>({ midi: null, progress: 0 })
  const { ready, microphone } = usePitch((at, midi) => {
    const held = finder.add(at, midi)
    setHeard({ midi, progress: finder.progress })
    if (!held) return
    const note = inLimits(held.midi)
    if (step === 'low') setLow((n) => Math.min(n ?? Infinity, note))
    else setHigh((n) => Math.max(n ?? -Infinity, note))
  })
  const found = step === 'low' ? low : high
  const problem = step === 'high' && low !== undefined && high !== undefined ? problemOf([low, high]) : ''
  const again = () => { finder.clear(); if (step === 'low') setLow(undefined); else setHigh(undefined) }
  return (
    <div data-testid="measure">
      <p className="hint">{step === 'low' ? 1 : 2} of 2</p>
      <p className="ask">{step === 'low' ? 'Sing your lowest comfortable note and hold it' : 'Now sing your highest comfortable note and hold it'}</p>
      <p>Go {step === 'low' ? 'down' : 'up'} in steps if you like. The {step === 'low' ? 'lowest' : 'highest'} note that you hold for two seconds counts. Stop before it strains.</p>
      {microphone}
      {ready && <p role="status">{heard.midi === null ? 'Listening…' : sungName(heard.midi)} <progress aria-label="Held" max={1} value={heard.progress} /></p>}
      <p>{step === 'low' ? 'Lowest' : 'Highest'} so far: <strong data-testid="found">{found === undefined ? '–' : sungName(found)}</strong></p>
      {problem && <p role="alert">{problem}</p>}
      <div className="row">
        {step === 'low'
          ? <button className="primary" disabled={low === undefined} onClick={() => { finder.clear(); setStep('high') }}>Next</button>
          : <button className="primary" disabled={high === undefined || problem !== ''} onClick={() => onDone([low!, high!])}>Save</button>}
        <button disabled={found === undefined} onClick={again}>Try again</button>
        <button onClick={() => onDone()}>Cancel</button>
      </div>
    </div>
  )
}

/** Belongs to the profile, and is used by everything that is sung. */
export function RangeScreen({ profileId }: { profileId: string }) {
  const [measuring, setMeasuring] = useState(false)
  const [range, setRange] = useState<VoiceRange>()
  const [error, setError] = useState('')
  useEffect(() => {
    repository.preference<VoiceRange>(profileId, 'voiceRange', USUAL_RANGE).then(setRange, (e: unknown) => setError(errorText(e)))
  }, [profileId])
  if (error) return <p role="alert" className="error">{error}</p>
  if (!range) return <p>Loading…</p>
  const onChange = (next: VoiceRange) => {
    setRange(next)
    repository.savePreference(profileId, 'voiceRange', next).catch((e: unknown) => setError(errorText(e)))
  }
  const problem = problemOf(range)
  const select = (label: string, index: 0 | 1) => (
    <label>{label}{' '}
      <select value={range[index]} onChange={(e) => onChange(index === 0 ? [Number(e.target.value), range[1]] : [range[0], Number(e.target.value)])}>
        {NOTES.map((n) => <option key={n} value={n}>{sungName(n)}</option>)}
      </select>
    </label>
  )
  return (
    <section>
      <h2>Your range</h2>
      {measuring ? <Measure onDone={(next) => { if (next) onChange(next); setMeasuring(false) }} /> : (
        <>
          <p>Exercises only use notes that you can sing comfortably. Middle C is C4.</p>
          <div className="row">{select('Lowest note', 0)}{select('Highest note', 1)}</div>
          {problem && <p role="alert">{problem}</p>}
          <button className="primary" onClick={() => setMeasuring(true)}>Find it by singing</button>
        </>
      )}
    </section>
  )
}
