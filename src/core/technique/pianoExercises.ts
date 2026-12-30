import { COMMON_ROOTS, MAJOR_SEMITONES, parseNote, pitchName, toMidi, transpose, type Distance, type Note } from '../theory/notes'
import type { ExerciseGroup } from './exercises'
import type { Pattern } from './patterns'
import { fifthsOf, parseHand, pianoPattern, type Finger, type KeyNote } from './piano'
import { rootName } from './pianoScales'

interface Options { fifths?: number; beatsPerBar?: number; tempo?: number; about: string; chords?: string }

function exercise(id: string, name: string, right: string | readonly KeyNote[], left: string | readonly KeyNote[], { chords, ...options }: Options): Pattern {
  const beatsPerBar = options.beatsPerBar ?? 4
  const read = (hand: 'R' | 'L', part: string | readonly KeyNote[]) => (typeof part === 'string' ? parseHand(hand, part, beatsPerBar).notes : part)
  return pianoPattern(`piano|${id}`, name, [...read('R', right), ...read('L', left)], {
    ...options,
    // One for each bar, or two with a slash between them
    ...(chords && { chords: chords.split(' ').flatMap((bar, b) => bar.split('/').map((c, i, all) => ({ beat: (b + i / all.length) * beatsPerBar, name: c }))) }),
  })
}
/** The left hand plays the same keys an octave lower. Within five keys its fingers are the mirror image. */
const below = (right: string): KeyNote[] => parseHand('R', right).notes.map((n) => ({
  ...n, hand: 'L', note: { ...n.note, octave: n.note.octave - 1 }, finger: (6 - n.finger!) as Finger,
}))
const five = (id: string, name: string, right: string, options: Options) => exercise(id, name, right, below(right), options)

/** The first exercise of The Virtuoso Pianist (1873), over one octave */
function hanon(): KeyNote[] {
  const up = [0, 2, 3, 4, 5, 4, 3, 2]
  const figures = [...Array.from({ length: 7 }, (_, k) => up.map((s) => k + s)), ...Array.from({ length: 7 }, (_, k) => up.map((s) => 11 - k - s))]
  const steps = figures.flatMap((f, i) => f.map((step, j) => ({ step, right: (i < 7 ? '12345432' : '54321234')[j]!, beat: i * 2 + j / 4, duration: 0.25 })))
  return [...steps, { step: 0, right: '1', beat: 28, duration: 4 }].flatMap(({ step, right, beat, duration }) => (['R', 'L'] as const).map((hand): KeyNote => ({
    hand, beat, duration, finger: (hand === 'R' ? Number(right) : 6 - Number(right)) as Finger,
    note: { letter: step % MAJOR_SEMITONES.length, accidental: 0, octave: (hand === 'R' ? 4 : 3) + Math.floor(step / 7) },
  })))
}

