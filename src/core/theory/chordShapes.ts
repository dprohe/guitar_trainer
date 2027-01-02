import { CHORDS, chordType } from './chords'
import { midiAt, type Position } from './fretboard'
import { COMMON_ROOTS, parseDegree, parseNote, toMidi } from './notes'

export type Form = 'open' | 'E' | 'A' | 'D' | 'C' | 'G'

/** Movable shapes are named after the open chord they come from. */
export const FORMS: readonly { id: Form; name: string }[] = [
  { id: 'open', name: 'Open chords' }, { id: 'E', name: 'E shape' }, { id: 'A', name: 'A shape' },
  { id: 'D', name: 'D shape' }, { id: 'C', name: 'C shape' }, { id: 'G', name: 'G shape' },
]
export const formName = (form: Form) => (form === 'open' ? 'open' : `${form} shape`)

/** Frets from the low E to the high E; x is a string that is not played. */
const OPEN: Record<string, string> = {
  'C:maj': 'x 3 2 0 1 0', 'D:maj': 'x x 0 2 3 2', 'E:maj': '0 2 2 1 0 0', 'G:maj': '3 2 0 0 0 3', 'A:maj': 'x 0 2 2 2 0',
  'D:min': 'x x 0 2 3 1', 'E:min': '0 2 2 0 0 0', 'A:min': 'x 0 2 2 1 0',
  'D:dim': 'x x 0 1 3 1', 'A:dim': 'x 0 1 2 1 x',
  'C:aug': 'x 3 2 1 1 0', 'D:aug': 'x x 0 3 3 2', 'E:aug': '0 3 2 1 1 0', 'A:aug': 'x 0 3 2 2 1',
  'D:sus2': 'x x 0 2 3 0', 'A:sus2': 'x 0 2 2 0 0',
  'D:sus4': 'x x 0 2 3 3', 'E:sus4': '0 2 2 2 0 0', 'G:sus4': '3 x 0 0 1 3', 'A:sus4': 'x 0 2 2 3 0',
  'D:5': 'x x 0 2 3 x', 'E:5': '0 2 2 x x x', 'A:5': 'x 0 2 2 x x',
  'D:6': 'x x 0 2 0 2', 'E:6': '0 2 2 1 2 0', 'G:6': '3 2 0 0 0 0', 'A:6': 'x 0 2 2 2 2',
  'D:m6': 'x x 0 2 0 1', 'E:m6': '0 2 2 0 2 0', 'A:m6': 'x 0 2 2 1 2',
  'C:7': 'x 3 2 3 1 0', 'D:7': 'x x 0 2 1 2', 'E:7': '0 2 0 1 0 0', 'G:7': '3 2 0 0 0 1', 'A:7': 'x 0 2 0 2 0',
  'B:7': 'x 2 1 2 0 2',
  'C:maj7': 'x 3 2 0 0 0', 'D:maj7': 'x x 0 2 2 2', 'E:maj7': '0 2 1 1 0 0', 'F:maj7': 'x x 3 2 1 0',
  'G:maj7': '3 2 0 0 0 2', 'A:maj7': 'x 0 2 1 2 0',
  'D:m7': 'x x 0 2 1 1', 'E:m7': '0 2 0 0 0 0', 'A:m7': 'x 0 2 0 1 0', 'B:m7': 'x 2 0 2 0 2',
  'E:mMaj7': '0 2 1 0 0 0', 'A:mMaj7': 'x 0 2 1 1 0',
  'D:m7b5': 'x x 0 1 1 1', 'A:m7b5': 'x 0 1 0 1 x', 'D:dim7': 'x x 0 1 0 1',
  'C:add9': 'x 3 2 0 3 0', 'A:add9': 'x 0 2 4 2 0',
  'E:9': '0 2 0 1 0 2', 'A:9': 'x 0 2 4 2 3',
  'C:maj9': 'x 3 0 0 0 0', 'E:maj9': '0 2 1 1 0 2', 'A:maj9': 'x 0 2 4 2 4',
  'E:m9': '0 2 0 0 0 2', 'A:m9': 'x 0 2 4 1 3',
  'E:7#9': '0 2 0 1 3 3', 'E:13': '0 x 0 1 2 2',
}

