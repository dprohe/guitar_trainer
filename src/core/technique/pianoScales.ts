import { COMMON_ROOTS, parseNote, pitchName, spell, toMidi, transpose, type Note } from '../theory/notes'
import type { Pattern } from './patterns'
import { fifthsOf, lastLength, pianoPattern, type Finger, type Hand, type KeyNote } from './piano'
import { scaleOf } from './scalePatterns'

export type Hands = 'R' | 'L' | 'both'
export const HANDS: readonly { id: Hands; name: string }[] = [{ id: 'both', name: 'Both hands' }, { id: 'R', name: 'Right hand' }, { id: 'L', name: 'Left hand' }]
export type Motion = 'parallel' | 'contrary'
export const PIANO_SCALES = ['ionian', 'aeolian', 'harmonicMinor', 'melodicMinor'] as const

export interface PianoScale {
  root: string
  scale: string
  hands: Hands
  octaves: number
  motion: Motion
  perBeat: number
}
export const FIRST_PIANO_SCALE: PianoScale = { root: 'C', scale: 'ionian', hands: 'both', octaves: 1, motion: 'parallel', perBeat: 2 }

/** Minor keys that are written with sharps, because their major spelling would need too many flats */
const MINOR_NAMES: Record<string, string> = { Db: 'C#', Ab: 'G#' }
export const isMinor = (scale: string) => scale !== 'ionian'
export const rootName = (root: string, minor: boolean) => (minor ? MINOR_NAMES[root] ?? root : root)

/** Fingers for the seven notes of each octave, and for the lowest or highest note where that is another one */
interface Fingering { cycle: string; first?: Finger; last?: Finger }
const RIGHT: Record<string, Fingering> = {
  white: { cycle: '1231234', last: 5 }, F: { cycle: '1234123', last: 4 }, Bb: { cycle: '4123123', first: 2 },
  Eb: { cycle: '3123412' }, Ab: { cycle: '3412312' }, Db: { cycle: '2312341' }, 'F#': { cycle: '2341231' },
}
const LEFT: Record<string, Fingering> = {
  white: { cycle: '1432132', first: 5 }, B: { cycle: '1321432', first: 4 }, flat: { cycle: '3214321' }, 'F#': { cycle: '4321321' },
}
const RIGHT_MINOR: Record<string, Fingering> = { ...RIGHT, 'C#': RIGHT.Ab!, 'G#': RIGHT.Ab!, 'F#': RIGHT.Ab! }
const LEFT_MINOR: Record<string, Fingering> = {
  ...LEFT, Bb: { cycle: '2132143' }, Eb: { cycle: '2143213' }, 'G#': { cycle: '3213214' }, 'C#': LEFT.flat!,
}

function fingeringOf(root: string, scale: string, hand: Hand): Fingering {
  const minor = isMinor(scale)
  // The raised sixth is a black key here, where the thumb does not go.
  if (hand === 'R' && scale === 'melodicMinor' && (root === 'F#' || root === 'C#')) return RIGHT.Db!
  const table = hand === 'R' ? (minor ? RIGHT_MINOR : RIGHT) : minor ? LEFT_MINOR : LEFT
  return table[root] ?? (root.includes('b') ? table.flat : undefined) ?? table.white!
}

/** Fingers from the lowest to the highest note */
export function scaleFingers(root: string, scale: string, hand: Hand, octaves: number): Finger[] {
  const { cycle, first, last } = fingeringOf(root, scale, hand)
  const all = Array.from({ length: 7 * octaves + 1 }, (_, i) => Number(cycle[i % 7]) as Finger)
  if (first) all[0] = first
  if (last) all[all.length - 1] = last
  return all
}

/** Where each hand begins, so that both staves need few extra lines */
export function firstRoots(root: string, octaves: number): Record<Hand, Note> {
  const note = parseNote(root)
  const low = toMidi({ ...note, octave: 4 }) >= 67
  return { R: { ...note, octave: low ? 3 : 4 }, L: { ...note, octave: low || octaves > 1 ? 2 : 3 } }
}

export function climb(root: Note, degrees: readonly string[], octaves: number): Note[] {
  const all = Array.from({ length: octaves }, (_, o) => spell({ ...root, octave: root.octave + o }, degrees)).flat()
  return [...all, { ...root, octave: root.octave + octaves }]
}
/** Up and down again, evenly */
export function run(hand: Hand, notes: readonly Note[], fingers: readonly Finger[], perBeat: number): KeyNote[] {
  const order = [...notes.keys(), ...[...notes.keys()].reverse().slice(1)]
  return order.map((n, i) => ({
    hand, note: notes[n]!, finger: fingers[n]!, beat: i / perBeat, duration: i === order.length - 1 ? lastLength(i / perBeat) : 1 / perBeat,
  }))
}

export const pianoScaleId = (s: PianoScale) =>
  `piano|scale|${rootName(s.root, isMinor(s.scale))}|${s.scale}|${s.hands}|${s.octaves}|${s.hands === 'both' ? s.motion : 'parallel'}|${s.perBeat}`

export function parsePianoScaleId(id: string): PianoScale | undefined {
  const [piano, kind, root, scale, hands, octaves, motion, perBeat] = id.split('|')
  if (piano !== 'piano' || kind !== 'scale' || perBeat === undefined) return undefined
  if (!COMMON_ROOTS.some((r) => rootName(r, isMinor(scale!)) === root) || !PIANO_SCALES.some((s) => s === scale) || !HANDS.some((h) => h.id === hands)
    || !['1', '2'].includes(octaves!) || !['parallel', 'contrary'].includes(motion!) || !['1', '2', '3', '4'].includes(perBeat)) return undefined
  return { root: root!, scale: scale!, hands: hands as Hands, octaves: Number(octaves), motion: motion as Motion, perBeat: Number(perBeat) }
}

export function pianoScalePattern(spec: PianoScale): Pattern {
  const { scale, hands, octaves, motion, perBeat } = spec
  const root = rootName(spec.root, isMinor(scale))
  const type = scaleOf(scale)
  const starts = firstRoots(root, octaves)
  const fingers = (hand: Hand) => scaleFingers(root, scale, hand, octaves)
  const contrary = hands === 'both' && motion === 'contrary'
  const notes: KeyNote[] = []
  if (hands !== 'L') notes.push(...run('R', climb(starts.R, type.degrees, octaves), fingers('R'), perBeat))
  if (hands !== 'R') {
    // In contrary motion both hands begin on the same key, and the left hand goes down first.
    const low = contrary ? transpose(starts.R, { steps: 7 * octaves, semitones: 12 * octaves }, -1) : starts.L
    const [keys, used] = [climb(low, type.degrees, octaves), fingers('L')]
    notes.push(...run('L', contrary ? [...keys].reverse() : keys, contrary ? [...used].reverse() : used, perBeat))
  }
  const name = [`${pitchName(parseNote(root))} ${type.name.toLowerCase().replace(/ \(.*/, '')}`, HANDS.find((h) => h.id === hands)!.name.toLowerCase(),
    ...(contrary ? ['contrary motion'] : []), octaves === 1 ? '1 octave' : `${octaves} octaves`].join(' · ')
  return pianoPattern(pianoScaleId(spec), name, notes, { fifths: fifthsOf(parseNote(root), isMinor(scale)) })
}
