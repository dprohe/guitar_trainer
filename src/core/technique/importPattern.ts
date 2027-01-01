import { NECKS } from '../theory/fretboard'
import { COMMON_ROOTS, parseNote } from '../theory/notes'
import { hasStrings, instrumentOf } from '../instrument'
import { MIDI_DRUMS } from '../listen/songNotes'
import { stepAt, type BeatGrid } from './beatGrid'
import type { CustomPattern } from './customPattern'
import { NOTE_LENGTHS } from './noteGrid'
import { fifthsOf, LENGTHS, type Hand } from './piano'
import { rootName } from './pianoScales'

/** A note as it is written in a file, in quarter notes from the start of the chosen bars */
export interface WrittenNote {
  beat: number
  duration: number
  midi: number
  /** Counted from the thinnest string */
  string?: number
  fret?: number
  slur?: 'h' | 'p'
  hand?: Hand
  ghost?: boolean
  accent?: boolean
}
export interface WrittenBars {
  name: string
  bars: number
  /** In quarter notes */
  beatsPerBar: number
  /** Sharps in the key signature; flats are negative */
  fifths: number
  minor: boolean
  notes: readonly WrittenNote[]
}
export interface Imported {
  pattern: CustomPattern
  /** Notes that moved to the nearest step, because the grid has none where they are written */
  moved: number
  /** Notes that this instrument or the editor has no place for */
  left: number
}

export const MAX_BARS = 8
const STEPS = [1, 2, 3, 4]
const CLOSE = 0.01
const MAX_FRET = 24
/** Lowest row that a melody is put on, in half steps below the key note */
const LOWEST = -5
const offGrid = (time: number, steps: number) => Math.abs(time * steps - Math.round(time * steps)) / steps

/** The coarsest grid for each beat that has a step for all of its notes, or else the one that comes closest */
function gridFor(notes: readonly WrittenNote[], beats: number, withEnds: boolean): BeatGrid {
  const own: (number | undefined)[] = Array.from({ length: beats }, (_, beat) => {
    const within = (times: number[]) => times.filter((t) => t > beat - CLOSE && t < beat + 1 - CLOSE).map((t) => t - beat)
    const starts = within(notes.map((n) => n.beat))
    const ends = withEnds ? within(notes.map((n) => n.beat + n.duration)).filter((t) => t > CLOSE) : []
    if (starts.length + ends.length === 0) return undefined
    const fits = (times: number[]) => STEPS.find((steps) => times.every((t) => offGrid(t, steps) < CLOSE))
    const error = (steps: number) => starts.reduce((sum, t) => sum + offGrid(t, steps) ** 2, 0)
    return fits([...starts, ...ends]) ?? fits(starts) ?? [4, 3].reduce((a, b) => (error(b) < error(a) ? b : a))
  })
  const count = (steps: number) => own.filter((s) => s === steps).length
  const stepsPerBeat = [...STEPS].sort((a, b) => count(b) - count(a) || b - a)[0]!
  const beatSteps = Object.fromEntries(own.flatMap((steps, beat) => (steps === undefined || steps === stepsPerBeat ? [] : [[beat, steps]])))
  return { stepsPerBeat, ...(Object.keys(beatSteps).length > 0 && { beatSteps }) }
}

/** Copies the notes of a few bars into a pattern, in place of what it has. */
export function importBars(c: CustomPattern, from: WrittenBars): Imported {
  const instrument = instrumentOf(c)
  const { bars, beatsPerBar } = from
  if (!Number.isInteger(beatsPerBar) || beatsPerBar < 2 || beatsPerBar > 7) throw new Error('These bars have a time signature that patterns cannot have. They need two to seven whole quarter notes.')
  if (instrument === 'voice' && beatsPerBar !== 4) throw new Error('Patterns for a voice need bars of four quarter notes.')
  const beats = bars * beatsPerBar
  const onKeys = instrument === 'piano' || instrument === 'voice'
  const grid = gridFor(from.notes, beats, onKeys)
  const cells: Record<string, string> = {}
  let [moved, left] = [0, 0]
  const root = COMMON_ROOTS.find((r) => fifthsOf(parseNote(rootName(r, from.minor)), from.minor) === from.fifths)
    ?? COMMON_ROOTS.find((r) => (fifthsOf(parseNote(rootName(r, from.minor)), from.minor) - from.fifths) % 12 === 0) ?? 'C'
  /** For a voice, the key note that leaves the lowest note on that row or above */
  const highest = Math.min(...from.notes.map((n) => n.midi)) - LOWEST
  const key = highest - (((highest - COMMON_ROOTS.indexOf(root)) % 12) + 12) % 12

  /** Where each note goes, from high to low so that a melody keeps its top note */
  for (const n of [...from.notes].sort((a, b) => a.beat - b.beat || b.midi - a.midi)) {
    const beat = Math.floor(n.beat + CLOSE)
    const steps = grid.beatSteps?.[beat] ?? grid.stepsPerBeat
    const time = beat + Math.round((n.beat - beat) * steps) / steps
    const step = time < beats - 1e-6 ? stepAt(grid, time) : undefined
    const taken = (row: number | string) => cells[`${row}/${step}`] !== undefined
    let put: [row: number | string, text: string] | undefined
    if (step === undefined) put = undefined
    else if (instrument === 'drums') {
      const drum = MIDI_DRUMS[n.midi]
      if (drum && !taken(drum)) put = [drum, n.ghost ? 'g' : n.accent ? 'X' : 'x']
    } else if (hasStrings(instrument)) {
      const neck = NECKS[instrument]
      const near = n.fret ?? 0
      const places = neck.strings.map((string) => ({ string, fret: n.midi - neck.open[string]! })).filter((p) => p.fret >= 0 && p.fret <= MAX_FRET && !taken(p.string))
      const place = places.find((p) => p.string === n.string && p.fret === n.fret) ?? places.sort((a, b) => Math.abs(a.fret - near) - Math.abs(b.fret - near))[0]
      if (place) put = [place.string, `${place.string === n.string && n.slur ? n.slur : ''}${place.fret}`]
    } else {
      const away = (id: string) => Math.abs(LENGTHS[id]! - n.duration)
      const length = NOTE_LENGTHS.reduce((best, l) => (away(l.id) < away(best) - 1e-6 ? l.id : best), '4')
      const row = instrument === 'piano' ? n.midi : n.midi - key
      const sungAlready = instrument === 'voice' && Object.keys(cells).some((at) => at.endsWith(`/${step}`))
      if (!taken(row) && !sungAlready && (instrument === 'piano' ? row >= 21 && row <= 108 : row >= -12 && row <= 24)) put = [row, [n.hand ?? 'R', length, ''].join(':')]
    }
    if (!put) { left++; continue }
    if (Math.abs(time - n.beat) > CLOSE) moved++
    cells[`${put[0]}/${step}`] = put[1]
  }
  const pattern: CustomPattern = { ...c, ...grid, bars, beatsPerBar, cells, name: c.name.trim() || from.name, ...(onKeys && { minor: from.minor }), ...(instrument === 'piano' && { root }) }
  if (!grid.beatSteps) delete pattern.beatSteps
  return { pattern, moved, left }
}
