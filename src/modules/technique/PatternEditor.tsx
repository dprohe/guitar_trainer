import { useState, type KeyboardEvent } from 'react'
import { changeSteps, parseCell, type CustomPattern } from '../../core/technique/customPattern'
import { SUBDIVISIONS } from '../../core/technique/scalePatterns'
import { hasStrings, instrumentOf } from '../../core/instrument'
import { DRUM_KINDS, inKit } from '../../core/technique/drumKey'
import { useDrumKey } from '../../ui/drumKey'
import { NECKS } from '../../core/theory/fretboard'
import { useBack } from '../../ui/back'
import { DeleteButton } from '../../ui/DeleteButton'
import { errorText, repository } from '../../ui/services'
import { NoteGrid } from './NoteGrid'

interface Props {
  start: CustomPattern
  isNew: boolean
  onDone: () => void
}

const MOVES: Record<string, [number, number]> = {
  ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0],
}
/** What pressing a step of a drum changes it to */
const NEXT: Record<string, string> = { '': 'x', x: 'X', X: 'g', g: '' }
const TOUCHES: Record<string, string> = { '': 'nothing', x: 'note', X: 'accent', g: 'ghost note' }
const SIGNS: Record<string, string> = { '': '', x: '●', X: '>', g: '(●)' }
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

export function PatternEditor({ start, isNew, onDone }: Props) {
  const instrument = instrumentOf(start)
  const onNotes = instrument === 'piano' || instrument === 'voice'
  const neck = hasStrings(instrument) ? NECKS[instrument] : undefined
  const { key: drumKey } = useDrumKey()
  const [draft, setDraft] = useState(start)
  const [error, setError] = useState('')
  useBack(onDone)
  const steps = numbers(0, draft.bars * draft.beatsPerBar * draft.stepsPerBeat - 1)

  const run = async (action: () => Promise<void>) => {
    try {
      await action()
      onDone()
    } catch (e) {
      setError(errorText(e))
    }
  }
  const setCell = (key: string, text: string) => {
    const cells = { ...draft.cells, [key]: text }
    if (!text) delete cells[key]
    setDraft({ ...draft, cells })
  }
  const onKey = (e: KeyboardEvent<HTMLElement>, row: number, step: number) => {
    const move = MOVES[e.key]
    if (!move) return
    e.preventDefault()
    const target = e.currentTarget.closest('.grid-editor')!
      .querySelector<HTMLElement>(`[data-cell="${row + move[0]}/${step + move[1]}"]`)
    target?.focus()
    if (target instanceof HTMLInputElement) target.select()
  }
  const select = (label: string, value: number, options: number[], set: (n: number) => void) => (
    <label>{label}
      <select aria-label={label} value={value} onChange={(e) => set(Number(e.target.value))}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  )

  return (
    <section onChange={() => setError('')}>
      <h2>{isNew ? 'New pattern' : 'Edit pattern'}</h2>
      <div className="fields">
        <label>Name<input value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        {select('Bars', draft.bars, numbers(1, 8), (bars) => setDraft({ ...draft, bars }))}
        {instrument !== 'voice' && select('Beats per bar', draft.beatsPerBar, numbers(2, 7), (beatsPerBar) => setDraft({ ...draft, beatsPerBar }))}
        <label>Grid
          <select aria-label="Grid" value={draft.stepsPerBeat} onChange={(e) => setDraft(changeSteps(draft, Number(e.target.value)))}>
            {SUBDIVISIONS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </div>
      {onNotes && <NoteGrid draft={draft} onChange={(next) => { setError(''); setDraft(next) }} onKey={onKey} />}
      {!neck && !onNotes && <p className="hint">Press a step for a note (●), again for an accent (&gt;), again for a ghost note, and once more to clear it.
        Arrow keys move between steps. To see other drums here, open <strong>Drum key</strong> in Technique.</p>}
      {neck && <p className="hint">Type a fret in each box, or leave it empty. Use h7 for a hammer-on and p5 for a pull-off.
        Arrow keys move between boxes. Each note rings until the next one. A coarser grid drops notes that no longer fit.</p>}
      {!onNotes && <div className="scroll">
        <div className="grid-editor" style={{ gridTemplateColumns: `${neck ? '4.5rem' : '9.5rem'} repeat(${steps.length}, 34px)` }}>
          <span className="string-name" />
          {steps.map((s) => <span key={s} className="fret-number">
            {s % draft.stepsPerBeat === 0 ? (s / draft.stepsPerBeat) % draft.beatsPerBar + 1 : '·'}</span>)}
          {!neck && DRUM_KINDS.filter((d) => inKit(drumKey, d.id) || Object.keys(draft.cells).some((c) => c.startsWith(`${d.id}/`))).map((drum, row) => [
            <span key={drum.id} className="string-name">{drum.name}</span>,
            ...steps.map((step) => {
              const at = `${drum.id}/${step}`
              const touch = draft.cells[at] ?? ''
              return <button key={at} data-cell={`${row}/${step}`} aria-label={`${drum.name}, step ${step + 1}: ${TOUCHES[touch]}`}
                className={`drum-step ${touch ? 'on' : ''} ${step % (draft.beatsPerBar * draft.stepsPerBeat) === 0 ? 'bar-start' : ''}`}
                onClick={() => { setError(''); setCell(at, NEXT[touch]!) }} onKeyDown={(e) => onKey(e, row, step)}>{SIGNS[touch]}</button>
            }),
          ])}
          {neck && [...neck.strings].reverse().map((string) => [
            <span key={string} className="string-name">{neck.names[string]}</span>,
            ...steps.map((step) => {
              const key = `${string}/${step}`
              const text = draft.cells[key] ?? ''
              return <input key={key} data-cell={key} value={text} maxLength={3}
                className={step % (draft.beatsPerBar * draft.stepsPerBeat) === 0 ? 'bar-start' : ''}
                aria-label={`${neck.names[string]} string, step ${step + 1}`} aria-invalid={text !== '' && !parseCell(text)}
                onChange={(e) => setCell(key, e.target.value)} onKeyDown={(e) => onKey(e, string, step)} />
            }),
          ])}
        </div>
      </div>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button className="primary" onClick={() => void run(() => repository.savePattern(draft))}>Save</button>
        <button onClick={onDone}>Cancel</button>
        {!isNew && <DeleteButton note="Its recordings go too." onDelete={() => void run(() => repository.deletePattern(draft.id))} />}
      </div>
    </section>
  )
}
