import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { changeSteps, parseCell, type CustomPattern } from '../../core/technique/customPattern'
import { columnsOf } from '../../core/technique/beatGrid'
import { SUBDIVISIONS } from '../../core/technique/scalePatterns'
import { hasStrings, instrumentOf } from '../../core/instrument'
import { DRUM_KINDS, inKit } from '../../core/technique/drumKey'
import { useDrumKey } from '../../ui/drumKey'
import { NECKS } from '../../core/theory/fretboard'
import { useBack } from '../../ui/back'
import { DeleteButton } from '../../ui/DeleteButton'
import { errorText, repository } from '../../ui/services'
import { refit, type Take } from '../../core/technique/playIn'
import { GridHead } from './GridHead'
import { ImportBars } from './ImportBars'
import { NoteGrid } from './NoteGrid'
import { PlayIn } from './PlayIn'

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
  const steps = columnsOf(draft, draft.bars * draft.beatsPerBar)
  /** A finer or coarser grid that has no place for some notes, until the user has decided */
  const [risky, setRisky] = useState<CustomPattern>()
  const lost = risky ? Object.keys(draft.cells).length - Object.keys(risky.cells).length : 0

  const run = async (action: () => Promise<void>) => {
    try {
      await action()
      onDone()
    } catch (e) {
      setError(errorText(e))
    }
  }
  /** What was played on a kit or keyboard, and the pattern before the last time */
  const [takes, setTakes] = useState<readonly Take[]>([])
  const [undo, setUndo] = useState<{ what: 'recording' | 'copy'; draft: CustomPattern; takes: readonly Take[] }>()
  const [busy, setBusy] = useState(false)
  /** As it is now, since the notes of a chord can arrive faster than the screen is drawn */
  const current = useRef({ draft, takes })
  useEffect(() => { current.current = { draft, takes } })
  const before = useRef({ draft, takes })
  const begin = useCallback((next: 'recording' | 'listening' | false) => {
    setBusy(next !== false)
    setRisky(undefined)
    if (next === 'recording') before.current = current.current
  }, [])
  const played = (next: CustomPattern, take: Take) => {
    setUndo({ what: 'recording', ...before.current })
    setTakes([...before.current.takes.filter((t) => !take.hand || t.hand !== take.hand), take])
    change(next)
  }
  const goBack = (what: 'recording' | 'copy') => (undo?.what !== what ? undefined : () => {
    change(undo.draft)
    setTakes(undo.takes)
    setUndo(undefined)
  })
  const change = (next: CustomPattern) => {
    setError('')
    setRisky(undefined)
    setDraft(next)
  }
  const changeGrid = (next: CustomPattern) => (Object.keys(next.cells).length < Object.keys(draft.cells).length ? setRisky(next) : change(next))
  const changeOne = (beat: number, steps: number) => changeGrid(refit(draft, beat, steps, takes))
  const setCell = (key: string, text: string) => {
    const cells = { ...draft.cells, [key]: text }
    if (!text) delete cells[key]
    change({ ...draft, cells })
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
      <div className="fields" inert={busy}>
        <label>Name<input value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        {select('Bars', draft.bars, numbers(1, 8), (bars) => change({ ...draft, bars }))}
        {instrument !== 'voice' && select('Beats per bar', draft.beatsPerBar, numbers(2, 7), (beatsPerBar) => change({ ...draft, beatsPerBar }))}
        <label>Grid
          <select aria-label="Grid" value={draft.stepsPerBeat} onChange={(e) => changeGrid(changeSteps(draft, Number(e.target.value)))}>
            {SUBDIVISIONS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </div>
      {(instrument === 'drums' || instrument === 'piano') && <PlayIn draft={draft} onPlayed={played} onBusy={begin}
        onUndo={goBack('recording')} />}
      <div inert={busy}>
      <ImportBars draft={draft} onUndo={goBack('copy')} onImport={(next) => {
        setUndo({ what: 'copy', draft, takes })
        setTakes([])
        change(next)
      }} />
      <p className="hint">To divide one beat differently, such as triplets among sixteenth notes, change its number under <strong>Steps</strong>.{draft.beatSteps && ' Changing Grid sets all beats.'}</p>
      {risky && <div role="alert" className="row">
        <span>{lost === 1 ? 'One note does' : `${lost} notes do`} not fit this grid and would be removed.</span>
        <button onClick={() => change(risky)}>{lost === 1 ? 'Remove it' : 'Remove them'}</button>
        <button onClick={() => setRisky(undefined)}>Keep the grid as it was</button>
      </div>}
      {onNotes && <NoteGrid draft={draft} onChange={change} onGrid={changeOne} onKey={onKey} />}
      {!neck && !onNotes && <p className="hint">Press a step for a note (●), again for an accent (&gt;), again for a ghost note, and once more to clear it.
        Arrow keys move between steps. To see other drums here, open <strong>Drum key</strong> in Technique.</p>}
      {neck && <p className="hint">Type a fret in each box, or leave it empty. Use h7 for a hammer-on and p5 for a pull-off.
        Arrow keys move between boxes. Each note rings until the next one.</p>}
      {!onNotes && <div className="scroll">
        <div className="grid-editor" style={{ gridTemplateColumns: `${neck ? '4.5rem' : '9.5rem'} repeat(${steps.length}, 34px)` }}>
          <GridHead draft={draft} onChange={changeOne} />
          {!neck && DRUM_KINDS.filter((d) => inKit(drumKey, d.id) || Object.keys(draft.cells).some((c) => c.startsWith(`${d.id}/`))).map((drum, row) => [
            <span key={drum.id} className="string-name">{drum.name}</span>,
            ...steps.map(({ step, beat, inBeat }) => {
              const at = `${drum.id}/${step}`
              const touch = draft.cells[at] ?? ''
              return <button key={at} data-cell={`${row}/${step}`} aria-label={`${drum.name}, step ${step + 1}: ${TOUCHES[touch]}`}
                className={`drum-step ${touch ? 'on' : ''} ${inBeat === 0 && beat % draft.beatsPerBar === 0 ? 'bar-start' : ''}`}
                onClick={() => setCell(at, NEXT[touch]!)} onKeyDown={(e) => onKey(e, row, step)}>{SIGNS[touch]}</button>
            }),
          ])}
          {neck && [...neck.strings].reverse().map((string) => [
            <span key={string} className="string-name">{neck.names[string]}</span>,
            ...steps.map(({ step, beat, inBeat }) => {
              const key = `${string}/${step}`
              const text = draft.cells[key] ?? ''
              return <input key={key} data-cell={key} value={text} maxLength={3}
                className={inBeat === 0 && beat % draft.beatsPerBar === 0 ? 'bar-start' : ''}
                aria-label={`${neck.names[string]} string, step ${step + 1}`} aria-invalid={text !== '' && !parseCell(text)}
                onChange={(e) => setCell(key, e.target.value)} onKeyDown={(e) => onKey(e, string, step)} />
            }),
          ])}
        </div>
      </div>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button className="primary" onClick={() => void run(() => repository.savePattern(draft))}>Save</button>
        <button onClick={onDone}>Cancel</button>
        {!isNew && <DeleteButton note="Its recordings go too." onDelete={() => void run(() => repository.deletePattern(draft.id))} />}
      </div>
    </section>
  )
}
