import { useState, type KeyboardEvent } from 'react'
import { keyFifths, type CustomPattern } from '../../core/technique/customPattern'
import { degreeLabel, gridNotes, keyLabel, lengthsFor, NOTE_LENGTHS, placeNote, timedNotes } from '../../core/technique/noteGrid'
import type { Finger, Hand } from '../../core/technique/piano'
import { columnsOf, stepsIn } from '../../core/technique/beatGrid'
import { audio, stopAudio } from '../../ui/services'
import { rootName } from '../../core/technique/pianoScales'
import { COMMON_ROOTS } from '../../core/theory/notes'
import { GridHead } from './GridHead'

interface Props {
  draft: CustomPattern
  onChange: (next: CustomPattern) => void
  /** Changes how the beats are divided, which can take notes away */
  onGrid: (beat: number, steps: number) => void
  onKey: (e: KeyboardEvent<HTMLElement>, row: number, step: number) => void
}

/** The rows shown at first; more appear as needed */
const ROWS = { piano: [48, 72], voice: [-5, 12] } as const
const LIMITS = { piano: [21, 108], voice: [-12, 24] } as const
const OCTAVE = 12
const isBlack = (row: number) => [1, 3, 6, 8, 10].includes(((row % 12) + 12) % 12)
/** Where the key note sounds while a pattern for a voice is written */
const VOICE_ROOT = 57

/** Where the notes of a piano or voice pattern are put, with a row for each half step */
export function NoteGrid({ draft, onChange, onGrid, onKey }: Props) {
  const piano = draft.instrument === 'piano'
  const kind = piano ? 'piano' : 'voice'
  const [hand, setHand] = useState<Hand>('R')
  const [chosen, setLength] = useState('4')
  const [finger, setFinger] = useState<Finger>()
  const [[low, high], setRange] = useState<readonly [number, number]>(ROWS[kind])
  const beats = draft.bars * draft.beatsPerBar
  const lengths = lengthsFor(...Array.from({ length: beats }, (_, beat) => stepsIn(draft, beat)))
  // A coarser grid may no longer have the chosen length.
  const length = lengths.some((l) => l.id === chosen) ? chosen : lengths.at(-1)!.id
  const fifths = piano ? keyFifths(draft) : 0
  const notes = gridNotes(draft)
  const [bottom, top] = [Math.min(low, ...notes.map((n) => n.row)), Math.max(high, ...notes.map((n) => n.row))]
  const rows = Array.from({ length: top - bottom + 1 }, (_, i) => top - i)
  const steps = columnsOf(draft, beats)
  const label = (row: number) => (piano ? keyLabel(row, fifths) : degreeLabel(row))
  const timed = timedNotes(draft)
  const place = (row: number, step: number) => {
    const next = placeNote(draft, { row, step, hand: piano ? hand : 'R', length, ...(piano && finger && { finger }) })
    onChange(next)
    if (!next.cells[`${row}/${step}`]) return
    stopAudio()
    audio().play([{ beat: 0, duration: 1, midi: piano ? row : VOICE_ROOT + row }], 120).catch(console.error)
  }
  return (
    <>
      <p className="hint">{piano ? 'Choose a hand, a length and if you like a finger, then press where the note begins. Press again to take it away. Notes that begin together in one hand are a chord. '
        : 'Choose a length, then press where the note begins. Press again to take it away. 1 is the key note, 8 is an octave higher, and the app moves the pattern to fit your range. Leave a gap to breathe. '}
        A note ends at the latest when {piano ? 'the same hand plays again or the bar ends' : 'the next one begins'}. Arrow keys move between steps.</p>
      <div className="fields">
        {piano && <label>Key
          <select aria-label="Key" value={draft.root ?? 'C'} onChange={(e) => onChange({ ...draft, root: e.target.value })}>
            {COMMON_ROOTS.map((root) => <option key={root} value={root}>{rootName(root, draft.minor ?? false)}</option>)}
          </select>
        </label>}
        <label>{piano ? 'Major or minor' : 'Chord before each round'}
          <select aria-label={piano ? 'Major or minor' : 'Chord before each round'} value={draft.minor ? 'minor' : 'major'} onChange={(e) => onChange({ ...draft, minor: e.target.value === 'minor' })}>
            <option value="major">Major</option><option value="minor">Minor</option>
          </select>
        </label>
        {piano && <label>Hand
          <select aria-label="Hand" value={hand} onChange={(e) => setHand(e.target.value as Hand)}><option value="R">Right</option><option value="L">Left</option></select>
        </label>}
        <label>Length
          <select aria-label="Length" value={length} onChange={(e) => setLength(e.target.value)}>
            {lengths.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        {piano && <label>Finger
          <select aria-label="Finger" value={finger ?? ''} onChange={(e) => setFinger(e.target.value ? Number(e.target.value) as Finger : undefined)}>
            <option value="">None</option>{[1, 2, 3, 4, 5].map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>}
      </div>
      <button disabled={top >= LIMITS[kind][1]} onClick={() => setRange([low, Math.min(LIMITS[kind][1], top + OCTAVE)])}>Show higher notes</button>
      <div className="scroll">
        <div className="grid-editor note-grid" style={{ gridTemplateColumns: `4rem repeat(${steps.length}, 34px)` }}>
          <GridHead draft={draft} onChange={onGrid} />
          {rows.map((row, index) => [
            <span key={row} className="string-name">{label(row)}</span>,
            ...steps.map(({ step, beat: inBeats, inBeat }) => {
              const beat = inBeats + inBeat / stepsIn(draft, inBeats)
              const sounding = timed.find((n) => n.row === row && n.beat <= beat + 1e-6 && beat < n.beat + n.duration - 1e-6)
              const starts = sounding?.step === step
              const what = !starts ? 'nothing' : [
                piano && (sounding.hand === 'R' ? 'right hand' : 'left hand'), NOTE_LENGTHS.find((l) => l.id === sounding.length)!.name.toLowerCase(), sounding.finger && `finger ${sounding.finger}`,
              ].filter(Boolean).join(', ')
              return <button key={`${row}/${step}`} data-cell={`${index}/${step}`} aria-label={`${label(row)}, step ${step + 1}: ${what}`}
                className={['drum-step', sounding && (starts ? 'on' : 'held'), sounding?.hand === 'L' && 'left-hand', isBlack(row) && 'dark',
                  inBeat === 0 && inBeats % draft.beatsPerBar === 0 && 'bar-start'].filter(Boolean).join(' ')}
                onClick={() => place(row, step)} onKeyDown={(e) => onKey(e, index, step)}>{starts ? sounding.finger ?? '●' : ''}</button>
            }),
          ])}
        </div>
      </div>
      <button disabled={bottom <= LIMITS[kind][0]} onClick={() => setRange([Math.max(LIMITS[kind][0], bottom - OCTAVE), high])}>Show lower notes</button>
    </>
  )
}
