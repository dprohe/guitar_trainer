import { GUITAR, NECKS, pitchAt, type Neck, type StringedId } from '../theory/fretboard'
import { fingerstyle } from './fingerstyle'
import { COMMON_ROOTS, parseDegree, parseNote, toMidi } from '../theory/notes'
import { SCALES, type ScaleType } from '../theory/scales'
import { buildPattern, legato, type Fingering, type Pattern } from './patterns'

export type System = 'caged' | '3nps' | '7pos'
export type Sequence = 'straight' | 'thirds' | 'threes' | 'fours'

export interface ScaleSpec {
  /** Missing for a guitar */
  instrument?: 'bass'
  system: System
  /** CAGED: index into CAGED_SHAPES. Others: the scale degree it starts on, from 0. */
  position: number
  root: string
  scale: string
  sequence: Sequence
  perBeat: number
  articulation: 'picked' | 'legato'
  /** "root" goes up from the lowest root, down to the lowest note, then back up to the root */
  start: 'lowest' | 'root'
}

export const SYSTEMS: readonly { id: System; name: string }[] = [
  { id: 'caged', name: 'CAGED' },
  { id: '3nps', name: 'Three notes per string' },
  { id: '7pos', name: 'Seven positions' },
]
export const SEQUENCES: readonly { id: Sequence; name: string }[] = [
  { id: 'straight', name: 'Up and down' },
  { id: 'thirds', name: 'In thirds' },
  { id: 'threes', name: 'In groups of three' },
  { id: 'fours', name: 'In groups of four' },
]
export const SUBDIVISIONS: readonly { id: number; name: string }[] = [
  { id: 1, name: 'Quarter notes' }, { id: 2, name: 'Eighth notes' },
  { id: 3, name: 'Triplets' }, { id: 4, name: 'Sixteenth notes' },
]
/** Where each shape's lowest fret sits, relative to the major root on the low E string. */
export const CAGED_SHAPES = [
  { name: 'E shape', offset: -1 }, { name: 'D shape', offset: 1 }, { name: 'C shape', offset: 4 },
  { name: 'A shape', offset: 6 }, { name: 'G shape', offset: 8 },
] as const

/** Semitones up to the major scale whose CAGED shapes a scale borrows; its own root if absent. */
const PARENT_MAJOR: Record<string, number> = {
  dorian: 10, phrygian: 8, lydian: 7, mixolydian: 5, aeolian: 3, locrian: 1, harmonicMinor: 3,
  melodicMinor: 3, minorPentatonic: 3, blues: 3, phrygianDominant: 8,
}

const mod = (n: number, m: number) => ((n % m) + m) % m
export const neckFor = (spec: Pick<ScaleSpec, 'instrument'>): Neck => NECKS[spec.instrument ?? 'guitar']
/** Marks a scale for an instrument with strings */
export const scaleMark = (id: StringedId): Pick<ScaleSpec, 'instrument'> => (id === 'bass' ? { instrument: id } : {})

export function scaleOf(id: string): ScaleType {
  const found = SCALES.find((s) => s.id === id)
  if (!found) throw new Error(`Unknown scale: "${id}"`)
  return found
}

export const hasSevenNotes = (id: string) => scaleOf(id).degrees.length === 7

export function positionNames(system: System, scale: string): string[] {
  if (system === 'caged') return CAGED_SHAPES.map((s) => s.name)
  return scaleOf(scale).degrees.map((d, i) => `Position ${i + 1} (from the ${d === '1' ? 'root' : d})`)
}

/**
 * Every scale note in one hand position. Strings are five semitones apart (four from
 * G to B on a guitar), so giving each string that many frets covers every pitch exactly once.
 */
function inPosition(pitches: ReadonlySet<number>, lowest: number, neck: Neck): Fingering[] {
  return neck.strings.flatMap((string) => {
    const reach = (neck.open[string - 1] ?? neck.open[string]! + 5) - neck.open[string]!
    return Array.from({ length: reach }, (_, i) => ({ string, fret: lowest + i }))
      .filter((p) => pitches.has(pitchAt(p, neck) % 12))
  })
}

type ShapeSpec = Pick<ScaleSpec, 'system' | 'position' | 'root' | 'scale' | 'instrument'>

