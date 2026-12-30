import type { DrumEvent, DrumKind } from '../events'
import { drumKind } from './drumKey'
import type { Pattern } from './patterns'

export interface Hit {
  beat: number
  drum: DrumKind
  touch: 'normal' | 'accent' | 'ghost'
  hand?: 'R' | 'L'
  /** Soft notes just before: one for a flam, two for a drag */
  grace?: 1 | 2
}

/** What a drummer plays. Every beat has a division of its own, which decides how it is written. */
export interface DrumPart {
  /** Steps in each beat: 1, 2, 4 or 8, or 3 or 6 for triplets */
  perBeat: readonly number[]
  hits: readonly Hit[]
  /** The beats are dotted quarter notes, as in 6/8, so splitting them in three needs no triplets */
  compound?: boolean
}

const GAIN: Record<Hit['touch'], number> = { normal: 0.8, accent: 1.2, ghost: 0.3 }
const GRACE_GAIN = 0.3
/** Seconds between a soft note and the next one */
const GRACE = 0.035

/** The sound of a part that repeats every `length` beats. */
export function drumEvents(part: DrumPart, tempo: number, length: number): DrumEvent[] {
  return part.hits.flatMap(({ beat, drum, touch, grace = 0 }) => [
    ...Array.from({ length: grace }, (_, i): DrumEvent => {
      const early = beat - ((i + 1) * GRACE * tempo) / 60
      // Before the first beat is the end of the last time through.
      return { beat: early < 0 ? early + length : early, drum, gain: GRACE_GAIN }
    }),
    { beat, drum, gain: GAIN[touch] },
  ])
}

export interface Lanes {
  /** Hi-hat: o is open */
  HH?: string
  /** Ride: b is the bell */
  RD?: string
  CR?: string
  /** Snare: r is a cross-stick, f a flam and d a drag */
  SD?: string
  T1?: string
  T2?: string
  FT?: string
  BD?: string
  /** Hi-hat with the foot */
  PH?: string
  /** Which hand plays each note: R, L or . */
  hands?: string
}

const LANES: Record<Exclude<keyof Lanes, 'hands'>, DrumKind> = {
  HH: 'hat', RD: 'ride', CR: 'crash', SD: 'snare', T1: 'tom1', T2: 'tom2', FT: 'tom3', BD: 'kick', PH: 'pedal',
}
const SPECIAL: Record<string, Partial<Hit>> = {
  x: {}, X: { touch: 'accent' }, g: { touch: 'ghost' }, o: { drum: 'open' }, b: { drum: 'bell' }, r: { drum: 'rim' },
  f: { grace: 1 }, F: { grace: 1, touch: 'accent' }, d: { grace: 2 }, D: { grace: 2, touch: 'accent' },
}

/** One character for each step: x is a note, X an accent, g a ghost note and . nothing. Spaces and | are only for reading. */
export type Segment = readonly [perBeat: number, lanes: Lanes]

export function drumPart(segments: readonly Segment[]): DrumPart {
  const perBeat: number[] = []
  const hits: Hit[] = []
  for (const [steps, { hands, ...lanes }] of segments) {
    const start = perBeat.length
    const clean = (text: string) => text.replace(/[\s|]/g, '')
    const all = Object.entries(lanes) as [keyof typeof lanes, string][]
    const length = clean(all[0]![1]).length
    if (length % steps !== 0) throw new Error(`${length} steps do not fill whole beats`)
    if ([...all.map(([, text]) => text), ...(hands ? [hands] : [])].some((text) => clean(text).length !== length)) {
      throw new Error(`Not all lines have ${length} steps`)
    }
    for (const [lane, text] of all) [...clean(text)].forEach((c, i) => {
      if (c === '.') return
      const special = SPECIAL[c]
      if (!special) throw new Error(`"${c}" is not a way to play`)
      const hand = hands ? clean(hands)[i] : '.'
      hits.push({
        beat: start + i / steps, drum: LANES[lane], touch: 'normal', ...special,
        ...(hand !== '.' && lane !== 'BD' && lane !== 'PH' ? { hand: hand as 'R' | 'L' } : {}),
      })
    })
    perBeat.push(...Array<number>(length / steps).fill(steps))
  }
  return { perBeat, hits: hits.sort((a, b) => a.beat - b.beat || drumKind(a.drum).line - drumKind(b.drum).line) }
}