/** The ids never change, since scores are filed under them. So do the titles, which saved sessions refer to. */
export const PIANO_EXERCISES: readonly ExerciseGroup[] = [
  {
    title: 'Five fingers',
    patterns: [
      five('five-up', 'Up and down', '8: C4.1 D4.2 E4.3 F4.4 G4.5 F4.4 E4.3 D4.2 | C4.1 D4.2 E4.3 F4.4 G4.5 F4.4 E4.3 D4.2 | 1: C4.1',
        { about: 'One finger for each key. Keep the hand still and let every note sound equally loud.' }),
      five('five-thirds', 'Skipping a key', '8: C4.1 E4.3 D4.2 F4.4 E4.3 G4.5 F4.4 D4.2 | E4.3 C4.1 F4.4 D4.2 G4.5 E4.3 F4.4 D4.2 | 1: C4.1',
        { about: 'Lift each finger as the next one goes down, so that the notes join without overlapping.' }),
      five('five-weak', 'Fingers 3, 4 and 5', '8: E4.3 F4.4 G4.5 F4.4 E4.3 F4.4 G4.5 F4.4 | G4.5 F4.4 G4.5 F4.4 E4.3 F4.4 E4.3 F4.4 | 2: E4.3 C4.1',
        { about: 'The weaker fingers by themselves. Stop when the hand gets tired.', tempo: 50 }),
      five('five-minor', 'In C minor', '8: C4.1 D4.2 Eb4.3 F4.4 G4.5 F4.4 Eb4.3 D4.2 | C4.1 Eb4.3 D4.2 F4.4 Eb4.3 G4.5 F4.4 D4.2 | 1: C4.1',
        { about: 'The middle finger goes to a black key. Move the whole hand a little towards the lid.', fifths: -3 }),
      exercise('five-mirror', 'Mirror image', '8: C4.1 D4.2 E4.3 F4.4 G4.5 F4.4 E4.3 D4.2 | C4.1 E4.3 D4.2 F4.4 E4.3 G4.5 F4.4 D4.2 | 1: C4.1',
        '8: G3.1 F3.2 E3.3 D3.4 C3.5 D3.4 E3.3 F3.2 | G3.1 E3.3 F3.2 D3.4 E3.3 C3.5 D3.4 F3.2 | 1: G3.1',
        { about: 'Both hands use the same fingers and move in opposite directions.' }),
      exercise('hanon-1', 'Hanon no. 1', hanon(), [], { about: 'From The Virtuoso Pianist by Charles-Louis Hanon, over one octave. Fingers 4 and 5 stretch to skip a key.', tempo: 50 }),
    ],
  },
  {
    title: 'Hands together',
    patterns: [
      exercise('two-one', 'Two notes against one', '8: C4.1 D4.2 E4.3 F4.4 G4.5 F4.4 E4.3 D4.2 | E4.3 F4.4 G4.5 E4.3 F4.4 D4.2 E4.3 D4.2 | 1: C4.1',
        '4: C3.5 E3.3 G3.1 E3.3 | C3.5 G3.1 F3.2 G3.1 | 1: C3.5', { about: 'The left hand walks in quarter notes under eighth notes.' }),
      exercise('one-two', 'The left hand moves', '2: E4.3 G4.5 | F4.4 D4.2 | 1: E4.3',
        '8: C3.5 D3.4 E3.3 F3.2 G3.1 F3.2 E3.3 D3.4 | C3.5 E3.3 D3.4 F3.2 G3.1 F3.2 E3.3 D3.4 | 1: C3.5', { about: 'Bring out the long notes on top and keep the left hand light.' }),
      exercise('taking-turns', 'Taking turns', '8: - C4.1 - E4.3 - G4.5 - E4.3 | - D4.2 - F4.4 - G4.5 - F4.4 | 1: E4.3',
        '8: C3.5 - E3.3 - G3.1 - E3.3 - | G3.1 - F3.2 - D3.4 - G3.1 - | 1: C3.5', { about: 'The hands fill each other\'s gaps. It should sound like one player with ten fingers.' }),
      exercise('canon', 'Canon', '4: C4.1 D4.2 E4.3 G4.5 | F4.4 E4.3 D4.2 F4.4 | E4.3 G4.5 F4.4 D4.2 | 1: C4.1',
        '1: - | 4: C3.5 D3.4 E3.3 G3.1 | F3.2 E3.3 D3.4 F3.2 | 1: E3.3', { about: 'The left hand plays the same tune one bar later.' }),
      exercise('three-two', 'Three against two', '8t: C4.1 E4.3 G4.5 E4.3 G4.5 E4.3 C4.1 E4.3 G4.5 E4.3 G4.5 E4.3 | D4.1 F4.3 A4.5 F4.3 A4.5 F4.3 D4.1 F4.3 A4.5 F4.3 A4.5 F4.3 | 1: C4.1',
        '8: C3.5 G3.1 C3.5 G3.1 C3.5 G3.1 C3.5 G3.1 | D3.5 A3.1 D3.5 A3.1 D3.5 A3.1 D3.5 A3.1 | 1: C3.5',
        { about: 'Learn each hand alone first. Then count "one, two-and, three": the left hand plays on "one" and "and".', tempo: 45 }),
      exercise('dotted', 'Long and short', '8.: C4.1 16: D4.2 8.: E4.3 16: F4.4 8.: G4.5 16: F4.4 8.: E4.3 16: D4.2 | 8.: E4.3 16: C4.1 8.: F4.4 16: D4.2 2: C4.1',
        '4: C3.5 G3.1 C3.5 G3.1 | C3.5 G3.1 2: C3.5', { about: 'The short notes belong to the note after them.' }),
    ],
  },
  {
    title: 'Accompaniment',
    patterns: [
      exercise('pop-chords', 'Four chords, moving little', '1: [C4.1 E4.3 G4.5] | [B3.1 D4.2 G4.5] | [C4.1 E4.2 A4.5] | [C4.1 F4.3 A4.5]', '2: C3.1 C3.1 | G2.4 G2.4 | A2.3 A2.3 | F2.5 F2.5',
        { about: 'Each chord keeps the notes it shares with the one before, so the hand hardly moves.', chords: 'C G Am F' }),
      exercise('pop-rhythm', 'Chords in a pop rhythm', '4.: [C4.1 E4.3 G4.5] [C4.1 E4.3 G4.5] 4: [C4.1 E4.3 G4.5] | 4.: [B3.1 D4.2 G4.5] [B3.1 D4.2 G4.5] 4: [B3.1 D4.2 G4.5] | 4.: [C4.1 E4.2 A4.5] [C4.1 E4.2 A4.5] 4: [C4.1 E4.2 A4.5] | 4.: [C4.1 F4.3 A4.5] [C4.1 F4.3 A4.5] 4: [C4.1 F4.3 A4.5]',
        '1: C3.1 | G2.4 | A2.3 | F2.5', { about: 'Count in eighth notes: one-two-three, one-two-three, one-two.', chords: 'C G Am F', tempo: 70 }),
      exercise('alberti', 'Alberti bass', '1: E4.3 | D4.2 | 2: F4.4 D4.2 | 1: E4.3', '8: C3.5 G3.1 E3.3 G3.1 C3.5 G3.1 E3.3 G3.1 | B2.5 G3.1 D3.3 G3.1 B2.5 G3.1 D3.3 G3.1 | B2.5 G3.1 F3.2 G3.1 B2.5 G3.1 F3.2 G3.1 | C3.5 G3.1 E3.3 G3.1 C3.5 G3.1 E3.3 G3.1',
        { about: 'Lowest, highest, middle, highest. Let the wrist rock a little.', chords: 'C G G7 C' }),
      exercise('waltz', 'Waltz', '2.: G4.5 | F4.4 | D4.2 | E4.3', '4: C3.5 [E3.3 G3.1] [E3.3 G3.1] | D3.5 [F3.2 A3.1] [F3.2 A3.1] | B2.5 [F3.2 G3.1] [F3.2 G3.1] | C3.5 [E3.3 G3.1] [E3.3 G3.1]',
        { about: 'A firm bass note, then two light chords.', chords: 'C Dm G7 C', beatsPerBar: 3, tempo: 90 }),
      exercise('octaves', 'Octaves in the bass', '4: - [C4.1 E4.3 G4.5] - [C4.1 E4.3 G4.5] | - [C4.1 E4.2 A4.5] - [C4.1 E4.2 A4.5] | - [C4.1 F4.3 A4.5] - [C4.1 F4.3 A4.5] | - [B3.1 D4.2 G4.5] - [B3.1 D4.2 G4.5]',
        '8: C2.5 C3.1 C2.5 C3.1 C2.5 C3.1 C2.5 C3.1 | A1.5 A2.1 A1.5 A2.1 A1.5 A2.1 A1.5 A2.1 | F1.5 F2.1 F1.5 F2.1 F1.5 F2.1 F1.5 F2.1 | G1.5 G2.1 G1.5 G2.1 G1.5 G2.1 G1.5 G2.1',
        { about: 'Turn the forearm rather than reaching with the fingers. Chords fall on 2 and 4.', chords: 'C Am F G', tempo: 70 }),
      exercise('ballad', 'Ballad', '1: [E4.1 G4.3 C5.5] | [E4.1 A4.3 C5.5] | [F4.1 A4.3 C5.5] | [D4.1 G4.3 B4.5]', '8: C3.5 G3.2 C4.1 G3.2 C3.5 G3.2 C4.1 G3.2 | A2.5 E3.2 A3.1 E3.2 A2.5 E3.2 A3.1 E3.2 | F2.5 C3.2 F3.1 C3.2 F2.5 C3.2 F3.1 C3.2 | G2.5 D3.2 G3.1 D3.2 G2.5 D3.2 G3.1 D3.2',
        { about: 'Root, fifth and octave in the left hand. Hold the chords for their full length.', chords: 'C Am F G' }),
      exercise('blues', 'Blues shuffle', '4: - [E4.1 G4.2 Bb4.4] - [E4.1 G4.2 Bb4.4] | - [Eb4.1 F4.2 A4.4] - [Eb4.1 F4.2 A4.4] | - [E4.1 G4.2 Bb4.4] - [E4.1 G4.2 Bb4.4] | - [F4.1 G4.2 B4.4] - [F4.1 G4.2 B4.4]',
        '4t: [C3.5 G3.2] 8t: [C3.5 G3.2] 4t: [C3.5 A3.1] 8t: [C3.5 A3.1] 4t: [C3.5 G3.2] 8t: [C3.5 G3.2] 4t: [C3.5 A3.1] 8t: [C3.5 A3.1] | 4t: [F2.5 C3.2] 8t: [F2.5 C3.2] 4t: [F2.5 D3.1] 8t: [F2.5 D3.1] 4t: [F2.5 C3.2] 8t: [F2.5 C3.2] 4t: [F2.5 D3.1] 8t: [F2.5 D3.1] | 4t: [C3.5 G3.2] 8t: [C3.5 G3.2] 4t: [C3.5 A3.1] 8t: [C3.5 A3.1] 4t: [C3.5 G3.2] 8t: [C3.5 G3.2] 4t: [C3.5 A3.1] 8t: [C3.5 A3.1] | 4t: [G2.5 D3.2] 8t: [G2.5 D3.2] 4t: [G2.5 E3.1] 8t: [G2.5 E3.1] 4t: [G2.5 D3.2] 8t: [G2.5 D3.2] 4t: [G2.5 E3.1] 8t: [G2.5 E3.1]',
        { about: 'Long, short, long, short: the left hand swings between fifth and sixth while the little finger holds its place.', chords: 'C7 F7 C7 G7', tempo: 80 }),
      exercise('two-five-one', 'Two, five, one', '1: [F4.1 A4.3 C5.5] | [F4.1 G4.2 B4.4] | [E4.1 G4.2 B4.4] | [E4.1 G4.2 B4.4]', '1: [D3.5 C4.1] | [G2.5 F3.1] | [C3.5 B3.1] | [C3.5 B3.1]',
        { about: 'The most common chords in jazz: root and seventh below, the rest above.', chords: 'Dm7 G7 Cmaj7 Cmaj7' }),
    ],
  },
]

