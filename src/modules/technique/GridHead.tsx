import { columnsOf, stepsIn } from '../../core/technique/beatGrid'
import type { CustomPattern } from '../../core/technique/customPattern'
import { SUBDIVISIONS } from '../../core/technique/scalePatterns'

/** The top rows of a grid: how each beat is divided, and its number */
export function GridHead({ draft, onChange }: { draft: CustomPattern; onChange: (beat: number, steps: number) => void }) {
  const beats = Array.from({ length: draft.bars * draft.beatsPerBar }, (_, beat) => beat)
  const name = (beat: number) => `Grid of bar ${Math.floor(beat / draft.beatsPerBar) + 1}, beat ${beat % draft.beatsPerBar + 1}`
  return (
    <>
      <span className="string-name">Steps</span>
      {beats.map((beat) => (
        <select key={beat} className={`beat-steps ${beat % draft.beatsPerBar === 0 ? 'bar-start' : ''}`} style={{ gridColumn: `span ${stepsIn(draft, beat)}` }}
          aria-label={name(beat)} title={`${name(beat)}: ${SUBDIVISIONS.find((s) => s.id === stepsIn(draft, beat))?.name.toLowerCase()}`}
          value={stepsIn(draft, beat)} onChange={(e) => onChange(beat, Number(e.target.value))}>
          {SUBDIVISIONS.map((s) => <option key={s.id} value={s.id} label={String(s.id)}>{s.id}</option>)}
        </select>
      ))}
      <span className="string-name" />
      {columnsOf(draft, beats.length).map(({ step, beat, inBeat }) => <span key={step} className="fret-number">{inBeat === 0 ? beat % draft.beatsPerBar + 1 : '·'}</span>)}
    </>
  )
}
