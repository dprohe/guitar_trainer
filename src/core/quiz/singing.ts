import { INTERVALS } from '../theory/intervals'
import { centsOff, checkRange, intervalHabits, sungName, USUAL_RANGE, voiceHabits } from '../voice/voice'
import { CLEAN_MOVE, moveHabits, moveIsRight } from '../voice/move'
import { chordSteps, halfSteps, harmonize, MELODIES, type Melody, type MelodyKind, type Voicing } from '../voice/melodies'
import { chordEvents, partHabits, partIsRight, type SungPart } from '../voice/part'
import { fifthsOf, stepOf } from '../technique/piano'
import { COMMON_ROOTS, parseNote, pitchName, toMidi, transpose, type Note } from '../theory/notes'
import { rootName } from '../technique/pianoScales'
import { sightMelody, type SightKind } from '../voice/sight'
import { chosen, named, pick } from './common'
import { BY_CLEF, LINES, pickStyle, withClefs } from './reading'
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

/** All of them fit the chords, so the distance changes where it has to. */
const HARMONIES: readonly (Option & { voicing: Voicing; ask: string })[] = [
  { id: 'still', label: 'Below, moving little', voicing: { likes: -4, near: -2, far: -8, moving: 3 }, ask: 'Sing the lower part, which moves little' },
  { id: '3up', label: 'Above, mostly 3rds', voicing: { likes: 2, near: 2, far: 4, moving: 0 }, ask: 'Sing the part just above the melody' },
  { id: '3down', label: 'Below, mostly 3rds', voicing: { likes: -2, near: -2, far: -4, moving: 0 }, ask: 'Sing the part just below the melody' },
  { id: '6up', label: 'Above, mostly 6ths', voicing: { likes: 5, near: 4, far: 7, moving: 0 }, ask: 'Sing the part a 6th or so above the melody' },
  { id: '6down', label: 'Below, mostly 6ths', voicing: { likes: -5, near: -4, far: -7, moving: 0 }, ask: 'Sing the part a 6th or so below the melody' },
]
/** The lowest note that a chord is built on */
const CHORD_ROOTS = 43
/** The name of a chord on a step of the scale */
function chordName(root: number, notes: readonly number[]): string {
  const [third, fifth, seventh] = notes.map((n) => n - root)
  return `${sungName(root).replace(/\d+$/, '')}${fifth === 6 ? 'dim' : third === 3 ? 'm' : ''}${seventh === undefined ? '' : '7'}`
}
const MELODY_KINDS: readonly (Option & { id: MelodyKind })[] = [
  { id: 'steps', label: 'Short, in steps' }, { id: 'leaps', label: 'Short, with leaps' }, { id: 'minor', label: 'In minor' }, { id: 'tunes', label: 'Well-known tunes' },
]

