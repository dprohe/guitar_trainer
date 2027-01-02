import type { NoteEvent } from '../events'
import { inOrder } from '../quiz/common'
import { pickExample, PICKINGS, pickingSteps } from '../technique/fingerpicking'
import { SYSTEMS } from '../technique/scalePatterns'
import { midiAt } from '../theory/fretboard'
import { chordSymbol, FORMS } from '../theory/chordShapes'
import { CHORDS } from '../theory/chords'
import { INTERVALS } from '../theory/intervals'
import { parseNote, pitchName, spell, toMidi, transpose, type Note } from '../theory/notes'
import { parseProgression, progressionLabel, realize } from '../theory/numerals'
import { PROGRESSIONS } from '../theory/progressions'
import { SCALES } from '../theory/scales'
import {
  CHORD_TEXT, FINGERING_TEXT, INTERVAL_TEXT, PICKING_TEXT, PROGRESSION_TEXT, SCALE_TEXT, SHAPE_TEXT, type HelpText,
} from './text'

export type TopicKind = 'interval' | 'chord' | 'scale' | 'progression' | 'shape' | 'fingering' | 'picking'

export interface TopicRef {
  kind: TopicKind
  /** The id the exercises use, such as "maj7" */
  id: string
}

export interface Topic extends TopicRef, HelpText {
  name: string
  /** One line for comparing, such as "1 3 5 7" */
  formula?: string
  /** The notes of an example, each with its place in the formula */
  parts: { note: string; role: string }[]
  /** What the example is, such as "C major 7" */
  example?: string
  /** Empty if there is nothing to hear */
  events: NoteEvent[]
  tempo: number
}

export const KINDS: Record<TopicKind, { title: string; intro: string }> = {
  interval: {
    title: 'Intervals',
    intro: 'An interval is the distance between two notes, counted in half steps. One half step is one fret.',
  },
  chord: {
    title: 'Chords',
    intro: 'The numbers count up the major scale from the root: 1 is the root, 3 the 3rd, and so on. b lowers a note by one fret and # raises it. '
      + 'With 7th chords, two things vary. The 3rd makes the chord major (3) or minor (b3), and the 7th is major (7) or minor (b7). '
      + 'That gives major 7 (3 and 7), dominant 7 (3 and b7), minor 7 (b3 and b7) and minor major 7 (b3 and 7).',
  },
  scale: {
    title: 'Scales and modes',
    intro: 'The numbers compare each scale with the major scale on the same root: b is one fret lower and # one fret higher. '
      + 'The modes are the seven scales you get by starting the major scale from each of its notes.',
  },
  progression: {
    title: 'Progressions',
    intro: 'Roman numerals say which note of the major scale a chord is built on. Capitals are major and lower case is minor. '
      + 'b means the chord is one fret lower, and ø means half-diminished.',
  },
  shape: {
    title: 'Chord shapes',
    intro: 'The same chord can be played in several places. Movable shapes are named after the open chord they look like, not after the chord you hear.',
  },
  fingering: { title: 'Scale fingerings', intro: 'Three common ways to divide a scale into shapes on the neck.' },
  picking: {
    title: 'Fingerpicking',
    intro: 'The fingers of the picking hand have letters, from their Spanish names: p is the thumb, i the index finger, m the middle finger and a the ring finger. '
      + 'The little finger is not used. The thumb plays the three thick strings, and each finger has a string of its own: i the G string, m the B string and a the high E string. '
      + 'The thumb starts on the lowest note of the chord, usually its root: the low E string for E and G chords, the A string for A and C, and the D string for D. In patterns with two bass strings, the whole hand moves over by one string on D chords. '
      + 'Letters written together, such as pm, are played at the same time.',
  },
}

const ROOT = parseNote('C3')
const names = (notes: readonly Note[]) => notes.map(pitchName)
const roles = (notes: readonly Note[], degrees: readonly string[]) =>
  names(notes).map((note, i) => ({ note, role: degrees[i]! }))

/** One note after another, and then all of them at once. */
function apartAndTogether(notes: readonly Note[], step: number): NoteEvent[] {
  const midi = notes.map(toMidi)
  const start = midi.length * step + 0.5
  return [...inOrder(midi, step), ...midi.map((m) => ({ beat: start, duration: 3, midi: m }))]
}

/** Where to find the higher note, worked out for strings tuned a 4th apart. */
function onTheNeck(semitones: number): string {
  const frets = (n: number) => `${n} ${n === 1 ? 'fret' : 'frets'}`
  if (semitones < 4) return `${frets(semitones)} higher on the same string`
  const strings = semitones < 9 ? 1 : 2
  const shift = semitones - 5 * strings
  return `${strings === 1 ? 'on the next thinner string' : 'two strings over'}, ${
    shift === 0 ? 'at the same fret' : `${frets(Math.abs(shift))} ${shift > 0 ? 'higher' : 'lower'}`}`
}

