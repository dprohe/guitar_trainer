import { MAJOR_SEMITONES, noteName, type Note } from '../theory/notes'
import { stepAt, stepsBefore, stepsIn, timeOf } from './beatGrid'
import type { CustomPattern } from './customPattern'
import { fifthsOf, LENGTHS, type Finger, type Hand, type KeyNote } from './piano'

/**
 * Patterns for piano and voice are written on a grid with a row for each half step. A cell is where a note begins, "row/step" to
 * "hand:length:finger", such as "R:8:3". The row is a key of the piano, or half steps above the key note for a voice.
 */
export interface GridNote { row: number; step: number; hand: Hand; length: string; finger?: Finger }
export const NOTE_LENGTHS: readonly { id: string; name: string }[] = [
  { id: '1', name: 'Whole note' }, { id: '2.', name: 'Dotted half note' }, { id: '2', name: 'Half note' }, { id: '4.', name: 'Dotted quarter note' },
  { id: '4', name: 'Quarter note' }, { id: '4t', name: 'Two thirds of a beat' }, { id: '8.', name: 'Dotted eighth note' }, { id: '8', name: 'Eighth note' },
  { id: '8t', name: 'Triplet note' }, { id: '16', name: 'Sixteenth note' },
]
const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6
/** Those that end on a line of any of these grids, from long to short */
export const lengthsFor = (...grids: number[]) => NOTE_LENGTHS.filter((l) => grids.some((steps) => whole(LENGTHS[l.id]! * steps)))

const isPiano = (c: CustomPattern) => c.instrument === 'piano'
const totalSteps = (c: CustomPattern) => stepsBefore(c, c.bars * c.beatsPerBar)

export function gridNotes(c: CustomPattern): GridNote[] {
  return Object.entries(c.cells).flatMap(([key, text]) => {
    const [row, step] = key.split('/').map(Number) as [number, number]
    const [hand, length, finger] = text.split(':')
    if (step >= totalSteps(c) || LENGTHS[length!] === undefined) return []
    return [{ row, step, hand: hand === 'L' ? 'L' as const : 'R' as const, length: length!, ...(finger && { finger: Number(finger) as Finger }) }]
  }).sort((a, b) => a.step - b.step || a.row - b.row)
}

/** Every note with the time it really lasts, in beats: until the same hand plays again at the latest, and on paper also until the bar ends */
export function timedNotes(c: CustomPattern): (GridNote & { beat: number; duration: number })[] {
  const notes = gridNotes(c)
  const lengths = NOTE_LENGTHS.map((l) => LENGTHS[l.id]!)
  return notes.map((n) => {
    const beat = timeOf(c, n.step)
    const steps = stepsIn(c, Math.floor(beat + 1e-6))
    const next = notes.find((o) => o.hand === n.hand && o.step > n.step)?.step ?? totalSteps(c)
    const limits = [timeOf(c, next) - beat, LENGTHS[notes.find((o) => o.hand === n.hand && o.step === n.step)!.length]!]
    if (isPiano(c)) {
      limits.push((Math.floor(beat / c.beatsPerBar + 1e-6) + 1) * c.beatsPerBar - beat)
      // A triplet cannot be written across a beat.
      if (steps === 3 && !whole(beat)) limits.push(Math.ceil(beat) - beat)
    }
    const most = Math.min(...limits)
    return { ...n, beat, duration: lengths.find((l) => l <= most + 1e-6 && stepAt(c, beat + l) !== undefined) ?? 1 / steps }
  })
}

/** Puts a note on the grid, changes the one that begins there, or takes it away if it is already like this. */
export function placeNote(c: CustomPattern, note: GridNote): CustomPattern {
  const key = `${note.row}/${note.step}`
  const text = [note.hand, note.length, note.finger ?? ''].join(':')
  const cells = { ...c.cells }
  if (cells[key] === text) {
    delete cells[key]
    return { ...c, cells }
  }
  for (const other of gridNotes(c)) {
    if (other.step !== note.step || other.row === note.row) continue
    const at = `${other.row}/${other.step}`
    // A voice sings one note at a time. The notes of a chord in one hand last equally long.
    if (!isPiano(c)) delete cells[at]
    else if (other.hand === note.hand) cells[at] = [other.hand, note.length, other.finger ?? ''].join(':')
  }
  return { ...c, cells: { ...cells, [key]: text } }
}

/** The name that a key of the piano has in a key signature: the one closest to it on the circle of fifths, and the sharp one in a tie */
export function spellKey(midi: number, fifths: number): Note {
  const found = MAJOR_SEMITONES.flatMap((semitones, letter) => [-2, -1, 0, 1, 2].flatMap((accidental): Note[] =>
    ((midi - semitones - accidental) % 12 === 0 ? [{ letter, accidental, octave: (midi - semitones - accidental) / 12 - 1 }] : [])))
  // The notes of a major key lie from one step before it to five steps after it.
  const away = (n: Note) => Math.abs(fifthsOf(n) - (fifths + 2))
  return found.sort((a, b) => away(a) - away(b) || fifthsOf(b) - fifthsOf(a))[0]!
}
export const keyLabel = (midi: number, fifths: number) => noteName(spellKey(midi, fifths))
export const pianoNotes = (c: CustomPattern, fifths: number): KeyNote[] => timedNotes(c).map(({ row, beat, duration, hand, finger }) => ({
  beat, duration, hand, note: spellKey(row, fifths), ...(finger && { finger }),
}))

const DEGREES = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7']
/** A row for a voice, counted like the steps of a scale: 1 is the key note and 8 the one an octave higher */
export function degreeLabel(row: number): string {
  const octave = Math.floor(row / 12)
  const name = DEGREES[row - 12 * octave]!
  if (octave === 0) return name
  if (octave > 0) return name.replace(/\d/, (d) => String(Number(d) + 7 * octave))
  return `low ${name}`
}