const harmony: ExerciseDefinition = {
  module: 'singing', id: 'voice-harmony', title: 'Sing the harmony',
  itemsTitle: 'Harmonies', stylesTitle: 'Melodies', styles: MELODY_KINDS,
  dimensions: [{ id: 'melody', title: 'Melody', label: (v) => MELODY_KINDS.find((k) => k.id === v)?.label ?? v }],
  presets: [{ name: 'First steps', items: ['still', '3up'] }, { name: '3rds', items: ['3up', '3down'] }, { name: 'All', items: HARMONIES.map((h) => h.id) }],
  defaults: { items: ['still', '3up'], styles: ['steps'], tempo: 80, tolerance: 40, anyOctave: false, guide: false, playChords: true },
  adjustableTempo: true, showConfusions: false,
  habits: (answers) => partHabits(answers.map((a) => ({ name: HARMONIES.find((h) => h.id === a.itemId)?.label ?? a.itemId, response: a.answerId }))),
  catalogue: () => HARMONIES.map(({ id, label }) => ({ id, label })),
  generate(settings, rng = Math.random) {
    const { range = USUAL_RANGE, tolerance = 40, anyOctave = false, guide = false, playChords = true, tempo } = settings
    checkRange(range)
    const { id } = pick(chosen(HARMONIES, settings.items, 1), rng)
    const kind = HARMONIES.find((h) => h.id === id)!
    const kinds = MELODY_KINDS.filter((k) => settings.styles.includes(k.id))
    if (kinds.length === 0) throw new Error('Choose at least one kind of melody.')
    const own = (m: Melody) => harmonize(m, kind.voicing).map((step) => halfSteps(step, m.minor))
    const fits = (m: Melody) => Math.max(...own(m)) - Math.min(...own(m)) <= range[1] - range[0]
    const open = kinds.map((k) => ({ id: k.id, melodies: MELODIES[k.id].filter(fits) })).filter((k) => k.melodies.length > 0)
    if (open.length === 0) throw new Error('These melodies are wider than your range. Choose others.')
    const { id: melodyKind, melodies } = pick(open, rng)
    const melody = pick(melodies, rng)
    const [low, high] = [Math.min(...own(melody)), Math.max(...own(melody))]
    const tonics = Array.from({ length: range[1] - high - (range[0] - low) + 1 }, (_, i) => range[0] - low + i)
    const tonic = pick(tonics, rng)
    let beat = 0
    const beats = melody.notes.map((n) => { const at = beat; beat += n.beats; return { beat: at, duration: n.beats } })
    const place = (steps: readonly number[]) => beats.map((b, i) => ({ ...b, midi: tonic + steps[i]! }))
    let chordBeat = 0
    const chords = melody.chords.map((c) => {
      const [first, ...others] = chordSteps(c).map((s) => tonic + halfSteps(s, melody.minor))
      const down = 12 * Math.floor((first! - CHORD_ROOTS) / 12)
      const at = chordBeat
      chordBeat += c.beats
      const [root, ...upper] = [first!, ...others].map((n) => n - down)
      return { beat: at, duration: c.beats, name: chordName(root!, upper), notes: [root!, ...upper] }
    })
    const part: SungPart = {
      chords, playChords,
      melody: place(melody.notes.map((n) => halfSteps(n.step, melody.minor))), own: place(own(melody)),
      // A whole bar is counted, and then up to the first note.
      lead: melody.beatsPerBar + (melody.pickup > 0 ? melody.beatsPerBar - melody.pickup : 0), beatsPerBar: melody.beatsPerBar,
      tolerance, anyOctave, guide,
    }
    const key = sungName(tonic).replace(/-?\d+$/, '')
    return {
      ask: kind.ask, hint: 'Listen to both parts. Then sing yours while only the melody plays. Use headphones, or the app hears itself.',
      itemId: kind.id, response: 'sing', options: [], answers: ['all'], part,
      accepts: partIsRight, events: [...part.melody, ...part.own, ...chordEvents(part)], listen: true, tempo,
      dimensions: { melody: melodyKind }, reveal: `${melody.name ? `${melody.name}, in` : 'In'} ${key} ${melody.minor ? 'minor' : 'major'}.`,
    }
  },
}

const SIGHT_KINDS: readonly (Option & { id: SightKind })[] = [
  { id: 'steps', label: 'Steps only' }, { id: 'thirds', label: 'Steps and 3rds' }, { id: 'leaps', label: 'Leaps up to an octave' },
]
const MODES: readonly Option[] = [{ id: 'major', label: 'major' }, { id: 'minor', label: 'minor' }]
const SIGHT_STYLES = withClefs(MODES)
/** Lowest and highest step of a melody, the first ones that fit are used */
const WINDOWS = [[-2, 6], [0, 8], [1, 8], [1, 6], [1, 5]] as const
const MOST_SHARPS = 4

/** A step of the scale as a note, spelled so that it needs no sharp or flat of its own */
function stepNote(tonic: Note, step: number, minor: boolean): Note {
  const octaves = Math.floor((step - 1) / 7)
  const up = transpose(tonic, { steps: step - 1 - 7 * octaves, semitones: halfSteps(step - 7 * octaves, minor) })
  return { ...up, octave: up.octave + octaves }
}

