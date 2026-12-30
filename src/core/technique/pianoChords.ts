import { chordType } from '../theory/chords'
import { COMMON_ROOTS, parseNote, pitchName, spell, type Note } from '../theory/notes'
import type { Pattern } from './patterns'
import { fifthsOf, isBlack, pianoPattern, type Finger, type Hand, type KeyNote } from './piano'
import { climb, firstRoots, HANDS, rootName, run, type Hands } from './pianoScales'

export type ChordForm = 'blocked' | 'broken' | 'arpeggio'
export const CHORD_FORMS: readonly { id: ChordForm; name: string }[] = [
  { id: 'blocked', name: 'Inversions, notes together' }, { id: 'broken', name: 'Inversions, one note after another' }, { id: 'arpeggio', name: 'Arpeggio over two octaves' },
]
export const PIANO_CHORDS = ['maj', 'min', 'dim', 'aug', '7', 'maj7', 'm7', 'm7b5', 'dim7'] as const
const MINOR: readonly string[] = ['min', 'dim', 'm7', 'm7b5', 'dim7']
/** Its key is written like that of a minor chord. */
export const isMinorChord = (chord: string) => MINOR.includes(chord)
/** Arpeggios have fingerings that depend on the key; these are known for major and minor only. */
export const formsFor = (chord: string) => CHORD_FORMS.filter((f) => f.id !== 'arpeggio' || chord === 'maj' || chord === 'min')

export interface PianoChord { root: string; chord: string; form: ChordForm; hands: Hands }
export const FIRST_PIANO_CHORD: PianoChord = { root: 'C', chord: 'maj', form: 'blocked', hands: 'both' }

export const pianoChordId = (c: PianoChord) => `piano|chord|${rootName(c.root, MINOR.includes(c.chord))}|${c.chord}|${c.form}|${c.hands}`
export function parsePianoChordId(id: string): PianoChord | undefined {
  const [piano, kind, root, chord, form, hands] = id.split('|')
  if (piano !== 'piano' || kind !== 'chord' || !COMMON_ROOTS.some((r) => rootName(r, MINOR.includes(chord!)) === root) || !PIANO_CHORDS.some((c) => c === chord)
    || !formsFor(chord!).some((f) => f.id === form) || !HANDS.some((h) => h.id === hands)) return undefined
  return { root: root!, chord: chord!, form: form as ChordForm, hands: hands as Hands }
}

const fingers = (text: string) => [...text].map(Number) as Finger[]
/** For each inversion, from low to high */
const TRIADS: Record<Hand, readonly string[]> = { R: ['135', '125', '135'], L: ['531', '531', '521'] }
const SEVENTHS: Record<Hand, string> = { R: '1235', L: '5321' }

function inversions(hand: Hand, root: Note, degrees: readonly string[], form: ChordForm): KeyNote[] {
  const notes = climb(root, degrees, 2)
  const size = degrees.length
  const order = [...Array(size + 1).keys(), ...[...Array(size).keys()].reverse()]
  return order.flatMap((n, i) => {
    const chord = notes.slice(n, n + size)
    const used = fingers(size === 3 ? TRIADS[hand][n % 3]! : SEVENTHS[hand])
    // The last one is held until the end of the bar.
    const last = i === order.length - 1
    return chord.map((note, k): KeyNote => (form === 'broken' && !last
      ? { hand, note, finger: used[k]!, beat: i + k / size, duration: 1 / size }
      : { hand, note, finger: used[k]!, beat: i, duration: last ? 4 - (i % 4) : 1 }))
  })
}

/** The thumb goes on the first white key. */
export function arpeggioFingers(root: Note, minor: boolean, hand: Hand): Finger[] {
  const [, third, fifth] = spell(root, minor ? ['1', 'b3', '5'] : ['1', '3', '5']) as [Note, Note, Note]
  if (!isBlack(root) || (isBlack(third) && isBlack(fifth))) {
    if (hand === 'R') return fingers('1231235')
    return fingers(!minor && !isBlack(root) && isBlack(third) ? '5321321' : '5421421')
  }
  if (!isBlack(third)) {
    // B flat major has two white keys. The left hand uses the upper one.
    if (hand === 'L' && !isBlack(fifth)) return fingers('3213213')
    return fingers(hand === 'R' ? '2124124' : '2142142')
  }
  return fingers(hand === 'R' ? '2312312' : '3213213')
}

export function pianoChordPattern(spec: PianoChord): Pattern {
  const minor = MINOR.includes(spec.chord)
  const root = rootName(spec.root, minor)
  const type = chordType(spec.chord)
  const arpeggio = spec.form === 'arpeggio'
  const starts = firstRoots(root, arpeggio ? 2 : 1)
  const hands = (['R', 'L'] as const).filter((h) => spec.hands === 'both' || spec.hands === h)
  const notes = hands.flatMap((hand) => (arpeggio
    ? run(hand, climb(starts[hand], type.degrees, 2), arpeggioFingers(parseNote(root), minor, hand), 3)
    : inversions(hand, starts[hand], type.degrees, spec.form)))
  const form = { blocked: 'inversions', broken: 'broken inversions', arpeggio: 'arpeggio' }[spec.form]
  return pianoPattern(pianoChordId(spec), `${pitchName(parseNote(root))} ${type.name.toLowerCase()} · ${form} · ${HANDS.find((h) => h.id === spec.hands)!.name.toLowerCase()}`,
    notes, { fifths: fifthsOf(parseNote(root), minor) })
}