/** The notes of a scale shape, from lowest to highest. */
export function scaleShape(spec: ShapeSpec): Fingering[] {
  const neck = neckFor(spec)
  const lowE = neck.open[neck.strings[0]!]!
  const degrees = scaleOf(spec.scale).degrees.map((d) => parseDegree(d).semitones)
  const root = toMidi(parseNote(spec.root))
  const rootFret = mod(root - lowE, 12)
  const pitches = new Set(degrees.map((d) => (root + d) % 12))
  if (spec.system === 'caged') {
    const shape = CAGED_SHAPES[spec.position]
    if (!shape) throw new Error('Unknown CAGED shape')
    return inPosition(pitches, mod(rootFret + (PARENT_MAJOR[spec.scale] ?? 0) + shape.offset, 12), neck)
  }
  if (degrees.length !== 7) throw new Error('This system needs a seven-note scale.')
  const start = degrees[spec.position]
  if (start === undefined) throw new Error('Unknown position')
  if (spec.system === '7pos') return inPosition(pitches, mod(rootFret + start, 12), neck)

  const first = lowE + mod(rootFret + start, 12)
  const shape = Array.from({ length: 3 * neck.strings.length }, (_, i) => {
    const step = spec.position + i
    const midi = first - start + degrees[step % 7]! + 12 * Math.floor(step / 7)
    const string = neck.strings[Math.floor(i / 3)]!
    return { string, fret: midi - neck.open[string]! }
  })
  const shift = shape.some((p) => p.fret < 0) ? 12 : 0
  return shape.map((p) => ({ ...p, fret: p.fret + shift }))
}

/** `first` is the index of the note to start and end on. */
function sequence<T>(shape: readonly T[], kind: Sequence, first: number): T[] {
  const down = [...shape].reverse()
  if (kind === 'straight') return [...shape.slice(first), ...down.slice(1), ...shape.slice(1, first + 1)]
  const offsets = { thirds: [0, 2], threes: [0, 1, 2], fours: [0, 1, 2, 3] }[kind]
  const run = (list: readonly T[]) =>
    list.slice(0, list.length - offsets.at(-1)!).flatMap((_, i) => offsets.map((o) => list[i + o]!))
  const back = first === 0 ? [] : [...run(shape).slice(0, first * offsets.length), shape[first]!]
  return [...run(shape.slice(first)), ...run(down), ...back]
}

/** Where the lowest root sits in a shape; 0 if the shape already starts on it. */
export function rootIndex(spec: ShapeSpec): number {
  const root = toMidi(parseNote(spec.root)) % 12
  return scaleShape(spec).findIndex((p) => pitchAt(p, neckFor(spec)) % 12 === root)
}

const startsOnRoot = (s: ScaleSpec) => s.start === 'root' && rootIndex(s) > 0

export function scalePatternId(s: ScaleSpec): string {
  const base = [...(s.instrument ? [s.instrument] : []), 'scale', s.system, s.position, s.root, s.scale, s.sequence, s.perBeat, s.articulation]
  // Left out when it changes nothing, so that one way of playing never has two histories.
  return [...base, ...(startsOnRoot(s) ? ['root'] : [])].join('|')
}

export function parseScalePatternId(id: string): ScaleSpec | undefined {
  const onBass = id.startsWith('bass|')
  const [kind, system, position, root, scale, seq, perBeat, articulation, start] = id.split('|').slice(onBass ? 1 : 0)
  if (kind !== 'scale') return undefined
  const spec = {
    system, position: Number(position), root, scale, sequence: seq, perBeat: Number(perBeat), articulation,
    start: start ?? 'lowest', ...scaleMark(onBass ? 'bass' : 'guitar'),
  } as ScaleSpec
  const known = SYSTEMS.some((s) => s.id === system) && SEQUENCES.some((s) => s.id === seq)
    && SUBDIVISIONS.some((s) => s.id === spec.perBeat) && (COMMON_ROOTS as readonly string[]).includes(spec.root)
    && SCALES.some((s) => s.id === scale) && ['picked', 'legato'].includes(spec.articulation)
    && ['lowest', 'root'].includes(spec.start)
    && positionNames(spec.system, spec.scale)[spec.position] !== undefined
    && (spec.system === 'caged' || hasSevenNotes(spec.scale))
  return known ? spec : undefined
}

export function scalePattern(spec: ScaleSpec): Pattern {
  const steps = sequence(scaleShape(spec), spec.sequence, startsOnRoot(spec) ? rootIndex(spec) : 0)
  const name = [
    `${spec.root} ${scaleOf(spec.scale).name}`,
    `${SYSTEMS.find((s) => s.id === spec.system)!.name}, ${positionNames(spec.system, spec.scale)[spec.position]!}`,
    SEQUENCES.find((s) => s.id === spec.sequence)!.name,
    SUBDIVISIONS.find((s) => s.id === spec.perBeat)!.name,
    ...(startsOnRoot(spec) ? ['From the root'] : []),
    ...(spec.articulation === 'legato' ? ['Hammer-ons and pull-offs'] : []),
  ].join(' · ')
  const pattern = buildPattern(
    scalePatternId(spec), name, spec.articulation === 'legato' ? legato(steps) : steps, spec.perBeat)
  const neck = neckFor(spec)
  return neck === GUITAR ? pattern : { ...pattern, neck, notes: fingerstyle(pattern.notes) }
}
