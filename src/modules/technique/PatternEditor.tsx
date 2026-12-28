import { useState, type KeyboardEvent } from 'react'
import { changeSteps, parseCell, type CustomPattern } from '../../core/technique/customPattern'
import { SUBDIVISIONS } from '../../core/technique/scalePatterns'
import { STRING_NAMES, STRINGS } from '../../core/theory/fretboard'
import { useBack } from '../../ui/back'
import { errorText, repository } from '../../ui/services'

interface Props {
  start: CustomPattern
  isNew: boolean
  onDone: () => void
}

export const emptyPattern = (): CustomPattern => ({
  id: crypto.randomUUID(), name: '', beatsPerBar: 4, bars: 1, stepsPerBeat: 2, cells: {}, updatedAt: 0,
})

const MOVES: Record<string, [number, number]> = {
  ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0],
}
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

export function PatternEditor({ start, isNew, onDone }: Props) {
  const [draft, setDraft] = useState(start)
  const [confirming, setConfirming] = useState(false)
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
  const onKey = (e: KeyboardEvent<HTMLInputElement>, string: number, step: number) => {
    const move = MOVES[e.key]
    if (!move) return
    e.preventDefault()
    const target = e.currentTarget.closest('.grid-editor')!
      .querySelector<HTMLInputElement>(`[data-cell="${string + move[0]}/${step + move[1]}"]`)
    target?.focus()
    target?.select()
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
        {select('Beats per bar', draft.beatsPerBar, numbers(2, 7), (beatsPerBar) => setDraft({ ...draft, beatsPerBar }))}
        <label>Grid
          <select aria-label="Grid" value={draft.stepsPerBeat} onChange={(e) => setDraft(changeSteps(draft, Number(e.target.value)))}>
            {SUBDIVISIONS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </div>
      <p className="hint">Type a fret in each box, or leave it empty. Use h7 for a hammer-on and p5 for a pull-off.
        Arrow keys move between boxes. Each note rings until the next one. A coarser grid drops notes that no longer fit.</p>
      <div className="scroll">
        <div className="grid-editor" style={{ gridTemplateColumns: `4.5rem repeat(${steps.length}, 34px)` }}>
          <span className="string-name" />
          {steps.map((s) => <span key={s} className="fret-number">
            {s % draft.stepsPerBeat === 0 ? (s / draft.stepsPerBeat) % draft.beatsPerBar + 1 : '·'}</span>)}
          {[...STRINGS].reverse().map((string) => [
            <span key={string} className="string-name">{STRING_NAMES[string]}</span>,
            ...steps.map((step) => {
              const key = `${string}/${step}`
              const text = draft.cells[key] ?? ''
              return <input key={key} data-cell={key} value={text} maxLength={3}
                className={step % (draft.beatsPerBar * draft.stepsPerBeat) === 0 ? 'bar-start' : ''}
                aria-label={`${STRING_NAMES[string]} string, step ${step + 1}`} aria-invalid={text !== '' && !parseCell(text)}
                onChange={(e) => setCell(key, e.target.value)} onKeyDown={(e) => onKey(e, string, step)} />
            }),
          ])}
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button className="primary" onClick={() => void run(() => repository.savePattern(draft))}>Save</button>
        <button onClick={onDone}>Cancel</button>
        {!isNew && (confirming
          ? <button className="danger" onClick={() => void run(() => repository.deletePattern(draft.id))}>Really delete</button>
          : <button onClick={() => setConfirming(true)}>Delete</button>)}
      </div>
    </section>
  )
}