function interval(id: string): Topic | undefined {
  const found = INTERVALS.find((i) => i.id === id)
  if (!found) return undefined
  const notes = [ROOT, transpose(ROOT, found)]
  const help = INTERVAL_TEXT[id]!
  return {
    ...help, kind: 'interval', id, name: found.name,
    text: `${help.text} On the neck, the higher note is ${onTheNeck(found.semitones)}. On a guitar, add one fret when going from the G to the B string.`,
    formula: `${found.semitones} half ${found.semitones === 1 ? 'step' : 'steps'}`,
    parts: names(notes).map((note, i) => ({ note, role: i ? 'higher note' : 'lower note' })),
    example: `${found.name} up from C`, events: apartAndTogether(notes, 1), tempo: 100,
  }
}

function chord(id: string, root = 'C'): Topic | undefined {
  const found = CHORDS.find((c) => c.id === id)
  if (!found) return undefined
  const notes = spell(parseNote(`${root}3`), found.degrees)
  return {
    ...CHORD_TEXT[id]!, kind: 'chord', id, name: found.name, formula: found.degrees.join(' '),
    parts: roles(notes, found.degrees), example: `${root} ${found.name.toLowerCase()}`,
    events: apartAndTogether(notes, 0.5), tempo: 100,
  }
}

function scale(id: string): Topic | undefined {
  const found = SCALES.find((s) => s.id === id)
  if (!found) return undefined
  return {
    ...SCALE_TEXT[id]!, kind: 'scale', id, name: found.name, formula: found.degrees.join(' '),
    parts: roles(spell(ROOT, found.degrees), found.degrees), example: `C ${found.name}`,
    events: inOrder(spell(ROOT, [...found.degrees, '8']).map(toMidi)), tempo: 120,
  }
}

function progression(id: string): Topic | undefined {
  let chords
  try {
    chords = parseProgression(id)
  } catch {
    return undefined
  }
  // Minor keys are shown in A minor, which has no sharps or flats either.
  const minor = /^[iv]/.test(chords[0]!.text)
  const tonic = parseNote(minor ? 'A2' : 'C3')
  const voiced = realize(chords, tonic)
  return {
    ...PROGRESSION_TEXT[id] ?? { text: 'One of your own progressions.' },
    kind: 'progression', id, name: progressionLabel(chords),
    formula: chords.map((c, i) => chordSymbol(pitchName(voiced[i]![0]!), c.chord.id)).join(' '),
    parts: chords.map((c, i) => ({ note: chordSymbol(pitchName(voiced[i]![0]!), c.chord.id), role: c.text })),
    example: minor ? 'In A minor' : 'In C',
    events: voiced.flatMap((notes, i) => notes.map((n) => ({ beat: i * 2, duration: 2, midi: toMidi(n) }))), tempo: 100,
  }
}

/** What the explanation of a picking pattern shows and plays */
export const pickingExample = (id: string) => pickExample(id, 'C:maj:open')

const silent = { parts: [], events: [], tempo: 100 }

const FIND: Record<TopicKind, (id: string, root?: string) => Topic | undefined> = {
  interval, chord, scale, progression,
  shape: (id) => {
    const found = FORMS.find((f) => f.id === id)
    return found && { ...SHAPE_TEXT[id]!, ...silent, kind: 'shape', id, name: found.name }
  },
  picking: (id) => {
    const found = PICKINGS.find((p) => p.id === id)
    if (!found) return undefined
    const steps = pickingSteps(found)
    return {
      ...PICKING_TEXT[id]!, kind: 'picking', id, name: found.name, formula: steps.map((s) => s.fingers).join(' '),
      parts: steps.map((s) => ({ note: s.fingers, role: s.count })), example: 'On a C chord',
      events: pickingExample(id).notes.map((n) => ({ beat: n.beat, duration: n.duration, midi: midiAt(n), gain: n.gain! })), tempo: 80,
    }
  },
  fingering: (id) => {
    const found = SYSTEMS.find((s) => s.id === id)
    return found && { ...FINGERING_TEXT[id]!, ...silent, kind: 'fingering', id, name: found.name }
  },
}

/** Undefined for things that have no explanation, such as single notes. Only chords can have another root than C. */
export const topic = ({ kind, id }: TopicRef, root?: string): Topic | undefined => FIND[kind](id, root)

const IDS: Record<TopicKind, readonly { id: string }[]> = {
  interval: INTERVALS, chord: CHORDS, scale: SCALES, progression: PROGRESSIONS, shape: FORMS, fingering: SYSTEMS, picking: PICKINGS,
}
export const topicsOf = (kind: TopicKind): Topic[] => IDS[kind].map(({ id }) => FIND[kind](id)!)

/** The topic itself and those worth comparing it with. */
export const comparison = (of: Topic, root?: string): Topic[] =>
  of.compare ? [of, ...of.compare.map((id) => FIND[of.kind](id, root)!)] : []
