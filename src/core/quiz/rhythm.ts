import type { SoundEvent } from '../events'
import { countOut, drumPart, type DrumPart } from '../technique/drums'
import { chosen, pick, shuffle } from './common'
import type { ExerciseDefinition, Option, Rng } from './types'

/** Everything that can happen within one beat. The ids say when notes begin: x is a note and . is none. */
export const BEATS: readonly { id: string; name: string }[] = [
  { id: 'x', name: 'Quarter note' }, { id: '.', name: 'Rest' },
  { id: 'xx', name: 'Two eighths' }, { id: '.x', name: 'Eighth between the beats' },
  { id: 'xxxx', name: 'Four sixteenths' }, { id: 'x.xx', name: 'Eighth and two sixteenths' }, { id: 'xxx.', name: 'Two sixteenths and an eighth' },
  { id: 'xx.x', name: 'Sixteenth, eighth, sixteenth' }, { id: 'x..x', name: 'Dotted eighth and a sixteenth' }, { id: 'xx..', name: 'Sixteenth and a dotted eighth' },
  { id: '.xxx', name: 'Sixteenth rest and three sixteenths' }, { id: '..xx', name: 'Eighth rest and two sixteenths' }, { id: '.x.x', name: 'Second and fourth sixteenth' },
  { id: '...x', name: 'Last sixteenth only' },
  { id: 'xxx', name: 'Triplet' }, { id: 'x.x', name: 'Triplet without the middle' }, { id: 'xx.', name: 'Triplet without the last' }, { id: '.xx', name: 'Triplet without the first' },
]
const ITEMS: Option[] = BEATS.map(({ id, name }) => ({ id, label: name }))
const BEATS_PER_BAR = 4
export const BEAT_PRESETS = [
  { name: 'Eighth notes', items: ['x', '.', 'xx', '.x'] },
  { name: 'Common sixteenths', items: ['x', 'xx', 'xxxx', 'x.xx', 'xxx.', 'x..x'] },
  { name: 'All sixteenths', items: BEATS.filter((b) => b.id.length === 4).map((b) => b.id) },
  { name: 'Triplets', items: ['x', 'xx', ...BEATS.filter((b) => b.id.length === 3).map((b) => b.id)] },
  { name: 'All', items: BEATS.map((b) => b.id) },
]
const label = (id: string) => ITEMS.find((i) => i.id === id)!.label
const written = (beats: readonly string[]): DrumPart => drumPart(beats.map((b) => [b.length, { SD: b }] as const))

/** Any note does, since only the rhythm matters. */
const NOTE = 64
/** Each note lasts until the next one or the end of its beat, as it is written. */
const notesOf = (part: DrumPart): SoundEvent[] => part.hits.map(({ beat }, i) => {
  const end = Math.min(Math.floor(beat + 1e-6) + 1, part.hits[i + 1]?.beat ?? Infinity)
  return { beat: BEATS_PER_BAR + beat, duration: (end - beat) * 0.9, midi: NOTE }
})
const strokesOf = (part: DrumPart): SoundEvent[] => part.hits.map((h) => ({ beat: BEATS_PER_BAR + h.beat, drum: 'snare', gain: 1 }))

/** A bar of clicks, and then the rhythm with the clicks going on */
function sounds(part: DrumPart, drums: boolean): SoundEvent[] {
  const length = part.perBeat.length
  return [
    ...Array.from({ length: BEATS_PER_BAR + length }, (_, beat): SoundEvent => ({ beat, click: beat % BEATS_PER_BAR === 0 ? 'accent' : 'beat' })),
    ...(drums ? strokesOf : notesOf)(part),
  ]
}

const shared = {
  module: 'rhythm', itemsTitle: 'What may be in a beat', stylesTitle: '', styles: [], presets: BEAT_PRESETS, adjustableTempo: true, showConfusions: true,
  catalogue: () => ITEMS,
}

const hear = (id: string, drums: boolean): ExerciseDefinition => ({
  ...shared, id, oneLine: !drums, title: 'Find what you hear',
  dimensions: [{ id: 'beat', title: 'Beat', label: (v) => `Beat ${v}` }],
  defaults: { items: [...BEAT_PRESETS[1]!.items], styles: [], tempo: 80 },
  generate(settings, rng: Rng = Math.random) {
    const items = chosen(ITEMS, settings.items, 2).map((o) => o.id)
    const right = pick(items, rng)
    const at = Math.floor(rng() * BEATS_PER_BAR)
    // The other beats are the same in every answer, so that there is one thing to listen for.
    const others = Array.from({ length: BEATS_PER_BAR }, () => pick(items.filter((i) => i !== '.'), rng))
    const choices = shuffle([right, ...shuffle(items.filter((i) => i !== right), rng).slice(0, 3)], rng)
    return {
      ask: 'Which rhythm do you hear?', hint: 'After four clicks. They differ in one beat only.', itemId: right, response: 'choice',
      options: choices.map((id) => ({ id, label: `Beat ${at + 1}: ${label(id).toLowerCase()}`, rhythm: written(others.with(at, id)) })),
      answers: [right], events: [], sounds: sounds(written(others.with(at, right)), drums), listen: true, tempo: settings.tempo,
      dimensions: { beat: String(at + 1) }, reveal: `Beat ${at + 1} is counted ${countOut(right)}`,
    }
  },
})

const count = (id: string, drums: boolean): ExerciseDefinition => ({
  ...shared, id, oneLine: !drums, title: 'Count what you read', dimensions: [],
  defaults: { items: [...BEAT_PRESETS[1]!.items], styles: [], tempo: 80 },
  generate(settings, rng: Rng = Math.random) {
    const items = chosen(ITEMS, settings.items, 2)
    const { id } = pick(items, rng)
    return {
      ask: 'How do you count this beat?', hint: 'What is in brackets is not played.', itemId: id, response: 'choice',
      options: items.map((o) => ({ id: o.id, label: countOut(o.id) })), answers: [id],
      rhythm: written([id]), events: [], sounds: sounds(written(Array(BEATS_PER_BAR).fill(id)), drums), listen: false, tempo: settings.tempo,
      dimensions: {}, reveal: `${label(id)}: ${countOut(id)}`,
    }
  },
})

/** On drums, rhythms are heard on the snare and written on its place in the staff. */
export const DRUM_RHYTHM_EXERCISES: readonly ExerciseDefinition[] = [hear('rhythm-hear', true), count('rhythm-count', true)]
/** The same for all other instruments, which share their results */
export const RHYTHM_EXERCISES: readonly ExerciseDefinition[] = [hear('rhythm-notes-hear', false), count('rhythm-notes-count', false)]
