import type { ClickEvent, DrumKind, SoundEvent } from '../events'
import type { InstrumentId } from '../instrument'
import { drumEvents, drumPart, type DrumPart, type Lanes } from '../technique/drums'
import { BASS } from '../theory/fretboard'
import { pitchName, spell, toMidi } from '../theory/notes'
import { SCALES } from '../theory/scales'
import { checkRange, USUAL_RANGE } from '../voice/voice'
import { partIsRight, type PartNote } from '../voice/part'
import { chosen, pick, readableRoot } from './common'
import { BEAT_PRESETS, BEATS } from './rhythm'
import type { ExerciseDefinition, Option, QuizSettings, Rng } from './types'

/** Something short to play or sing back by ear */
export interface Phrase {
  on: InstrumentId
  notes: readonly PartNote[]
  /** For drums, in place of the notes */
  drums?: DrumPart
  /** The drums that it can be made of, for the pads on the screen */
  pads?: readonly DrumKind[]
  /** Whole bars, in beats. The answer takes as long as the phrase. */
  length: number
  /** Cents, for a voice */
  tolerance?: number
  /** Shown as a help, if wanted */
  firstNote?: string
  key?: string
}

export const BEATS_PER_BAR = 4

/** A bar of clicks if `counted`, the phrase, and then only clicks while it is answered */
export function phraseSounds({ notes, drums, length }: Phrase, tempo: number, counted: boolean): { events: SoundEvent[]; turn: number } {
  const lead = counted ? BEATS_PER_BAR : 0
  const turn = lead + length
  const clicks = Array.from({ length: turn + length }, (_, beat): ClickEvent => ({ beat, click: beat % BEATS_PER_BAR === 0 ? 'accent' : 'beat', countIn: true }))
  const own = drums ? drumEvents(drums, tempo, length) : notes
  return { events: [...clicks, ...own.map((e) => ({ ...e, beat: e.beat + lead }))], turn }
}

/** Strokes may be this far off, in seconds. By ear, finding the note comes first, but it must be clear which one is meant. */
export function patience(notes: readonly { beat: number }[], tempo: number): number {
  const gaps = notes.slice(1).map((n, i) => ((n.beat - notes[i]!.beat) * 60) / tempo)
  return Math.min(0.25, 0.45 * Math.min(...gaps, 1))
}

/** The response, in the order in which it is saved: notes, right ones, and extra ones */
export const phraseResponse = (total: number, hit: number, extra: number) => [total, hit, extra].map(String)
export const [GOT_IT, NOT_YET] = ['right', 'wrong']
const phraseIsRight = (response: readonly string[]) =>
  (response.length === 1 ? response[0] === GOT_IT : response[0] === response[1] && response[2] === '0')

const LENGTHS = [2, 3, 4, 5, 6].map((n) => ({ id: `n${n}`, label: `${n} notes`, notes: n }))
const PHRASE_SCALES: readonly Option[] = ['majorPentatonic', 'minorPentatonic', 'ionian', 'aeolian', 'blues', 'dorian', 'mixolydian']
  .map((id) => ({ id, label: SCALES.find((s) => s.id === id)!.name }))
/** How often each distance is chosen, in steps of the scale */
const MOVES = [[0, 1], [1, 6], [2, 4], [3, 1]] as const
const TRIES = 60
/** Easy to reach: a guitar and bass in the lower half of the neck, and the right hand on a piano */
const RANGES: Record<Exclude<InstrumentId, 'drums' | 'voice'>, readonly [number, number]> = { guitar: [45, 72], bass: [28, 48], piano: [57, 79] }

/** Steps of a scale with `size` notes. 0 is the key note. */
function walk(count: number, size: number, rng: Rng): number[] {
  // Begins on the key note, or on one of the two that are near the 3rd and 5th.
  const steps = [pick([0, 0, 2, size > 5 ? 4 : 3], rng)]
  while (steps.length < count) {
    let left = rng() * MOVES.reduce((n, [, w]) => n + w, 0)
    const [by] = MOVES.find(([, w]) => (left -= w) < 0) ?? MOVES[1]
    steps.push(steps.at(-1)! + (rng() < 0.5 ? by : -by))
  }
  return steps
}

