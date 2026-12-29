import { useState } from 'react'
import { COMMON_CHANGES, parseChordChangeId } from '../../core/technique/chordChanges'
import {
  barsOf, canSwing, findStrum, reshape, STRUM_BARS, STRUM_BEATS, STRUM_NOTES, strumId, STRUMS_READY,
  type SavedStrum, type StrumSpec, type Strumming,
} from '../../core/technique/strumming'
import { parseShapeId, shapeSymbol } from '../../core/theory/chordShapes'
import { errorText, repository } from '../../ui/services'
import { StrumGrid } from './StrumGrid'

export const FIRST_STRUM: StrumSpec = {
  ...only(STRUMS_READY.find((s) => s.id === 'folk')!), chords: ['G:maj:open', 'D:maj:open', 'E:min:open', 'C:maj:open'], barsEach: 1,
}
function only({ steps, beatsPerBar, perBeat, swing }: Strumming): Strumming {
  return { steps, beatsPerBar, perBeat, swing }
}

const SINGLE = ['E:min:open', 'A:min:open', 'G:maj:open', 'C:maj:open', 'D:maj:open', 'E:7:open', 'E:m7:open']
const CHANGES = COMMON_CHANGES.patterns.map((p) => parseChordChangeId(p.id)!.chords)
const chordsLabel = (chords: readonly string[]) =>
  chords.map((c) => { const shape = parseShapeId(c); return shape ? shapeSymbol(shape) : '?' }).join(' – ')

interface Props {
  start: StrumSpec
  saved: readonly SavedStrum[]
  /** The chords last chosen for chord changes */
  ownChords: readonly string[]
  onOpen: (id: string, choice: StrumSpec) => void
}

export function StrumPicker({ start, saved: savedAtFirst, ownChords, onOpen }: Props) {
  const [choice, setChoice] = useState(start)
  const [saved, setSaved] = useState(savedAtFirst)
  const [name, setName] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const change = (part: Partial<StrumSpec>) => {
    setError('')
    setConfirming(false)
    setChoice({ ...choice, ...part })
  }
  const ready = findStrum(STRUMS_READY, choice)
  const own = findStrum(saved, choice)
  const run = (action: Promise<void>) => {
    action.then(() => repository.strums()).then((next) => { setSaved(next); setName(''); setConfirming(false) },
      (e: unknown) => setError(errorText(e)))
  }
  const numbers = Array.from({ length: STRUM_BEATS.max - STRUM_BEATS.min + 1 }, (_, i) => STRUM_BEATS.min + i)
  const lists = [...CHANGES, ...[ownChords, choice.chords].filter((c) => c.length > 1)]
  const progressions = lists.filter((c, i) => lists.findIndex((o) => o.join() === c.join()) === i)
  const empty = !/[^.]/.test(choice.steps)
  return (
    <>
      <div className="fields">
        <label>Strum
          <select aria-label="Strum" value={ready?.id ?? own?.id ?? ''} onChange={(e) => {
            const next = [...STRUMS_READY, ...saved].find((s) => s.id === e.target.value)
            if (next) change(only(next))
          }}>
            {!ready && !own && <option value="">Not saved</option>}
            <optgroup label="Ready-made">{STRUMS_READY.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
            {saved.length > 0 && <optgroup label="Your own">{saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
          </select>
        </label>
        <label>Chords
          <select aria-label="Strum chords" value={choice.chords.join()} onChange={(e) => change({ chords: e.target.value ? e.target.value.split(',') : [] })}>
            <option value="">Muted strings, rhythm only</option>
            <optgroup label="One chord">{SINGLE.map((c) => <option key={c} value={c}>{chordsLabel([c])}</option>)}</optgroup>
            <optgroup label="Chord changes">
              {progressions.map((c) => <option key={c.join()} value={c.join()}>{chordsLabel(c)}</option>)}
            </optgroup>
          </select>
        </label>
        {choice.chords.length > 1 && (
          <label>Bars on each chord
            <select aria-label="Bars on each chord" value={choice.barsEach} onChange={(e) => change({ barsEach: Number(e.target.value) })}>
              {STRUM_BARS.map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
        )}
        <label>Rhythm
          <select aria-label="Strum rhythm" value={choice.perBeat} onChange={(e) => change(reshape(choice, { perBeat: Number(e.target.value) }))}>
            {STRUM_NOTES.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </label>
        <label>Beats per bar
          <select aria-label="Strum beats per bar" value={choice.beatsPerBar} onChange={(e) => change(reshape(choice, { beatsPerBar: Number(e.target.value) }))}>
            {numbers.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>Length in bars
          <select aria-label="Strum length in bars" value={barsOf(choice)} onChange={(e) => change(reshape(choice, { bars: Number(e.target.value) }))}>
            {STRUM_BARS.map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
      </div>
      {canSwing(choice.perBeat) && (
        <label className="line"><input type="checkbox" checked={choice.swing} onChange={(e) => change({ swing: e.target.checked })} /> Swing</label>
      )}
      <StrumGrid strumming={choice} onChange={(steps) => change({ steps })} />
      <p className="hint">Press a box for down, up, muted or nothing, and &gt; below it for an accent.</p>
      <div className="row">
        <button className="primary" disabled={empty} onClick={() => onOpen(strumId(choice), choice)}>Practice this strum</button>
        <button disabled={empty} onClick={() => change({ steps: '.'.repeat(choice.steps.length) })}>Clear</button>
        {own && !ready && (confirming
          ? <button className="danger" onClick={() => run(repository.deleteStrum(own.id))}>Really delete</button>
          : <button onClick={() => setConfirming(true)}>Delete “{own.name}”</button>)}
      </div>
      {!ready && !own && !empty && (
        <form className="row" onSubmit={(e) => {
          e.preventDefault()
          run(repository.saveStrum({ ...only(choice), id: crypto.randomUUID(), name, updatedAt: 0 }))
        }}>
          <input aria-label="Name for this strum" placeholder="Name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit">Save as your own</button>
        </form>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </>
  )
}
