import { COMMON_CHANGES, parseChordChangeId } from '../../core/technique/chordChanges'
import { parseShapeId, shapeSymbol } from '../../core/theory/chordShapes'

const SINGLE = ['E:min:open', 'A:min:open', 'G:maj:open', 'C:maj:open', 'D:maj:open', 'E:7:open', 'E:m7:open']
const CHANGES = COMMON_CHANGES.patterns.map((p) => parseChordChangeId(p.id)!.chords)
const chordsLabel = (chords: readonly string[]) =>
  chords.map((c) => { const shape = parseShapeId(c); return shape ? shapeSymbol(shape) : '?' }).join(' – ')

interface Props {
  name: string
  value: readonly string[]
  onChange: (chords: string[]) => void
  /** The chords last chosen for chord changes */
  ownChords: readonly string[]
  /** What to call playing without a chord, if that is possible */
  none?: string
  /** Leaves out chords that cannot be used */
  fits?: (chords: readonly string[]) => boolean
}

/** One chord or a few in a row, to strum or pick on. */
export function ChordsSelect({ name, value, onChange, ownChords, none, fits = () => true }: Props) {
  const lists = [...CHANGES, ...[ownChords, value].filter((c) => c.length > 1)].filter(fits)
  const progressions = lists.filter((c, i) => lists.findIndex((o) => o.join() === c.join()) === i)
  return (
    <label>Chords
      <select aria-label={name} value={value.join()} onChange={(e) => onChange(e.target.value ? e.target.value.split(',') : [])}>
        {none !== undefined && <option value="">{none}</option>}
        <optgroup label="One chord">{SINGLE.filter((c) => fits([c])).map((c) => <option key={c} value={c}>{chordsLabel([c])}</option>)}</optgroup>
        <optgroup label="Chord changes">
          {progressions.map((c) => <option key={c.join()} value={c.join()}>{chordsLabel(c)}</option>)}
        </optgroup>
      </select>
    </label>
  )
}