/** Frets counted from the root, whose fret is 0. */
const MOVABLE: Record<Exclude<Form, 'open'>, { rootString: number; shapes: Record<string, string> }> = {
  E: { rootString: 6, shapes: {
    maj: '0 2 2 1 0 0', min: '0 2 2 0 0 0', dim: '0 1 2 0 x x', aug: '0 x 2 1 1 x', sus4: '0 2 2 2 0 0', 5: '0 2 2 x x x',
    6: '0 2 2 1 2 0', m6: '0 2 2 0 2 0', 7: '0 2 0 1 0 0', maj7: '0 2 1 1 0 0', m7: '0 2 0 0 0 0', mMaj7: '0 2 1 0 0 0',
    m7b5: '0 x 0 0 -1 x', dim7: '0 x -1 0 -1 x', 9: '0 2 0 1 0 2', maj9: '0 2 1 1 0 2', m9: '0 2 0 0 0 2',
    '7#9': '0 2 0 1 3 3', 13: '0 x 0 1 2 2',
  } },
  A: { rootString: 5, shapes: {
    maj: 'x 0 2 2 2 0', min: 'x 0 2 2 1 0', dim: 'x 0 1 2 1 x', aug: 'x 0 3 2 2 1', sus2: 'x 0 2 2 0 0', sus4: 'x 0 2 2 3 0',
    5: 'x 0 2 2 x x', 6: 'x 0 2 2 2 2', m6: 'x 0 2 2 1 2', 7: 'x 0 2 0 2 0', maj7: 'x 0 2 1 2 0', m7: 'x 0 2 0 1 0',
    mMaj7: 'x 0 2 1 1 0', m7b5: 'x 0 1 0 1 x', dim7: 'x 0 1 -1 1 x', add9: 'x 0 2 4 2 0', 9: 'x 0 -1 0 0 0',
    maj9: 'x 0 -1 1 0 x', m9: 'x 0 -2 0 0 x', '7#9': 'x 0 -1 0 1 x', 13: 'x 0 -1 0 0 2',
  } },
  D: { rootString: 4, shapes: {
    maj: 'x x 0 2 3 2', min: 'x x 0 2 3 1', dim: 'x x 0 1 3 1', aug: 'x x 0 3 3 2', sus2: 'x x 0 2 3 0', sus4: 'x x 0 2 3 3', 5: 'x x 0 2 3 x',
    6: 'x x 0 2 0 2', m6: 'x x 0 2 0 1', 7: 'x x 0 2 1 2', maj7: 'x x 0 2 2 2', m7: 'x x 0 2 1 1', m7b5: 'x x 0 1 1 1',
    dim7: 'x x 0 1 0 1',
  } },
  C: { rootString: 5, shapes: {
    maj: 'x 0 -1 -3 -2 -3', min: 'x 0 -2 -3 -2 x', dim: 'x 0 -2 -4 -2 x', aug: 'x 0 -1 -2 -2 -3',
    7: 'x 0 -1 0 -2 -3', maj7: 'x 0 -1 -3 -3 -3', m7: 'x 0 -2 0 -2 x', add9: 'x 0 -1 -3 0 x',
  } },
  G: { rootString: 6, shapes: {
    maj: '0 -1 -3 -3 -3 0', min: '0 -2 -3 -3 0 0', dim: '0 -2 -4 -3 x x', aug: '0 -1 -2 -3 -3 x',
    7: '0 -1 -3 -3 -3 -2', maj7: '0 -1 -3 -3 -3 -1', m7: '0 -2 0 -3 x x',
  } },
}

export interface ChordShape {
  /** Root, type and form, such as "C:maj:A"; used in saved patterns, so it must never change meaning */
  id: string
  root: string
  type: string
  form: Form
  /** From the low E to the high E; null is a string that is not played */
  frets: readonly (number | null)[]
}

const parseFrets = (text: string) => text.split(' ').map((f) => (f === 'x' ? null : Number(f)))
const stringAt = (index: number) => 6 - index

