import { INTERVALS } from '../theory/intervals'
import { centsOff, checkRange, intervalHabits, sungName, USUAL_RANGE, voiceHabits } from '../voice/voice'
import { CLEAN_MOVE, moveHabits, moveIsRight } from '../voice/move'
import { chosen, named, pick } from './common'
import type { ExerciseDefinition, Option, QuizSettings, Rng } from './types'

const PARTS: readonly Option[] = [{ id: 'low', label: 'Low notes' }, { id: 'middle', label: 'Middle notes' }, { id: 'high', label: 'High notes' }]

const matchNote: ExerciseDefinition = {
  module: 'singing', id: 'voice-match', title: 'Match the note',
  itemsTitle: 'Parts of your range', stylesTitle: '', styles: [],
  dimensions: [{ id: 'note', title: 'Note', label: (v) => sungName(Number(v)) }],
  presets: [{ name: 'Middle only', items: ['middle'] }, { name: 'All', items: PARTS.map((p) => p.id) }],
  defaults: { items: PARTS.map((p) => p.id), styles: [], tempo: 60, tolerance: 25, anyOctave: true },
  adjustableTempo: false, showConfusions: false,
  habits: (answers) => voiceHabits(answers.map((a) => ({ part: a.itemId, cents: Number(a.answerId) }))),
  catalogue: () => [...PARTS],
  generate(settings, rng = Math.random) {
    const part = pick(chosen(PARTS, settings.items, 1), rng).id
    const { range = USUAL_RANGE, tolerance = 25, anyOctave = true } = settings
    checkRange(range)
    const all = Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i)
    const note = pick(all.filter((_, i) => PARTS[Math.floor((i * PARTS.length) / all.length)]!.id === part), rng)
    return {
      ask: 'Listen, then sing this note and hold it', itemId: part, response: 'sing', options: [], answers: [String(note)],
      sing: { target: note, tolerance, anyOctave },
      // The response is how many cents it was off.
      accepts: ([cents]) => Math.abs(Number(cents)) <= tolerance,
      events: [{ beat: 0, duration: 1.8, midi: note }], listen: true, tempo: settings.tempo,
      dimensions: { note: String(note) }, reveal: `The note was ${sungName(note)}.`,
    }
  },
}
export const responseFor = (midi: number, { target, anyOctave }: { target: number; anyOctave: boolean }) => String(Math.round(centsOff(midi, target, anyOctave)))

const DIRECTIONS: readonly Option[] = [{ id: 'ascending', label: 'Up' }, { id: 'descending', label: 'Down' }]

const INTERVAL_PRESETS = [
  { name: 'Major and perfect', items: ['M2', 'M3', 'P4', 'P5', 'M6', 'M7', 'P8'] },
  { name: 'All', items: INTERVALS.map((i) => i.id) },
]
const BY_DIRECTION = [{ id: 'direction', title: 'Direction', label: (v: string) => DIRECTIONS.find((d) => d.id === v)?.label ?? v }]

/** Two notes that can both be sung */
function pickInterval({ range = USUAL_RANGE, items, styles }: QuizSettings, rng: Rng) {
  checkRange(range)
  const wanted = chosen(named(INTERVALS), items, 1).map((o) => INTERVALS.find((i) => i.id === o.id)!)
  const fitting = wanted.filter((i) => i.semitones <= range[1] - range[0])
  if (fitting.length === 0) throw new Error('These intervals are wider than your range. Choose a smaller one.')
  const directions = DIRECTIONS.filter((d) => styles.includes(d.id))
  if (directions.length === 0) throw new Error('Choose up, down or both.')
  const interval = pick(fitting, rng)
  const direction = pick(directions, rng).id
  const up = direction === 'ascending'
  const low = range[0] + Math.floor(rng() * (range[1] - range[0] - interval.semitones + 1))
  const [from, target] = up ? [low, low + interval.semitones] as const : [low + interval.semitones, low] as const
  return {
    interval, direction, up, from, target, name: `${interval.id === 'P8' ? 'an' : 'a'} ${interval.name.toLowerCase()}`,
    reveal: `From ${sungName(from)} ${up ? 'up' : 'down'} to ${sungName(target)}.`,
  }
}

