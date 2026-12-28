import type { NoteEvent } from '../events'
import { CHORDS, chordType } from '../theory/chords'
import { INTERVALS } from '../theory/intervals'
import { COMMON_ROOTS, parseNote, pitchName, spell, toMidi, transpose, type Note } from '../theory/notes'
import { parseProgression, progressionLabel, realize } from '../theory/numerals'
import { PROGRESSIONS } from '../theory/progressions'
import { SCALES } from '../theory/scales'
import type { EarExercise, ExerciseDefinition, Option, PlayStyle, Question, QuizSettings, Rng } from './types'

const PITCHES: readonly Option[] = [
  'C', 'C# / Db', 'D', 'D# / Eb', 'E', 'F', 'F# / Gb', 'G', 'G# / Ab', 'A', 'A# / Bb', 'B',
].map((label) => ({ id: label.split(' ')[0]!, label }))

const define = (
  id: EarExercise,
  title: string,
  prompt: string,
  styles: PlayStyle[],
  presets: { name: string; items: string[] }[],
  tempo: number,
): ExerciseDefinition => ({
  module: 'ear', id, title, prompt, styles, presets,
  defaults: { items: [...presets[0]!.items], styles: [styles[0]!], tempo },
})

export const EAR_EXERCISES: Record<EarExercise, ExerciseDefinition> = {
  interval: define('interval', 'Intervals', 'Which interval is this?',
    ['ascending', 'descending', 'together'], [
      { name: '4ths and 5ths', items: ['P4', 'P5'] },
      { name: 'Major and perfect', items: ['M2', 'M3', 'P4', 'P5', 'M6', 'M7', 'P8'] },
      { name: 'All', items: INTERVALS.map((i) => i.id) },
    ], 80),
  chord: define('chord', 'Chords', 'What type of chord is this?',
    ['together', 'ascending', 'descending'], [
      { name: 'Major and minor', items: ['maj', 'min'] },
      { name: 'Triads', items: ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'] },
      { name: 'Sevenths', items: ['7', 'maj7', 'm7', 'mMaj7', 'm7b5', 'dim7'] },
      { name: 'Extended', items: ['add9', '9', 'maj9', 'm9', '7#9', '13'] },
      { name: 'All', items: CHORDS.map((c) => c.id) },
    ], 100),
  scale: define('scale', 'Scales', 'Which scale is this?',
    ['ascending', 'descending'], [
      { name: 'Major and minor', items: ['ionian', 'aeolian'] },
      { name: 'Minor types', items: ['aeolian', 'harmonicMinor', 'melodicMinor'] },
      { name: 'Pentatonic and blues', items: ['majorPentatonic', 'minorPentatonic', 'blues'] },
      { name: 'Modes', items: ['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian'] },
      { name: 'All', items: SCALES.map((s) => s.id) },
    ], 120),
  progression: define('progression', 'Progressions', 'Which progression is this?',
    ['together', 'ascending'], [
      { name: 'Two chords', items: ['I -> IV', 'I -> V', 'I -> vi'] },
      ...['Major', 'Minor', 'Modal', 'Blues and rock'].map((name) => ({
        name, items: PROGRESSIONS.filter((p) => p.group === name).map((p) => p.id),
      })),
      { name: 'All', items: PROGRESSIONS.map((p) => p.id) },
    ], 100),
  pitch: define('pitch', 'Single notes', 'Which note is this?', ['ascending'], [
    { name: 'Natural notes', items: ['C', 'D', 'E', 'F', 'G', 'A', 'B'] },
    { name: 'All', items: PITCHES.map((p) => p.id) },
  ], 60),
}

/** Everything that can be asked. `custom` holds user-defined progressions. */
export function catalogue(exercise: EarExercise, custom: readonly string[] = []): Option[] {
  const named = (list: readonly { id: string; name: string }[]) =>
    list.map(({ id, name }) => ({ id, label: name }))
  switch (exercise) {
    case 'interval': return named(INTERVALS)
    case 'chord': return named(CHORDS)
    case 'scale': return named(SCALES)
    case 'pitch': return [...PITCHES]
    case 'progression':
      return [...PROGRESSIONS.map((p) => p.id), ...custom]
        .map((id) => ({ id, label: progressionLabel(parseProgression(id)) }))
  }
}

function pick<T>(list: readonly T[], rng: Rng): T {
  const item = list[Math.floor(rng() * list.length)]
  if (item === undefined) throw new Error('Nothing to choose from')
  return item
}

/** A random root, with a common spelling, whose MIDI number is in [low, low + 11]. */
function randomRoot(low: number, rng: Rng): Note {
  const root = parseNote(pick(COMMON_ROOTS, rng))
  while (toMidi(root) > low + 11) root.octave--
  while (toMidi(root) < low) root.octave++
  return root
}

function arrange(notes: readonly Note[], style: PlayStyle, step: number, hold: number): NoteEvent[] {
  const midi = notes.map(toMidi)
  if (style === 'together') return midi.map((m) => ({ beat: 0, duration: hold, midi: m }))
  if (style === 'descending') midi.reverse()
  return midi.map((m, i) => ({
    beat: i * step, duration: i === midi.length - 1 ? Math.max(step, 1) : step, midi: m,
  }))
}

const names = (notes: readonly Note[]) => notes.map(pitchName).join(' ')

export function generateQuestion(
  exercise: EarExercise, settings: QuizSettings, rng: Rng = Math.random, custom: readonly string[] = [],
): Question {
  const options = catalogue(exercise, custom).filter((o) => settings.items.includes(o.id))
  if (options.length < 2) throw new Error('Choose at least two items to practice')
  const allowed = EAR_EXERCISES[exercise].styles.filter((s) => settings.styles.includes(s))
  if (allowed.length === 0) throw new Error('Choose at least one way to play the notes')

  // Repeats are allowed: excluding the previous answer would give the next one away.
  const answerId = pick(options, rng).id
  const style = pick(allowed, rng)
  const base = { answerId, options, tempo: settings.tempo, dimensions: { style } }

  switch (exercise) {
    case 'interval': {
      const low = randomRoot(48, rng)
      const notes = [low, transpose(low, INTERVALS.find((i) => i.id === answerId)!)]
      return {
        ...base, events: arrange(notes, style, 1, 2),
        reveal: names(style === 'descending' ? [...notes].reverse() : notes),
      }
    }
    case 'chord': {
      const notes = spell(randomRoot(45, rng), chordType(answerId).degrees)
      return { ...base, events: arrange(notes, style, 0.5, 3), reveal: names(notes) }
    }
    case 'scale': {
      const root = randomRoot(48, rng)
      const notes = spell(root, [...SCALES.find((s) => s.id === answerId)!.degrees, '8'])
      return { ...base, events: arrange(notes, style, 0.5, 1), reveal: names(notes) }
    }
    case 'progression': {
      const tonic = randomRoot(48, rng)
      const chords = parseProgression(answerId)
      const voiced = realize(chords, tonic)
      const beats = 2
      const events = voiced.flatMap((notes, i) =>
        notes.map((n, j): NoteEvent => {
          const offset = style === 'together' ? 0 : (j * beats) / notes.length
          return { beat: i * beats + offset, duration: beats - offset, midi: toMidi(n) }
        }))
      return { ...base, events, reveal: `Key of ${pitchName(tonic)}: ${voiced.map(names).join(' | ')}` }
    }
    case 'pitch': {
      const index = PITCHES.findIndex((p) => p.id === answerId)
      const octave = pick([3, 4], rng)
      return {
        ...base, dimensions: { octave: String(octave) },
        events: [{ beat: 0, duration: 2, midi: 12 * (octave + 1) + index }],
        reveal: `${PITCHES[index]!.label}, octave ${octave}`,
      }
    }
  }
}