/** The lowest note to move an exercise down to. Below it, there are too many extra lines and some keyboards end. */
const LOWEST = toMidi(parseNote('F1'))
const ALL = PIANO_EXERCISES.flatMap((g) => g.patterns)

/** The exercise behind a pattern and the key it is in. All are written in C, and keep their old id there. */
export function exerciseKey(id: string): { base: Pattern; root: string; minor: boolean } | undefined {
  const [piano, name, key, ...more] = id.split('|')
  const base = ALL.find((p) => p.id === `${piano}|${name}`)
  if (!base || more.length > 0) return undefined
  const minor = base.piano!.fifths < 0
  const root = COMMON_ROOTS.find((r) => rootName(r, minor) === (key ?? 'C'))
  // In C there is only the id without a key.
  return root === undefined || key === 'C' ? undefined : { base, root, minor }
}

/** The same exercise in another key, moved by at most half an octave unless that would be too low. The fingers stay. */
export function inKey(base: Pattern, root: string): Pattern {
  if (root === 'C') return base
  const { fifths, notes } = base.piano!
  const name = rootName(root, fifths < 0)
  const to = parseNote(name)
  const up: Distance = { steps: to.letter, semitones: toMidi(to) - 60 }
  const down: Distance = { steps: 7 - up.steps, semitones: 12 - up.semitones }
  const lowest = Math.min(...notes.map((n) => toMidi(n.note)))
  const move = (n: Note) => (up.semitones <= 6 || lowest - down.semitones < LOWEST ? transpose(n, up) : transpose(n, down, -1))
  return {
    ...base, id: `${base.id}|${name}`, name: `${base.name.replace(/ minor$/, '').replace(/^In C$/, 'In minor')} · ${name}${fifths < 0 ? ' minor' : ''}`,
    piano: { fifths: fifths + fifthsOf(to), notes: notes.map((n) => ({ ...n, note: move(n.note) })) },
    ...(base.chords && { chords: base.chords.map((c) => {
      const [, from, kind] = /^([A-G][#b]?)(.*)$/.exec(c.name)!
      return { ...c, name: pitchName(move(parseNote(from!))) + kind }
    }) }),
  }
}
