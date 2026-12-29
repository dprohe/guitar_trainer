import type { NoteEvent } from '../events'
import { CHORDS, chordType } from '../theory/chords'
import { INTERVALS } from '../theory/intervals'
import { COMMON_ROOTS, parseNote, pitchName, spell, toMidi, transpose, type Note } from '../theory/notes'
import { PITCHES } from '../theory/pitches'
import { parseProgression, progressionLabel, realize } from '../theory/numerals'
import { PROGRESSIONS } from '../theory/progressions'
import { SCALES } from '../theory/scales'
import { chosen, named, pick } from './common'
import type { ExerciseDefinition, Option, Question, QuizSettings, Rng } from './types'

export type EarExercise = 'interval' | 'chord' | 'scale' | 'progression' | 'pitch'
type PlayStyle = 'ascending' | 'descending' | 'together'

const STYLE_LABELS: Record<PlayStyle, string> = {
  ascending: 'One at a time, going up',
  descending: 'One at a time, going down',
  together: 'All together',
}

const define = (
  id: EarExercise,
  title: string,
  styles: PlayStyle[],
  presets: { name: string; items: string[] }[],
  tempo: number,
): ExerciseDefinition => ({
  module: 'ear', id, title, presets,
  itemsTitle: 'Include', stylesTitle: 'Play the notes',
  styles: styles.map((s) => ({ id: s, label: STYLE_LABELS[s] })),
  dimensions: [id === 'pitch'
    ? { id: 'octave', title: 'Octave', label: (v) => `Octave ${v}` }
    : { id: 'style', title: 'Playback', label: (v) => STYLE_LABELS[v as PlayStyle] ?? v }],
  adjustableTempo: id !== 'pitch', showConfusions: true, ...(id !== 'pitch' && { itemHelp: id }),
  catalogue: (custom) => catalogue(id, custom),
  generate: (settings, rng, custom) => generateQuestion(id, settings, rng, custom),
  defaults: { items: [...presets[0]!.items], styles: styles.slice(0, 1), tempo },
})

const PROMPTS: Record<EarExercise, string> = {
  interval: 'Which interval is this?',
  chord: 'What type of chord is this?',
  scale: 'Which scale is this?',
  progression: 'Which progression is this?',
  pitch: 'Which note is this?',
}

export const EAR_EXERCISES: Record<EarExercise, ExerciseDefinition> = {
  interval: define('interval', 'Intervals',
    ['ascending', 'descending', 'together'], [
      { name: '4ths and 5ths', items: ['P4', 'P5'] },
      { name: 'Major and perfect', items: ['M2', 'M3', 'P4', 'P5', 'M6', 'M7', 'P8'] },
      { name: 'All', items: INTERVALS.map((i) => i.id) },
    ], 80),
  chord: define('chord', 'Chords',
    ['together', 'ascending', 'descending'], [
      { name: 'Major and minor', items: ['maj', 'min'] },
      { name: 'Triads', items: ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'] },
      { name: 'Sevenths', items: ['7', 'maj7', 'm7', 'mMaj7', 'm7b5', 'dim7'] },
      { name: 'Extended', items: ['add9', '9', 'maj9', 'm9', '7#9', '13'] },
      { name: 'All', items: CHORDS.map((c) => c.id) },
    ], 100),
  scale: define('scale', 'Scales',
    ['ascending', 'descending'], [
      { name: 'Major and minor', items: ['ionian', 'aeolian'] },
      { name: 'Minor types', items: ['aeolian', 'harmonicMinor', 'melodicMinor'] },
      { name: 'Pentatonic and blues', items: ['majorPentatonic', 'minorPentatonic', 'blues'] },
      { name: 'Modes', items: ['ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian'] },
      { name: 'All', items: SCALES.map((s) => s.id) },
    ], 120),
  progression: define('progression', 'Progressions',
    ['together', 'ascending'], [
      { name: 'Two chords', items: ['I -> IV', 'I -> V', 'I -> vi'] },
      ...['Major', 'Minor', 'Modal', 'Blues and rock'].map((name) => ({
        name, items: PROGRESSIONS.filter((p) => p.group === name).map((p) => p.id),
      })),
      { name: 'All', items: PROGRESSIONS.map((p) => p.id) },
    ], 100),
  pitch: define('pitch', 'Single notes', ['ascending'], [
    { name: 'Natural notes', items: ['C', 'D', 'E', 'F', 'G', 'A', 'B'] },
    { name: 'All', items: PITCHES.map((p) => p.id) },
  ], 60),
}

/** Everything that can be asked. `custom` holds user-defined progressions. */
export function catalogue(exercise: EarExercise, custom: readonly string[] = []): Option[] {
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
  const options = chosen(catalogue(exercise, custom), settings.items, 2)
  const allowed = EAR_EXERCISES[exercise].styles.map((s) => s.id as PlayStyle)
    .filter((s) => settings.styles.includes(s))
  if (allowed.length === 0) throw new Error('Choose at least one way to play the notes.')

  // Repeats are allowed: excluding the previous answer would give the next one away.
  const answerId = pick(options, rng).id
  const style = pick(allowed, rng)
  const base = {
    ask: PROMPTS[exercise], itemId: answerId, response: 'choice' as const, options, answers: [answerId],
    listen: true, tempo: settings.tempo, dimensions: { style },
  }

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
