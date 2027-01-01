import { markFor, type ForInstrument, type InstrumentId } from '../instrument'
import { stepAt, stepsBefore, stepsIn, timeOf, type BeatGrid } from './beatGrid'
import { MAX_FRET, NECKS } from '../theory/fretboard'
import { fingerstyle } from './fingerstyle'
import { DRUM_KINDS } from './drumKey'
import type { Hit } from './drums'
import type { Pattern, TabNote } from './patterns'
import { fifthsOf, pianoPattern } from './piano'
import { pianoNotes, timedNotes } from './noteGrid'
import { rootName } from './pianoScales'
import { parseNote } from '../theory/notes'
import { CHORDS } from '../voice/patterns'

/** A pattern written by the user, as a grid of steps. */
export interface CustomPattern extends ForInstrument, BeatGrid {
  id: string
  name: string
  beatsPerBar: number
  bars: number
  /** For drums, "snare/step" to x, X for an accent or g for a ghost note. Otherwise "string/step" to a fret, with h or p in front for hammer-ons and pull-offs, e.g. "h7". For piano and voice see noteGrid.ts. */
  cells: Record<string, string>
  /** The key of a piano pattern; C if missing */
  root?: string
  /** The key, or for a voice the chord that gives the key, is minor */
  minor?: boolean
  updatedAt: number
  /** Kept as a marker so that a later sync does not bring the pattern back */
  deleted?: boolean
}

export function parseCell(text: string): { fret: number; slur?: 'h' | 'p' } | undefined {
  const m = /^([hp]?)(\d{1,2})$/i.exec(text.trim())
  if (!m || Number(m[2]) > MAX_FRET) return undefined
  const slur = m[1]!.toLowerCase() as 'h' | 'p' | ''
  return { fret: Number(m[2]), ...(slur ? { slur } : {}) }
}

/** The id under which it is played, scored and recorded */
export const customId = (id: string) => `custom|${id}`

const TOUCHES: Record<string, Hit['touch']> = { x: 'normal', X: 'accent', g: 'ghost' }

function customDrums(c: CustomPattern): Pattern {
  const beats = c.bars * c.beatsPerBar
  const hits = DRUM_KINDS.flatMap(({ id }) => Array.from({ length: stepsBefore(c, beats) }, (_, step): Hit[] => {
    const touch = TOUCHES[c.cells[`${id}/${step}`] ?? '']
    return touch ? [{ beat: timeOf(c, step), drum: id, touch }] : []
  }).flat()).sort((a, b) => a.beat - b.beat)
  if (hits.length === 0) throw new Error('Add at least one note.')
  return {
    id: customId(c.id), name: c.name.trim(), beatsPerBar: c.beatsPerBar, bars: c.bars, notes: [], defaultTempo: 60,
    drums: { perBeat: Array.from({ length: beats }, (_, beat) => stepsIn(c, beat)), hits },
  }
}

/** Sharps in the key signature of a piano pattern; flats are negative */
export const keyFifths = ({ root = 'C', minor = false }: CustomPattern) => fifthsOf(parseNote(rootName(root, minor)), minor)

function onGrid(c: CustomPattern): Pattern {
  const [id, name] = [customId(c.id), c.name.trim()]
  if (!name) throw new Error('Give the pattern a name.')
  const notes = timedNotes(c)
  if (notes.length === 0) throw new Error('Add at least one note.')
  if (c.instrument === 'piano') {
    const fifths = keyFifths(c)
    return { ...pianoPattern(id, name, pianoNotes(c, fifths), { fifths, beatsPerBar: c.beatsPerBar }), bars: c.bars }
  }
  return {
    id, name, beatsPerBar: c.beatsPerBar, bars: c.bars, notes: [], defaultTempo: 60,
    voice: { notes: notes.map(({ beat, duration, row }) => ({ beat, duration, step: row })), chord: CHORDS[c.minor ? 'minor' : 'major'] },
  }
}

export function customToPattern(c: CustomPattern): Pattern {
  if (c.instrument === 'piano' || c.instrument === 'voice') return onGrid(c)
  if (c.instrument === 'drums') {
    if (!c.name.trim()) throw new Error('Give the pattern a name.')
    return customDrums(c)
  }
  const total = stepsBefore(c, c.bars * c.beatsPerBar)
  const found: { string: number; step: number; fret: number; slur?: 'h' | 'p' }[] = []
  for (const [key, text] of Object.entries(c.cells)) {
    const [string, step] = key.split('/').map(Number) as [number, number]
    if (step >= total || !text.trim()) continue
    const cell = parseCell(text)
    if (!cell) throw new Error(`"${text}" is not a fret. Use 0 to ${MAX_FRET}, with h or p in front for hammer-ons and pull-offs.`)
    found.push({ string, step, ...cell })
  }
  if (!c.name.trim()) throw new Error('Give the pattern a name.')
  if (found.length === 0) throw new Error('Add at least one note.')
  found.sort((a, b) => a.step - b.step || b.string - a.string)
  const steps = [...new Set(found.map((f) => f.step))]
  // A picked chord is one stroke.
  const picked = steps.filter((s) => found.some((f) => f.step === s && !f.slur))
  const notes = found.map(({ step, ...f }): TabNote => {
    const next = steps.find((s) => s > step) ?? total
    return {
      ...f, beat: timeOf(c, step), duration: Math.min(2, timeOf(c, next) - timeOf(c, step)),
      ...(f.slur ? {} : { stroke: picked.indexOf(step) % 2 === 0 ? 'down' as const : 'up' as const }),
    }
  })
  const pattern = { id: customId(c.id), name: c.name.trim(), beatsPerBar: c.beatsPerBar, bars: c.bars, notes, defaultTempo: 60 }
  return c.instrument === 'bass' ? { ...pattern, neck: NECKS[c.instrument], notes: fingerstyle(notes) } : pattern
}

export const emptyPattern = (instrument: InstrumentId): CustomPattern => ({
  id: crypto.randomUUID(), name: '', beatsPerBar: 4, bars: 1, stepsPerBeat: 2, cells: {}, updatedAt: 0, ...markFor(instrument),
})

/** Keeps notes at the same musical time. Those that the new grid has no step for are left out. */
function regrid(c: CustomPattern, grid: BeatGrid): CustomPattern {
  const cells: Record<string, string> = {}
  for (const [key, text] of Object.entries(c.cells)) {
    const [row, step] = key.split('/')
    const moved = stepAt(grid, timeOf(c, Number(step)))
    if (moved !== undefined) cells[`${row}/${moved}`] = text
  }
  const next: CustomPattern = { ...c, ...grid, cells }
  if (!grid.beatSteps) delete next.beatSteps
  return next
}

/** Gives all beats the same grid */
export const changeSteps = (c: CustomPattern, stepsPerBeat: number) => regrid(c, { stepsPerBeat })

/** Gives one beat a grid of its own */
export function changeBeat(c: CustomPattern, beat: number, steps: number): CustomPattern {
  const beatSteps: Record<string, number> = { ...c.beatSteps, [beat]: steps }
  if (steps === c.stepsPerBeat) delete beatSteps[beat]
  return regrid(c, { stepsPerBeat: c.stepsPerBeat, ...(Object.keys(beatSteps).length > 0 && { beatSteps }) })
}
