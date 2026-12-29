import { CHORDS, chordType } from '../theory/chords'
import { parseDegree, pitchName, spell, toMidi, type Note } from '../theory/notes'
import { PITCHES, pitchIdOf } from '../theory/pitches'
import { SCALES, type ScaleType } from '../theory/scales'
import { drawShape, nameShape } from './chordShapes'
import { chordChoices, chosen, inOrder, named, pick, readableRoot, shuffle, together } from './common'
import type { Dimension, ExerciseDefinition, Option, Preset } from './types'

// A power chord is not a full chord, and a chromatic scale has nothing to work out.
const THEORY_CHORDS = CHORDS.filter((c) => c.id !== '5')
const THEORY_SCALES = SCALES.filter((s) => s.id !== 'chromatic')
const SEVEN_NOTE = THEORY_SCALES.filter((s) => s.degrees.length === 7)

const MODES = ['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian']
const MAJOR_MINOR: Preset = { name: 'Major and minor', items: ['ionian', 'aeolian'] }
const SCALE_PRESETS: Preset[] = [
  MAJOR_MINOR,
  { name: 'Modes', items: MODES },
  { name: 'Minor types', items: ['aeolian', 'harmonicMinor', 'melodicMinor'] },
  { name: 'Pentatonic and blues', items: ['majorPentatonic', 'minorPentatonic', 'blues'] },
  { name: 'All', items: THEORY_SCALES.map((s) => s.id) },
]
const CHORD_PRESETS: Preset[] = [
  { name: 'Triads', items: ['maj', 'min', 'dim', 'aug'] },
  { name: 'Sevenths', items: ['7', 'maj7', 'm7', 'mMaj7', 'm7b5', 'dim7'] },
  { name: 'Extended', items: ['add9', '9', 'maj9', 'm9', '7#9', '13'] },
  { name: 'All', items: THEORY_CHORDS.map((c) => c.id) },
]
const QUALITIES = ['maj', 'min', 'dim', 'aug'].map(chordType)
const BY_DEGREE: Dimension = { id: 'degree', title: 'Scale degree', label: (v) => v }

const names = (notes: readonly Note[]) => notes.map(pitchName)
const scaleById = (id: string) => SCALES.find((s) => s.id === id)!
const title = (root: Note, scale: ScaleType) => `${pitchName(root)} ${scale.name}`
const playScale = (root: Note, scale: ScaleType) =>
  inOrder(spell(root, [...scale.degrees, '8']).map(toMidi))

const exercise = (
  base: Pick<ExerciseDefinition, 'id' | 'title' | 'itemsTitle' | 'presets' | 'catalogue' | 'generate'>
    & Partial<ExerciseDefinition>,
): ExerciseDefinition => ({
  module: 'theory', stylesTitle: '', styles: [], dimensions: [], adjustableTempo: false, showConfusions: false,
  defaults: { items: base.presets[0]!.items, styles: base.styles?.[0] ? [base.styles[0].id] : [], tempo: 160 },
  ...base,
})

const nameChord = exercise({
  id: 'theory-chord', title: 'Name the chord', itemsTitle: 'Chord types', presets: CHORD_PRESETS,
  stylesTitle: 'Show the notes',
  styles: [{ id: 'root', label: 'Root first' }, { id: 'mixed', label: 'In any order' }],
  dimensions: [{ id: 'style', title: 'Order', label: (v) => (v === 'root' ? 'Root first' : 'In any order') }],
  showConfusions: true,
  itemHelp: 'chord', catalogue: () => named(THEORY_CHORDS),
  generate(settings, rng = Math.random) {
    const types = chosen(named(THEORY_CHORDS), settings.items, 1).map((o) => chordType(o.id))
    const styles = ['root', 'mixed'].filter((s) => settings.styles.includes(s))
    if (styles.length === 0) throw new Error('Choose at least one order.')
    const type = pick(types, rng)
    const root = readableRoot(type.degrees, rng)
    const notes = spell(root, type.degrees)
    const style = pick(styles, rng)
    return {
      ask: 'Which chord do these notes make?', itemId: type.id, response: 'choice',
      ...chordChoices(root, type, types, rng),
      notes: names(style === 'root' ? notes : shuffle(notes, rng)),
      events: together(notes.map(toMidi)), listen: false, tempo: settings.tempo, dimensions: { style },
      reveal: `${pitchName(root)} ${type.name.toLowerCase()}: ${names(notes).join(' ')} (${type.degrees.join(' ')})`,
    }
  },
})

const nameScale = exercise({
  id: 'theory-scale', title: 'Name the scale', itemsTitle: 'Scales', presets: SCALE_PRESETS, showConfusions: true,
  itemHelp: 'scale', catalogue: () => named(THEORY_SCALES),
  generate(settings, rng = Math.random) {
    const options = chosen(named(THEORY_SCALES), settings.items, 2)
    const scale = scaleById(pick(options, rng).id)
    const root = readableRoot(scale.degrees, rng)
    return {
      ask: 'Which scale or mode is this?', itemId: scale.id, response: 'choice', options, answers: [scale.id],
      notes: names(spell(root, scale.degrees)), events: playScale(root, scale), listen: false,
      tempo: settings.tempo, dimensions: {}, reveal: `${title(root, scale)}: ${scale.degrees.join(' ')}`,
    }
  },
})

