import { parseShapeId, shapePositions, shapeSymbol, type ChordShape } from '../theory/chordShapes'
import type { Pattern, TabNote } from './patterns'
import { canSwing, countName, stepBeat } from './strumming'

/** The fingers of the picking hand: thumb, index, middle and ring finger */
export type Finger = 'p' | 'i' | 'm' | 'a'

/** One bar of picking, without chords */
export interface Picking {
  /**
   * Steps with a space between them. Each names the fingers that play together, and - is a rest.
   * P is the thumb on the lowest note of the chord and p is the thumb on the other bass string.
   */
  steps: string
  beatsPerBar: number
  /** 2 for eighth notes, 3 for triplets */
  perBeat: number
}

export interface PickSpec extends Picking {
  /** Long-short instead of even */
  swing: boolean
  /** Shape ids in playing order */
  chords: readonly string[]
  barsEach: number
}

const picking = (id: string, name: string, steps: string, beatsPerBar = 4, perBeat = 2) => ({ id, name, steps, beatsPerBar, perBeat })

/** From easy to hard within each kind */
export const PICKINGS: readonly (Picking & { id: string; name: string })[] = [
  picking('thumb', 'Alternating thumb', 'P - p - P - p -'),
  picking('up', 'Arpeggio up', 'P i m a P i m a'),
  picking('down', 'Arpeggio down', 'P a m i P a m i'),
  picking('six-eight', '6/8 arpeggio', 'P i m a m i', 2, 3),
  picking('rolling', 'Rolling arpeggio', 'P i m i a i m i'),
  picking('pluck', 'Bass and pluck', 'P - ima - P - ima -'),
  picking('waltz', 'Waltz', 'P - ima - ima -', 3),
  picking('travis-simple', 'Travis, first steps', 'P - p m P i p -'),
  picking('travis-in', 'Travis, inside out', 'P i p m P i p m'),
  picking('travis-out', 'Travis, outside in', 'P m p i P m p i'),
  picking('travis-pinch', 'Travis with a pinch', 'Pm - p i P m p i'),
]
export const PICK_BARS = [1, 2]
const MAX_CHORDS = 8

const samePicking = (a: Picking, b: Picking) => a.steps === b.steps && a.beatsPerBar === b.beatsPerBar && a.perBeat === b.perBeat
export const findPicking = (p: Picking) => PICKINGS.find((other) => samePicking(other, p))

/**
 * Which string each finger plays on this chord. Usually i, m and a have the three thin strings. If the thumb alternates,
 * it takes the next string that is free, and on chords with the root on the D string everything moves over by one.
 */
function hand(shape: ChordShape, { steps }: Picking): Record<string, number> {
  const root = shapePositions(shape)[0]!.string
  if (!steps.includes('p')) return { P: root, i: 3, m: 2, a: 1 }
  const other = root === 4 ? 3 : 4
  return { P: root, p: other, i: other - 1, m: other - 2 }
}

/** The notes of each step, or undefined if this chord does not have the strings for it */
function stepsOn(shape: ChordShape, pick: Picking): { finger: Finger; string: number; fret: number }[][] | undefined {
  const strings = hand(shape, pick)
  const held = shapePositions(shape)
  if (strings.P! < 4) return undefined
  let fits = true
  const steps = pick.steps.split(' ').map((step) => (step === '-' ? [] : [...step].flatMap((letter) => {
    const position = held.find((p) => p.string === strings[letter])
    if (!position) fits = false
    return position ? [{ ...position, finger: letter.toLowerCase() as Finger }] : []
  })))
  return fits ? steps : undefined
}

export const canPick = (chords: readonly string[], pick: Picking) => chords.length > 0 && chords.every((id) => {
  const shape = parseShapeId(id)
  return shape !== undefined && stepsOn(shape, pick) !== undefined
})

export function pickId(s: PickSpec): string {
  // With a single chord these are the same thing, and should share one history.
  const barsEach = s.chords.length > 1 ? s.barsEach : 1
  return ['pick', s.steps, s.beatsPerBar, s.perBeat, s.swing && canSwing(s.perBeat) ? 'swing' : 'even', barsEach, s.chords.join(',')].join('|')
}