interface Options { compound?: boolean; tempo?: number; beatsPerBar?: number; about?: string }

export function drumPattern(id: string, name: string, segments: readonly Segment[], { compound, tempo = 70, beatsPerBar = 4, about }: Options = {}): Pattern {
  const drums: DrumPart = { ...drumPart(segments), ...(compound && { compound }) }
  const bars = drums.perBeat.length / beatsPerBar
  if (!Number.isInteger(bars)) throw new Error(`"${name}" does not fill whole bars`)
  return { id: `drums|${id}`, name, beatsPerBar, bars, notes: [], drums, defaultTempo: tempo, ...(about && { about }) }
}

/** One note or rest as it is written. */
export interface Figure {
  /** Counted from the start of the beat */
  step: number
  /** 4 is a quarter note, 8 an eighth note and so on */
  value: 4 | 8 | 16 | 32
  dotted: boolean
  /** Empty for a rest */
  hits: readonly Hit[]
}

/** The longest written value that fits in this many steps */
function valueFor(steps: number, perBeat: number): { value: Figure['value']; dotted: boolean; length: number } {
  if (steps === perBeat) return { value: 4, dotted: false, length: steps }
  // Three triplet eighths take the time of two eighth notes, and six sixteenths that of four.
  const quarter = perBeat === 3 ? 2 : perBeat === 6 ? 4 : perBeat
  for (const value of [4, 8, 16, 32] as const) for (const dotted of [true, false]) {
    const length = ((quarter * 4) / value) * (dotted ? 1.5 : 1)
    if (Number.isInteger(length) && length <= steps && length < perBeat) return { value, dotted, length }
  }
  throw new Error(`No note is ${steps} of ${perBeat} steps long`)
}

/** Writes one beat as notes and rests. Drums do not ring on, so each note simply lasts until the next. */
export function engrave(part: DrumPart, beat: number): Figure[] {
  const perBeat = part.perBeat[beat]!
  const inBeat = part.hits.filter((h) => h.beat >= beat - 1e-6 && h.beat < beat + 1 - 1e-6)
  const stepOf = (h: Hit) => Math.round((h.beat - beat) * perBeat)
  const starts = [...new Set([0, ...inBeat.map(stepOf)])].sort((a, b) => a - b)
  return starts.flatMap((start, i) => {
    const hits = inBeat.filter((h) => stepOf(h) === start)
    const end = starts[i + 1] ?? perBeat
    const found: Figure[] = []
    for (let step = start; step < end;) {
      const { value, dotted, length } = valueFor(end - step, perBeat)
      found.push({ step, value, dotted: dotted || (length === perBeat && !!part.compound), hits: step === start ? hits : [] })
      step += length
    }
    return found
  })
}

/** The number to write above a beat that is split in threes; 0 for any other */
export const tupletOf = (figures: readonly Figure[], perBeat: number) =>
  (perBeat % 3 !== 0 || figures.length < 2 ? 0 : perBeat === 6 && figures.some((f) => f.value > 8) ? 6 : 3)

const COUNTS: Record<number, readonly string[]> = { 1: ['1'], 2: ['1', '&'], 3: ['1', 'trip', 'let'], 4: ['1', 'e', '&', 'a'] }
/** How to count the steps of one beat out loud, such as "1 (e) & a"; what is not played is in brackets */
export const countOut = (steps: string) =>
  [...steps].map((c, i) => { const name = COUNTS[steps.length]![i]!; return c === '.' ? `(${name})` : name }).join(' ')