/** When each note begins, on the beats or also between them. The first is on the first beat. */
function starts(count: number, eighths: boolean, rng: Rng): { beats: number[]; length: number } {
  if (!eighths) return { beats: Array.from({ length: count }, (_, i) => i), length: count > BEATS_PER_BAR ? 2 * BEATS_PER_BAR : BEATS_PER_BAR }
  const free = Array.from({ length: 2 * BEATS_PER_BAR - 1 }, (_, i) => (i + 1) / 2)
  while (free.length > count - 1) free.splice(Math.floor(rng() * free.length), 1)
  return { beats: [0, ...free], length: BEATS_PER_BAR }
}

function makePhrase(on: Exclude<InstrumentId, 'drums'>, count: number, scale: Option, settings: QuizSettings, rng: Rng): Phrase & { reveal: string } {
  const range = on === 'voice' ? settings.range ?? USUAL_RANGE : RANGES[on]
  checkRange(range)
  const { degrees } = SCALES.find((s) => s.id === scale.id)!
  for (let tries = 0; tries < TRIES; tries++) {
    const root = readableRoot(degrees, rng)
    const notes = spell(root, degrees)
    const sung = walk(count, degrees.length, rng).map((s) => {
      const octaves = Math.floor(s / degrees.length)
      const note = notes[s - octaves * degrees.length]!
      return { ...note, octave: note.octave + octaves }
    })
    const midi = sung.map(toMidi)
    const shifts = [-3, -2, -1, 0, 1, 2, 3].map((o) => 12 * o).filter((by) => Math.min(...midi) + by >= range[0] && Math.max(...midi) + by <= range[1])
    if (shifts.length === 0) continue
    const by = pick(shifts, rng)
    const { beats, length } = starts(count, settings.eighths ?? false, rng)
    const key = `${pitchName(root)} ${scale.label.toLowerCase()}`
    return {
      on, length, notes: beats.map((beat, i) => ({ beat, duration: Math.min(1.5, (beats[i + 1] ?? length) - beat), midi: midi[i]! + by })),
      ...(on === 'voice' && { tolerance: settings.tolerance ?? 40 }),
      ...(settings.showFirst && { firstNote: pitchName(sung[0]!) }), ...(settings.showKey && { key }),
      reveal: `${sung.map(pitchName).join(' ')}, in ${key}.`,
    }
  }
  throw new Error('These phrases are wider than your range. Choose shorter ones.')
}

/** After this many right answers in a row, longer phrases are asked too. */
export const IN_A_ROW = 5
const longer = (settings: QuizSettings): { settings: QuizSettings; text: string } | undefined => {
  if (!settings.grow) return undefined
  const last = LENGTHS.findLastIndex((l) => settings.items.includes(l.id))
  const next = LENGTHS[last + 1]
  return next && { settings: { ...settings, items: [...settings.items, next.id] }, text: `${IN_A_ROW} right in a row! From now on, phrases with ${next.label} come up too.` }
}

const BY_SCALE = [{ id: 'scale', title: 'Scale', label: (v: string) => PHRASE_SCALES.find((s) => s.id === v)?.label ?? v }]
const ASK: Record<InstrumentId, string> = {
  guitar: 'Play it back', bass: 'Play it back', piano: 'Play it back', drums: 'Play it back', voice: 'Sing it back',
}

