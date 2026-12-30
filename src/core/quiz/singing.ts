import { centsOff, checkRange, sungName, USUAL_RANGE } from '../voice/voice'
import { chosen, pick } from './common'
import type { ExerciseDefinition, Option } from './types'

const PARTS: readonly Option[] = [{ id: 'low', label: 'Low notes' }, { id: 'middle', label: 'Middle notes' }, { id: 'high', label: 'High notes' }]

const matchNote: ExerciseDefinition = {
  module: 'singing', id: 'voice-match', title: 'Match the note',
  itemsTitle: 'Parts of your range', stylesTitle: '', styles: [],
  dimensions: [{ id: 'note', title: 'Note', label: (v) => sungName(Number(v)) }],
  presets: [{ name: 'Middle only', items: ['middle'] }, { name: 'All', items: PARTS.map((p) => p.id) }],
  defaults: { items: PARTS.map((p) => p.id), styles: [], tempo: 60, tolerance: 25, anyOctave: true },
  adjustableTempo: false, showConfusions: false,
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

export const SINGING_EXERCISES: readonly ExerciseDefinition[] = [matchNote]