/** A chord in one shape, as low on the neck as it goes. Undefined if the shape has no such chord. */
export function chordShape(root: string, type: string, form: Form): ChordShape | undefined {
  if (!(COMMON_ROOTS as readonly string[]).includes(root)) return undefined
  const base = { id: `${root}:${type}:${form}`, root, type, form }
  if (form === 'open') {
    const text = OPEN[`${root}:${type}`]
    return text === undefined ? undefined : { ...base, frets: parseFrets(text) }
  }
  const family = MOVABLE[form] as (typeof MOVABLE)['E'] | undefined
  const text = family?.shapes[type]
  if (!family || text === undefined) return undefined
  const offsets = parseFrets(text)
  const lowest = Math.min(...offsets.filter((f) => f !== null))
  let at = (toMidi(parseNote(root)) - midiAt({ string: family.rootString, fret: 0 }) + 120) % 12
  // With an open string it would be an open chord instead.
  while (at + lowest < 1) at += 12
  return { ...base, frets: offsets.map((f) => (f === null ? null : f + at)) }
}

export function parseShapeId(id: string): ChordShape | undefined {
  const [root, type, form, ...rest] = id.split(':')
  return rest.length ? undefined : chordShape(root ?? '', type ?? '', form as Form)
}

const ALL_SHAPES: readonly ChordShape[] = COMMON_ROOTS.flatMap((root) => CHORDS.flatMap((type) =>
  FORMS.flatMap((form) => chordShape(root, type.id, form.id) ?? [])))

export interface ChordPool {
  roots: readonly string[]
  types: readonly string[]
  forms: readonly string[]
}

/** Every chord that can be made from the chosen roots, types and shapes. */
export function shapesIn({ roots, types, forms }: ChordPool): ChordShape[] {
  return ALL_SHAPES.filter((s) => roots.includes(s.root) && types.includes(s.type) && forms.includes(s.form))
}

/** Low string first. */
export const shapePositions = (shape: ChordShape): Position[] =>
  shape.frets.flatMap((fret, i) => (fret === null ? [] : [{ string: stringAt(i), fret }]))

/** As guitarists write it: x32010, or with dashes above fret 9. */
export function shapeText(shape: ChordShape): string {
  const wide = shape.frets.some((f) => f !== null && f > 9)
  return shape.frets.map((f) => f ?? 'x').join(wide ? '-' : '')
}

const SYMBOLS: Record<string, string> = { maj: '', min: 'm' }
/** Short name, such as "Bbm7" */
export const chordSymbol = (root: string, type: string) => root + (SYMBOLS[type] ?? type)
export const shapeSymbol = (s: ChordShape) => chordSymbol(s.root, s.type)
export const shapeName = (s: ChordShape) => `${s.root} ${chordType(s.type).name.toLowerCase()}, ${formName(s.form)}`

/** The strings one finger has to hold down together, if the shape calls for it. */
export function barre(shape: ChordShape): { fret: number; from: number; to: number } | undefined {
  const played = shapePositions(shape)
  const fret = Math.min(...played.map((p) => p.fret))
  const held = played.filter((p) => p.fret === fret).map((p) => p.string)
  if (fret === 0 || held.length < 2 || !(held.includes(1) || held.length > 2)) return undefined
  return { fret, from: held[0]!, to: held.at(-1)! }
}

const pitchesOf = (type: string, root: string) => new Set(
  chordType(type).degrees.map((d) => (toMidi(parseNote(root)) + parseDegree(d).semitones) % 12))

/**
 * Decides whether a drawn chord matches a shape. Doubled notes may be left out or added,
 * but the root stays in the bass, the hand stays in place, and no other notes may sound.
 */
export function drawingCheck(shape: ChordShape) {
  const reference = shapePositions(shape)
  const root = reference[0]!
  const frets = reference.map((p) => p.fret)
  const [low, high] = shape.form === 'open' ? [0, Math.max(...frets) + 1] : [Math.min(...frets), Math.max(...frets)]
  const chord = pitchesOf(shape.type, shape.root)
  const needed = new Set(reference.map((p) => midiAt(p) % 12))
  const fits = (p: Position) => p.fret >= low && p.fret <= high && midiAt(p) >= midiAt(root)
    && p.string <= root.string && chord.has(midiAt(p) % 12)
  const accepts = (drawn: readonly Position[]) => {
    const pitches = new Set(drawn.map((p) => midiAt(p) % 12))
    return drawn.every(fits) && drawn.some((p) => p.string === root.string && p.fret === root.fret)
      && new Set(drawn.map((p) => p.string)).size === drawn.length && [...needed].every((n) => pitches.has(n))
  }
  return { fits, accepts }
}
