import { useState } from 'react'
import {
  CHORD_BEATS, chordChangeId, MAX_CHORDS, MIN_CHORDS, parseChordChangeId, randomChords, STRUMS, type ChordChangeSpec,
} from '../../core/technique/chordChanges'
import { CHORDS } from '../../core/theory/chords'
import { formName, FORMS, parseShapeId, shapesIn, shapeSymbol, type ChordPool, type ChordShape } from '../../core/theory/chordShapes'
import { COMMON_ROOTS } from '../../core/theory/notes'
import { Panel } from '../../ui/Panel'
import { errorText } from '../../ui/services'
import { Toggles } from '../../ui/Toggles'
import { HelpButton } from '../help/Help'
import { ChordBoxes } from './ChordBox'

export interface ChordChoice extends ChordChangeSpec, ChordPool {}

export const FIRST_CHANGES: ChordChoice = {
  chords: ['G:maj:open', 'D:maj:open', 'E:min:open', 'C:maj:open'], beats: 4, strum: 'once',
  roots: [...COMMON_ROOTS], types: ['maj', 'min'], forms: ['open', 'E', 'A'],
}

interface Props {
  start: ChordChoice
  onOpen: (id: string, choice: ChordChoice) => void
}

const label = (s: ChordShape) => `${shapeSymbol(s)} (${formName(s.form)})`

export function ChordPicker({ start, onOpen }: Props) {
  const [choice, setChoice] = useState(start)
  const [error, setError] = useState('')
  const pool = shapesIn(choice)
  const change = (part: Partial<ChordChoice>) => {
    setError('')
    setChoice({ ...choice, ...part })
  }
  const pick = (count: number) => {
    try {
      change({ chords: randomChords(pool, count, Math.random) })
    } catch (e) {
      setError(errorText(e))
    }
  }
  /** A longer list grows by random chords and keeps those already there. */
  const resize = (count: number) => {
    const chords = choice.chords.slice(0, count)
    while (chords.length < count) {
      const others = pool.filter((s) => s.id !== chords.at(-1))
      const next = others[Math.floor(Math.random() * others.length)]
      chords.push(next?.id ?? choice.chords[0]!)
    }
    change({ chords })
  }
  const id = chordChangeId(choice)
  const ready = parseChordChangeId(id)
  const select = <T extends string | number>(
    title: string, value: T, options: readonly { id: T; name: string }[], set: (value: T) => void,
  ) => (
    <label>{title}
      <select aria-label={title} value={value} onChange={(e) => set(options.find((o) => String(o.id) === e.target.value)!.id)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  )

  return (
    <>
      <Panel id="chordPool" title="Chords to choose from">
        <Toggles title="Root notes" options={COMMON_ROOTS.map((r) => ({ id: r, label: r }))} value={choice.roots}
          onChange={(roots) => change({ roots })} />
        <Toggles title="Chord types" options={CHORDS.map((c) => ({ id: c.id, label: c.name }))} value={choice.types}
          onChange={(types) => change({ types })} help={<HelpButton kind="chord" />} />
        <Toggles title="Shapes" options={FORMS.map((f) => ({ id: f.id, label: f.name }))} value={choice.forms}
          onChange={(forms) => change({ forms })} help={<HelpButton kind="shape" />} />
      </Panel>
      <div className="fields">
        {select('Number of chords', choice.chords.length,
          Array.from({ length: MAX_CHORDS - MIN_CHORDS + 1 }, (_, i) => ({ id: i + MIN_CHORDS, name: String(i + MIN_CHORDS) })), resize)}
        {select('Time on each chord', choice.beats, CHORD_BEATS, (beats) => change({ beats }))}
        {select('Strumming', choice.strum, STRUMS, (strum) => change({ strum }))}
      </div>
      <div className="fields">
        {choice.chords.map((current, i) => {
          const now = parseShapeId(current)
          // The chord in use stays in the list, even if it has been switched off since.
          const options = now && !pool.some((s) => s.id === current) ? [now, ...pool] : pool
          return (
            <label key={i}>Chord {i + 1}
              <select aria-label={`Chord ${i + 1}`} value={current}
                onChange={(e) => change({ chords: choice.chords.map((c, n) => (n === i ? e.target.value : c)) })}>
                {options.map((s) => <option key={s.id} value={s.id}>{label(s)}</option>)}
              </select>
            </label>
          )
        })}
      </div>
      {ready && <ChordBoxes shapes={ready.shapes} />}
      <div className="row">
        <button onClick={() => pick(choice.chords.length)}>Pick chords for me</button>
        <button className="primary" disabled={!ready} onClick={() => onOpen(id, choice)}>Practice these changes</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </>
  )
}