/** All twelve notes, spelled to match the scale they are offered for. */
function spelledPitches(scale: readonly Note[]): Option[] {
  const inScale = new Map(scale.map((n) => [pitchIdOf(n), pitchName(n)]))
  const flats = scale.some((n) => n.accidental < 0)
  return PITCHES.map(({ id, label }) => {
    const [sharp, flat] = label.split(' / ')
    return { id, label: inScale.get(id) ?? (flats ? flat ?? sharp! : sharp!) }
  })
}

const missingNote = exercise({
  id: 'theory-missing', title: 'Missing note', itemsTitle: 'Scales', presets: SCALE_PRESETS, dimensions: [BY_DEGREE],
  itemHelp: 'scale', catalogue: () => named(THEORY_SCALES),
  generate(settings, rng = Math.random) {
    const scale = scaleById(pick(chosen(named(THEORY_SCALES), settings.items, 1), rng).id)
    const root = readableRoot(scale.degrees, rng)
    const notes = spell(root, scale.degrees)
    // Never the root, which the question already names.
    const index = 1 + Math.floor(rng() * (notes.length - 1))
    return {
      ask: `Which note is missing from ${title(root, scale)}?`, itemId: scale.id, response: 'choice',
      options: spelledPitches(notes), answers: [pitchIdOf(notes[index]!)],
      notes: names(notes).map((n, i) => (i === index ? '?' : n)),
      events: playScale(root, scale), listen: false, tempo: settings.tempo,
      dimensions: { degree: scale.degrees[index]! },
      reveal: `${names(notes).join(' ')} (the ${scale.degrees[index]} is ${pitchName(notes[index]!)})`,
    }
  },
})

const writeScale = exercise({
  id: 'theory-write-scale', title: 'Write a scale', itemsTitle: 'Scales', presets: SCALE_PRESETS,
  itemHelp: 'scale', catalogue: () => named(THEORY_SCALES),
  generate(settings, rng = Math.random) {
    const scale = scaleById(pick(chosen(named(THEORY_SCALES), settings.items, 1), rng).id)
    const root = readableRoot(scale.degrees, rng)
    const notes = spell(root, scale.degrees)
    return {
      ask: `Pick every note in ${title(root, scale)}`, itemId: scale.id, response: 'notes',
      options: [...PITCHES], answers: notes.map(pitchIdOf), events: playScale(root, scale), listen: false,
      tempo: settings.tempo, dimensions: {}, reveal: `${names(notes).join(' ')} (${scale.degrees.join(' ')})`,
    }
  },
})

const writeChord = exercise({
  id: 'theory-write-chord', title: 'Write a chord', itemsTitle: 'Chord types', presets: CHORD_PRESETS,
  itemHelp: 'chord', catalogue: () => named(THEORY_CHORDS),
  generate(settings, rng = Math.random) {
    const type = chordType(pick(chosen(named(THEORY_CHORDS), settings.items, 1), rng).id)
    const root = readableRoot(type.degrees, rng)
    const notes = spell(root, type.degrees)
    return {
      ask: `Pick every note in ${pitchName(root)} ${type.name.toLowerCase()}`, itemId: type.id, response: 'notes',
      options: [...PITCHES], answers: notes.map(pitchIdOf), events: together(notes.map(toMidi)), listen: false,
      tempo: settings.tempo, dimensions: {}, reveal: `${names(notes).join(' ')} (${type.degrees.join(' ')})`,
    }
  },
})

/** The triad built on one degree of a seven-note scale, by stacking thirds. */
export function triadInScale(scale: ScaleType, index: number) {
  const semitone = (i: number) => parseDegree(scale.degrees[i % 7]!).semitones + 12 * Math.floor(i / 7)
  const shape = [2, 4].map((step) => semitone(index + step) - semitone(index))
  const found = QUALITIES.find((q) => q.degrees.slice(1).every((d, i) => parseDegree(d).semitones === shape[i]))
  if (!found) throw new Error(`No simple triad on degree ${index + 1} of ${scale.name}`)
  return found
}

const chordInKey = exercise({
  id: 'theory-key', title: 'Chords in a key', itemsTitle: 'Scales', dimensions: [BY_DEGREE],
  presets: [MAJOR_MINOR, { name: 'Modes', items: MODES }, { name: 'All', items: SEVEN_NOTE.map((s) => s.id) }],
  itemHelp: 'scale', catalogue: () => named(SEVEN_NOTE),
  generate(settings, rng = Math.random) {
    const scale = scaleById(pick(chosen(named(SEVEN_NOTE), settings.items, 1), rng).id)
    const root = readableRoot(scale.degrees, rng)
    const index = Math.floor(rng() * 7)
    const quality = triadInScale(scale, index)
    const chordRoot = spell(root, scale.degrees)[index]!
    const notes = spell(chordRoot, quality.degrees)
    return {
      ask: `In ${title(root, scale)}, what is the ${pitchName(chordRoot)} chord?`, itemId: scale.id,
      response: 'choice', options: named(QUALITIES), answers: [quality.id],
      events: together(notes.map(toMidi)), listen: false, tempo: settings.tempo,
      dimensions: { degree: scale.degrees[index]! },
      reveal: `${pitchName(chordRoot)} ${quality.name.toLowerCase()}: ${names(notes).join(' ')}`,
    }
  },
})

export const THEORY_EXERCISES: readonly ExerciseDefinition[] = [
  nameChord, nameShape, drawShape, nameScale, missingNote, writeScale, writeChord, chordInKey,
]