const sight: ExerciseDefinition = {
  module: 'singing', id: 'voice-sight', title: 'Sight-singing',
  itemsTitle: 'Melodies', stylesTitle: 'Clefs and keys', styles: SIGHT_STYLES,
  dimensions: [BY_CLEF, { id: 'mode', title: 'Key', label: (v) => (v === 'minor' ? 'Minor' : 'Major') }],
  presets: [{ name: 'First steps', items: ['steps'] }, { name: 'All', items: SIGHT_KINDS.map((k) => k.id) }],
  defaults: { items: ['steps'], styles: ['treble-major'], tempo: 70, tolerance: 40, startNote: true, bars: 2, eighths: false },
  adjustableTempo: true, showConfusions: false,
  habits: (answers) => partHabits(answers.map((a) => ({ name: SIGHT_KINDS.find((k) => k.id === a.itemId)?.label ?? a.itemId, response: a.answerId }))),
  catalogue: () => SIGHT_KINDS.map(({ id, label }) => ({ id, label })),
  generate(settings, rng = Math.random) {
    const { range = USUAL_RANGE, tolerance = 40, startNote = true, bars = 2, eighths = false, tempo } = settings
    checkRange(range)
    const kind = pick(chosen(SIGHT_KINDS, settings.items, 1), rng).id as SightKind
    const { clef, choice } = pickStyle(SIGHT_STYLES, settings.styles, rng)
    const minor = choice === 'minor'
    const fitting = WINDOWS.filter(([low, high]) => halfSteps(high, minor) - halfSteps(low, minor) <= range[1] - range[0]).slice(0, 3)
    const melody = sightMelody(kind, bars, eighths, pick(fitting, rng), rng)
    const steps = melody.map((n) => halfSteps(n.step, minor))
    const [low, high] = [range[0] - Math.min(...steps), range[1] - Math.max(...steps)]
    const roots = COMMON_ROOTS.map((r) => parseNote(rootName(r, minor))).filter((n) => Math.abs(fifthsOf(n, minor)) <= MOST_SHARPS)
    const tonics = roots.flatMap((n) => [2, 3, 4, 5, 6].map((octave) => ({ ...n, octave }))).filter((n) => toMidi(n) >= low && toMidi(n) <= high)
    if (tonics.length === 0) throw new Error('No key fits your range. Make your range a little wider.')
    const tonic = pick(tonics, rng)
    const sung = melody.map((n) => stepNote(tonic, n.step, minor))
    // It is written in the octave that suits the clef best, as in choir music.
    const [bottom, top] = LINES[clef.hand]
    const outside = (by: number) => sung.reduce((n, note) => n + Math.max(0, bottom - stepOf(note) - 7 * by, stepOf(note) + 7 * by - top), 0)
    const by = [0, -1, 1, -2, 2].reduce((best, x) => (outside(x) < outside(best) ? x : best))
    const own = melody.map(({ beat, duration }, i) => ({ beat, duration, midi: toMidi(sung[i]!) }))
    const first = own[0]!.midi
    const tune = own.map((n) => ({ ...n }))
    const part: SungPart = {
      melody: [], own, chords: [], lead: 4, beatsPerBar: 4, tolerance, anyOctave: false, guide: false, playChords: false,
      sheet: { fifths: fifthsOf(tonic, minor), notes: sung.map((note, i) => ({ hand: clef.hand, beat: melody[i]!.beat, duration: melody[i]!.duration, note: { ...note, octave: note.octave + by } })) },
      ...(startNote ? { startNote: first } : { anyKey: toMidi(tonic) }),
    }
    return {
      ask: 'Sing this melody at sight',
      hint: startNote ? 'You hear the first note. Read ahead, then press Sing and wait for the count-in. Another octave is fine too.'
        : 'Read ahead, choose a first note, then press Sing and wait for the count-in. Any key is right.',
      itemId: kind, response: 'sing', options: [], answers: ['all'], part, accepts: partIsRight,
      ...(startNote ? { events: [{ beat: 0, duration: 2, midi: first }], after: tune, listen: true } : { events: tune, listen: false }),
      tempo, dimensions: { clef: clef.id, mode: choice }, reveal: `In ${pitchName(tonic)} ${choice}.`,
    }
  },
}

export const SINGING_EXERCISES: readonly ExerciseDefinition[] = [matchNote, singInterval, moveBetween, harmony, sight]
