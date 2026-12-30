import { useState, type ReactNode } from 'react'
import {
  hasSevenNotes, positionNames, rootIndex, scalePatternId, SEQUENCES, SUBDIVISIONS, SYSTEMS, type ScaleSpec,
} from '../../core/technique/scalePatterns'
import { COMMON_ROOTS } from '../../core/theory/notes'
import { SCALES } from '../../core/theory/scales'
import { HelpButton } from '../help/Help'

interface Props {
  start: ScaleSpec
  onOpen: (id: string, spec: ScaleSpec) => void
}

export const FIRST_SCALE: ScaleSpec = {
  system: 'caged', position: 0, root: 'A', scale: 'minorPentatonic', sequence: 'straight', perBeat: 2, articulation: 'picked',
  start: 'lowest',
}

export function ScalePicker({ start, onOpen }: Props) {
  const [spec, setSpec] = useState(start)
  const seven = hasSevenNotes(spec.scale)
  const change = (part: Partial<ScaleSpec>) => {
    const next = { ...spec, ...part }
    if (!hasSevenNotes(next.scale)) {
      next.system = 'caged'
      if (next.sequence === 'thirds') next.sequence = 'straight'
    }
    if (next.system !== spec.system) next.position = 0
    setSpec(next)
  }
  const select = <T extends string | number>(
    label: string, value: T, options: readonly { id: T; name: string }[], set: (id: T) => void, help?: ReactNode,
  ) => (
    <div className="field"><label>{label}
      <select aria-label={label} value={value} onChange={(e) => set(options.find((o) => String(o.id) === e.target.value)!.id)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>{help}</div>
  )
  return (
    <>
      <div className="fields">
        {select('Key', spec.root, COMMON_ROOTS.map((r) => ({ id: r as string, name: r })), (root) => change({ root }))}
        {select('Scale', spec.scale, SCALES, (scale) => change({ scale }),
          <HelpButton kind="scale" id={spec.scale} />)}
        {select('Fingering', spec.system, seven ? SYSTEMS : SYSTEMS.slice(0, 1), (system) => change({ system }),
          <HelpButton kind="fingering" id={spec.system} />)}
        {select('Position', spec.position,
          positionNames(spec.system, spec.scale).map((name, id) => ({ id, name })), (position) => change({ position }))}
        {select('Start on', spec.start, [
          { id: 'lowest' as const, name: 'Lowest note' }, { id: 'root' as const, name: 'Root note' },
        ], (start) => change({ start }))}
        {select('Order', spec.sequence, seven ? SEQUENCES : SEQUENCES.filter((s) => s.id !== 'thirds'), (sequence) => change({ sequence }))}
        {select('Rhythm', spec.perBeat, SUBDIVISIONS, (perBeat) => change({ perBeat }))}
        {select('Playing style', spec.articulation, [
          { id: 'picked' as const, name: spec.instrument ? 'Index and middle finger' : 'Alternate picking' }, { id: 'legato' as const, name: 'Hammer-ons and pull-offs' },
        ], (articulation) => change({ articulation }))}
      </div>
      {spec.start === 'root' && (
        <p className="hint">{rootIndex(spec) === 0
          ? 'The lowest note of this shape is already the root.'
          : 'Goes up from the lowest root, down to the lowest note, then back up to the root.'}</p>
      )}
      {!seven && <p className="hint">Three notes per string, seven positions and thirds need a seven-note scale.</p>}
      <button className="primary" onClick={() => onOpen(scalePatternId(spec), spec)}>Practice this scale</button>
    </>
  )
}