const phraseExercise = (on: Exclude<InstrumentId, 'drums'>): ExerciseDefinition => ({
  module: 'calls', id: `call-${on}`, title: 'Call and response',
  itemsTitle: 'Length', stylesTitle: 'Scales', styles: PHRASE_SCALES, styleHelp: 'scale', dimensions: BY_SCALE,
  presets: [{ name: 'Short', items: ['n2', 'n3'] }, { name: 'Medium', items: ['n3', 'n4'] }, { name: 'Long', items: ['n5', 'n6'] }],
  defaults: {
    items: ['n2', 'n3'], styles: ['majorPentatonic', 'minorPentatonic'], tempo: 70, eighths: false, showFirst: true, showKey: true, grow: true,
    ...(on === 'voice' && { tolerance: 40, range: USUAL_RANGE }),
  },
  adjustableTempo: true, showConfusions: false, longer,
  ...(on === 'bass' && { neck: BASS }), ...(on === 'piano' && { tone: 'piano' as const }),
  catalogue: () => LENGTHS.map(({ id, label }) => ({ id, label })),
  generate(settings, rng = Math.random) {
    const { id } = pick(chosen(LENGTHS, settings.items, 1), rng)
    const scales = PHRASE_SCALES.filter((s) => settings.styles.includes(s.id))
    if (scales.length === 0) throw new Error('Choose at least one scale.')
    const scale = pick(scales, rng)
    const { reveal, ...phrase } = makePhrase(on, LENGTHS.find((l) => l.id === id)!.notes, scale, settings, rng)
    return {
      ask: ASK[on], hint: 'Listen to the phrase. Your turn comes right after it, in the same time.', itemId: id, response: 'phrase', options: [], answers: ['all'],
      phrase, accepts: (r) => (on === 'voice' ? partIsRight(r) : phraseIsRight(r)), events: [], listen: true, tempo: settings.tempo,
      dimensions: { scale: scale.id }, reveal,
    }
  },
})

const DRUMS_USED: readonly (Option & { lanes: readonly (keyof Lanes)[]; pads: readonly DrumKind[] })[] = [
  { id: 'snare', label: 'Snare only', lanes: ['SD'], pads: ['snare'] },
  { id: 'kicksnare', label: 'Kick and snare', lanes: ['SD', 'BD'], pads: ['snare', 'kick'] },
  { id: 'toms', label: 'Snare and toms', lanes: ['SD', 'T1', 'T2', 'FT'], pads: ['snare', 'tom1', 'tom2', 'tom3'] },
]

const drumCall: ExerciseDefinition = {
  module: 'calls', id: 'call-drums', title: 'Call and response',
  itemsTitle: 'What may be in a beat', stylesTitle: 'Drums', styles: DRUMS_USED.map(({ id, label }) => ({ id, label })),
  dimensions: [{ id: 'drums', title: 'Drums', label: (v) => DRUMS_USED.find((d) => d.id === v)?.label ?? v }],
  presets: BEAT_PRESETS, defaults: { items: [...BEAT_PRESETS[0]!.items], styles: ['snare'], tempo: 80 },
  adjustableTempo: true, showConfusions: false,
  catalogue: () => BEATS.map(({ id, name }) => ({ id, label: name })),
  generate(settings, rng = Math.random) {
    const items = chosen(BEATS.map(({ id, name }) => ({ id, label: name })), settings.items, 1).map((o) => o.id)
    const sounding = items.filter((i) => i !== '.')
    if (sounding.length === 0) throw new Error('Choose something besides rests.')
    const kinds = DRUMS_USED.filter((d) => settings.styles.includes(d.id))
    if (kinds.length === 0) throw new Error('Choose which drums to use.')
    const kind = pick(kinds, rng)
    // One beat is what the question is about, and it is never a rest.
    const item = pick(sounding, rng)
    const at = Math.floor(rng() * BEATS_PER_BAR)
    const beats = Array.from({ length: BEATS_PER_BAR }, (_, i) => (i === at ? item : pick(items, rng)))
    const drums = drumPart(beats.map((steps) => {
      const places = [...steps].map((s) => (s === 'x' ? pick(kind.lanes, rng) : undefined))
      return [steps.length, Object.fromEntries(kind.lanes.map((lane) => [lane, places.map((p) => (p === lane ? 'x' : '.')).join('')]))] as const
    }))
    return {
      ask: ASK.drums, hint: 'Listen to the bar. Your turn comes right after it, in the same time.', itemId: item, response: 'phrase', options: [], answers: ['all'],
      phrase: { on: 'drums', notes: [], drums, pads: kind.pads, length: BEATS_PER_BAR }, accepts: phraseIsRight, events: [], listen: true, tempo: settings.tempo,
      dimensions: { drums: kind.id }, reveal: '',
    }
  },
}

export const CALLS: Record<InstrumentId, ExerciseDefinition> = {
  guitar: phraseExercise('guitar'), bass: phraseExercise('bass'), piano: phraseExercise('piano'), voice: phraseExercise('voice'), drums: drumCall,
}
