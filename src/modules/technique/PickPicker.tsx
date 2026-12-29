import { useState } from 'react'
import { canPick, findPicking, parsePickId, PICK_BARS, pickId, PICKINGS, pickPattern, type PickSpec } from '../../core/technique/fingerpicking'
import { canSwing } from '../../core/technique/strumming'
import { HelpButton } from '../help/Help'
import { ChordsSelect } from './ChordsSelect'
import { TabView } from './TabView'

const [FIRST] = PICKINGS.filter((p) => p.id === 'up')
export const FIRST_PICK: PickSpec = {
  steps: FIRST!.steps, beatsPerBar: FIRST!.beatsPerBar, perBeat: FIRST!.perBeat, swing: false, chords: ['C:maj:open', 'A:min:open'], barsEach: 1,
}
const stopped = () => null

interface Props {
  start: PickSpec
  /** The chords last chosen for chord changes */
  ownChords: readonly string[]
  onOpen: (id: string, choice: PickSpec) => void
}

export function PickPicker({ start, ownChords, onOpen }: Props) {
  // What was saved may come from another version of the app.
  const [choice, setChoice] = useState(() => (parsePickId(pickId(start)) ? start : FIRST_PICK))
  const change = (part: Partial<PickSpec>) => setChoice({ ...choice, ...part })
  const current = findPicking(choice)!
  const preview = pickPattern({ ...choice, chords: choice.chords.slice(0, 1) })
  return (
    <>
      <div className="fields">
        <div className="field"><label>Picking pattern
          <select value={current.id} onChange={(e) => {
            const { steps, beatsPerBar, perBeat } = PICKINGS.find((p) => p.id === e.target.value)!
            change({ steps, beatsPerBar, perBeat })
          }}>
            {PICKINGS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label><HelpButton kind="picking" id={current.id} /></div>
        <ChordsSelect name="Picking chords" value={choice.chords} onChange={(chords) => change({ chords })} ownChords={ownChords}
          fits={(chords) => canPick(chords, choice)} />
        {choice.chords.length > 1 && (
          <label>Bars on each chord
            <select aria-label="Picking bars on each chord" value={choice.barsEach} onChange={(e) => change({ barsEach: Number(e.target.value) })}>
              {PICK_BARS.map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>
      {canSwing(choice.perBeat) && (
        <label className="line"><input type="checkbox" checked={choice.swing} onChange={(e) => change({ swing: e.target.checked })} /> Swing</label>
      )}
      <TabView pattern={preview} position={stopped} />
      <p className="hint">p is the thumb, i the index finger, m the middle finger and a the ring finger. Hold the chord and let the strings ring.</p>
      <div className="row">
        <button className="primary" onClick={() => onOpen(pickId(choice), choice)}>Practice this pattern</button>
        <HelpButton kind="picking" />
      </div>
    </>
  )
}