const singInterval: ExerciseDefinition = {
  module: 'singing', id: 'voice-interval', title: 'Sing the interval',
  itemsTitle: 'Intervals', stylesTitle: 'Direction', styles: DIRECTIONS, itemHelp: 'interval',
  dimensions: BY_DIRECTION,
  presets: [{ name: '4ths and 5ths', items: ['P4', 'P5'] }, ...INTERVAL_PRESETS],
  defaults: { items: ['P4', 'P5'], styles: ['ascending'], tempo: 60, tolerance: 25 },
  adjustableTempo: false, showConfusions: false,
  habits: (answers) => intervalHabits(answers.map((a) => ({ interval: a.itemId, up: a.dimensions.direction === 'ascending', cents: Number(a.answerId) }))),
  catalogue: () => named(INTERVALS),
  generate(settings, rng = Math.random) {
    const { tolerance = 25 } = settings
    const { interval, direction, up, from, target, name, reveal } = pickInterval(settings, rng)
    return {
      ask: `Sing ${name} ${up ? 'above' : 'below'} this note`, hint: 'Listen first. Then sing only the new note, and hold it.',
      itemId: interval.id, response: 'sing', options: [], answers: [String(target)],
      // Another octave would be another interval.
      sing: { target, tolerance, anyOctave: false, from },
      accepts: ([cents]) => Math.abs(Number(cents)) <= tolerance,
      events: [{ beat: 0, duration: 1.8, midi: from }], after: [{ beat: 0, duration: 1, midi: from }, { beat: 1, duration: 1.8, midi: target }],
      listen: true, tempo: settings.tempo, dimensions: { direction }, reveal,
    }
  },
}

const moveBetween: ExerciseDefinition = {
  module: 'singing', id: 'voice-move', title: 'Move between notes',
  itemsTitle: 'Intervals', stylesTitle: 'Direction', styles: DIRECTIONS, itemHelp: 'interval',
  dimensions: BY_DIRECTION,
  presets: [{ name: 'Up to a 3rd', items: ['m2', 'M2', 'm3', 'M3'] }, ...INTERVAL_PRESETS],
  defaults: { items: ['m2', 'M2', 'm3', 'M3'], styles: DIRECTIONS.map((d) => d.id), tempo: 60, tolerance: 25, cleanMove: CLEAN_MOVE },
  adjustableTempo: false, showConfusions: false,
  habits: (answers) => moveHabits(answers.map((a) => ({ interval: a.itemId, up: a.dimensions.direction === 'ascending', response: a.answerId }))),
  catalogue: () => named(INTERVALS),
  generate(settings, rng = Math.random) {
    const { tolerance = 25, cleanMove = CLEAN_MOVE } = settings
    const { interval, direction, up, from, target, name, reveal } = pickInterval(settings, rng)
    return {
      ask: `Sing both notes: ${name} ${up ? 'up' : 'down'}`,
      hint: 'Listen first. Hold the first note, then go straight to the second and hold it. Do not slide.',
      itemId: interval.id, response: 'sing', options: [], answers: [String(target)],
      sing: { target, tolerance, anyOctave: false, from, move: cleanMove },
      accepts: (response) => moveIsRight(response, tolerance),
      events: [{ beat: 0, duration: 1.2, midi: from }, { beat: 1.2, duration: 1.6, midi: target }],
      listen: true, tempo: settings.tempo, dimensions: { direction }, reveal,
    }
  },
}

export const SINGING_EXERCISES: readonly ExerciseDefinition[] = [matchNote, singInterval, moveBetween]
