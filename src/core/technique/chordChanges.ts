import { parseShapeId, shapePositions, shapeSymbol, type ChordShape } from '../theory/chordShapes'
import { pick } from '../quiz/common'
import type { Rng } from '../quiz/types'
import type { Pattern, TabNote } from './patterns'

export type Strum = 'once' | 'beats' | 'eighths'

export interface ChordChangeSpec {
  /** Shape ids, in playing order */
  chords: string[]
  beats: number
  strum: Strum
}

export const STRUMS: readonly { id: Strum; name: string }[] = [
  { id: 'once', name: 'One strum per chord' }, { id: 'beats', name: 'Every beat' },
  { id: 'eighths', name: 'Eighth notes, down and up' },
]
export const CHORD_BEATS: readonly { id: number; name: string }[] = [
  { id: 8, name: '2 bars' }, { id: 4, name: '1 bar' }, { id: 2, name: '2 beats' }, { id: 1, name: '1 beat' },
]
export const MIN_CHORDS = 2
export const MAX_CHORDS = 8
const BAR = 4

export function chordChangeId({ chords, beats, strum }: ChordChangeSpec): string {
  // With a chord on every beat these are the same thing, and should share one history.
  const same = beats === 1 && strum === 'beats' ? 'once' : strum
  return ['chords', beats, same, chords.join(',')].join('|')
}

export function parseChordChangeId(id: string): (ChordChangeSpec & { shapes: ChordShape[] }) | undefined {
  const [kind, beats, strum, list, ...rest] = id.split('|')
  if (kind !== 'chords' || !list || rest.length) return undefined
  const chords = list.split(',')
  const shapes = chords.flatMap((c) => parseShapeId(c) ?? [])
  const known = shapes.length === chords.length && chords.length >= MIN_CHORDS && chords.length <= MAX_CHORDS
    && CHORD_BEATS.some((b) => String(b.id) === beats) && STRUMS.some((s) => s.id === strum)
  return known ? { chords, shapes, beats: Number(beats), strum: strum as Strum } : undefined
}

/** Keeps a full chord about as loud as a few single notes, so the click stays clear. */
export const chordGain = (notes: number) => Math.min(1, 1.3 / Math.sqrt(notes))

export function chordChangePattern(spec: ChordChangeSpec): Pattern {
  const parsed = parseChordChangeId(chordChangeId(spec))
  if (!parsed) throw new Error('These chords cannot be played as a pattern.')
  const { shapes, beats, strum } = parsed
  // Repeated until it fills whole bars, so the accent always falls on the same chords.
  let times = 1
  while ((times * shapes.length * beats) % BAR !== 0) times++
  const all = Array.from({ length: times }, () => shapes).flat()
  const step = strum === 'once' ? beats : strum === 'beats' ? 1 : 0.5
  const notes = all.flatMap((shape, i) => Array.from({ length: beats / step }, (_, s) => {
    const played = shapePositions(shape)
    return played.map((p, n): TabNote => ({
      ...p, beat: i * beats + s * step, duration: step, gain: chordGain(played.length),
      ...(n === 0 ? { stroke: strum === 'eighths' && s % 2 === 1 ? 'up' : 'down' } : {}),
    }))
  }).flat())
  const names = shapes.map((s) => (s.form === 'open' ? shapeSymbol(s) : `${shapeSymbol(s)} (${s.form})`)).join(' – ')
  return {
    id: chordChangeId(spec),
    name: [names, CHORD_BEATS.find((b) => b.id === beats)!.name + ' each',
      ...(strum === 'once' ? [] : [STRUMS.find((s) => s.id === strum)!.name])].join(' · '),
    beatsPerBar: BAR, bars: (all.length * beats) / BAR, notes, defaultTempo: 60,
    chords: all.map((s, i) => ({ beat: i * beats, name: shapeSymbol(s) })),
  }
}

/** Random chords, never the same one twice in a row, including when the pattern repeats. */
export function randomChords(pool: readonly ChordShape[], count: number, rng: Rng): string[] {
  if (pool.length < 2) throw new Error('Choose enough roots, chord types and shapes for at least two chords.')
  const out: string[] = []
  while (out.length < count) {
    const last = out.length === count - 1
    const left = pool.filter((s) => s.id !== out.at(-1) && !(last && s.id === out[0]))
    // Only happens with two chords and an odd count, where one repeat cannot be avoided.
    out.push(pick(left.length ? left : pool, rng).id)
  }
  return out
}

const change = (...chords: string[]) => chordChangePattern({ chords, beats: 4, strum: 'once' })

/** Part of a session's choices too, alongside the changes the user has practiced. */
export const COMMON_CHANGES = {
  title: 'Common chord changes',
  patterns: [
    change('E:maj:open', 'A:maj:open'),
    change('A:maj:open', 'D:maj:open'),
    change('G:maj:open', 'C:maj:open'),
    change('A:min:open', 'C:maj:open'),
    change('G:maj:open', 'D:maj:open', 'E:min:open', 'C:maj:open'),
    change('C:maj:open', 'G:maj:open', 'A:min:open', 'F:maj:E'),
    change('B:min:A', 'G:maj:open', 'D:maj:open', 'A:maj:open'),
    change('A:maj:E', 'D:maj:A', 'E:maj:A', 'D:maj:A'),
    change('A:min:E', 'D:min:A', 'E:min:A', 'D:min:A'),
    change('A:m7:E', 'D:7:A', 'G:maj7:E', 'C:maj7:A'),
  ],
}