export function parsePickId(id: string): (PickSpec & { shapes: ChordShape[] }) | undefined {
  const [kind, steps, beats, perBeat, feel, each, list, ...rest] = id.split('|')
  if (kind !== 'pick' || !list || rest.length) return undefined
  const chords = list.split(',')
  const spec = { steps: steps!, beatsPerBar: Number(beats), perBeat: Number(perBeat), swing: feel === 'swing', chords, barsEach: Number(each) }
  if (!findPicking(spec) || chords.length > MAX_CHORDS || !PICK_BARS.includes(spec.barsEach) || !canPick(chords, spec)) return undefined
  // Anything written differently would split one history in two.
  return pickId(spec) === id ? { ...spec, shapes: chords.map((c) => parseShapeId(c)!) } : undefined
}

/** The thumb carries the beat. */
const GAIN = { thumb: 0.85, finger: 0.65 }

export function pickPattern(spec: PickSpec): Pattern {
  const parsed = parsePickId(pickId(spec))
  if (!parsed) throw new Error('This picking pattern cannot be played on these chords.')
  const { shapes, beatsPerBar, perBeat, swing, barsEach } = parsed
  const bars = shapes.length * barsEach
  const notes = Array.from({ length: bars }, (_, bar) => stepsOn(shapes[Math.floor(bar / barsEach)]!, parsed)!
    .flatMap((step, i) => step.map((n): TabNote => ({
      ...n, beat: bar * beatsPerBar + stepBeat(i, { ...parsed, swing }), duration: 0, gain: n.finger === 'p' ? GAIN.thumb : GAIN.finger,
    })))).flat()
  // Every string rings until it is played again or the chord changes.
  const chordBeats = shapes.length > 1 ? barsEach * beatsPerBar : bars * beatsPerBar
  notes.forEach((note, i) => {
    const again = notes.slice(i + 1).find((n) => n.string === note.string)?.beat ?? Infinity
    note.duration = Math.min(again, (Math.floor(note.beat / chordBeats) + 1) * chordBeats) - note.beat
  })
  return {
    id: pickId(spec),
    name: [findPicking(parsed)!.name + (swing && canSwing(perBeat) ? ', swing' : ''), shapes.map(shapeSymbol).join(' – '),
      ...(barsEach > 1 ? [`${barsEach} bars each`] : [])].join(' · '),
    beatsPerBar, bars, notes, defaultTempo: 60,
    chords: shapes.map((s, i) => ({ beat: i * barsEach * beatsPerBar, name: shapeSymbol(s) })),
  }
}

/** The fingers of each step that is not a rest, with how it is counted, such as "p" on "1" */
export const pickingSteps = (p: Picking) => p.steps.split(' ').flatMap((step, i) =>
  (step === '-' ? [] : [{ fingers: step.toLowerCase(), count: countName(i, { ...p, steps: '', swing: false }) }]))

/** A ready-made pattern on some chords */
export const pickExample = (id: string, ...chords: string[]) =>
  pickPattern({ ...PICKINGS.find((p) => p.id === id)!, swing: false, chords, barsEach: 1 })

/** What a practice session can choose from, alongside what the user has practiced */
export const PICK_EXERCISES = {
  title: 'Fingerpicking',
  patterns: [
    pickExample('thumb', 'E:min:open', 'A:min:open'), pickExample('up', 'C:maj:open', 'A:min:open'),
    pickExample('down', 'E:min:open', 'D:maj:open'), pickExample('six-eight', 'A:min:open', 'E:maj:open'),
    pickExample('rolling', 'C:maj:open', 'G:maj:open'), pickExample('pluck', 'G:maj:open', 'D:maj:open'),
    pickExample('waltz', 'G:maj:open', 'C:maj:open'), pickExample('travis-simple', 'C:maj:open'),
    pickExample('travis-in', 'C:maj:open', 'G:maj:open'), pickExample('travis-out', 'C:maj:open', 'A:min:open'),
    pickExample('travis-pinch', 'C:maj:open', 'G:maj:open', 'D:maj:open', 'A:min:open'),
  ],
}
