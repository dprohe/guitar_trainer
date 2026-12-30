import { CHORDS, chordType, type ChordType } from '../theory/chords'
import { parseNote, pitchName, spell, toMidi, transpose, type Note } from '../theory/notes'
import { fifthsOf, stepOf, type Hand } from '../technique/piano'
import { INTERVALS } from '../theory/intervals'
import { SCALES } from '../theory/scales'
import { chordChoices, chosen, inOrder, named, pick, readableRoot, together } from './common'
import type { Dimension, ExerciseDefinition, Option, Question, QuizSettings, Rng } from './types'

const CLEFS: readonly { id: string; name: string; hand: Hand }[] = [
  { id: 'treble', name: 'Treble clef', hand: 'R' }, { id: 'bass', name: 'Bass clef', hand: 'L' },
]
export const BY_CLEF: Dimension = { id: 'clef', title: 'Clef', label: (v) => CLEFS.find((c) => c.id === v)?.name ?? v }
const INVERSIONS = ['Root position', '1st inversion', '2nd inversion', '3rd inversion']

/** Every clef with each of two choices, since a quiz has one list of these */
export const withClefs = (choices: readonly Option[]): Option[] =>
  CLEFS.flatMap((c) => choices.map((o) => ({ id: `${c.id}-${o.id}`, label: `${c.name}, ${o.label}` })))
export function pickStyle(styles: readonly Option[], settings: readonly string[], rng: Rng) {
  const open = styles.filter((s) => settings.includes(s.id))
  if (open.length === 0) throw new Error('Choose at least one clef.')
  const [clef, choice] = pick(open, rng).id.split('-') as [string, string]
  return { clef: CLEFS.find((c) => c.id === clef)!, choice }
}

const STAFF_CHORDS = CHORDS.filter((c) => ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4', '7', 'maj7', 'm7', 'mMaj7', 'm7b5', 'dim7'].includes(c.id))
const CHORD_STYLES = withClefs([{ id: 'root', label: 'root position' }, { id: 'inversions', label: 'inversions' }])
const OCTAVE = { steps: 7, semitones: 12 }
/** The bottom and top lines of the staff, as places counted in letter names */
export const LINES: Record<Hand, readonly [number, number]> = { R: [30, 38], L: [18, 26] }

/** Puts a chord on the staff, with at most one ledger line on either side where that is possible */
export function placeChord(root: Note, type: ChordType, inversion: number, hand: Hand, rng: Rng): Note[] {
  const close = spell(root, type.degrees)
  const notes = [...close.slice(inversion), ...close.slice(0, inversion).map((n) => transpose(n, OCTAVE))]
  const [low, high] = LINES[hand]
  const places = [-3, -2, -1, 0, 1, 2, 3].map((by) => notes.map((n) => ({ ...n, octave: n.octave + by })))
  const outside = (p: readonly Note[]) => Math.max(0, low - 2 - stepOf(p[0]!), stepOf(p.at(-1)!) - high - 2)
  const least = Math.min(...places.map(outside))
  return pick(places.filter((p) => outside(p) === least), rng)
}

const staffChord: ExerciseDefinition = {
  module: 'reading', id: 'reading-chord', title: 'Name the chord',
  itemsTitle: 'Chord types', stylesTitle: 'Clefs and inversions', styles: CHORD_STYLES,
  dimensions: [BY_CLEF, { id: 'inversion', title: 'Inversion', label: (v) => INVERSIONS[Number(v)] ?? v }],
  presets: [
    { name: 'Major and minor', items: ['maj', 'min'] },
    { name: 'Triads', items: ['maj', 'min', 'dim', 'aug'] },
    { name: 'Sevenths', items: ['7', 'maj7', 'm7', 'mMaj7', 'm7b5', 'dim7'] },
    { name: 'All', items: STAFF_CHORDS.map((c) => c.id) },
  ],
  defaults: { items: ['maj', 'min'], styles: CHORD_STYLES.map((s) => s.id), tempo: 100 },
  adjustableTempo: false, showConfusions: true, itemHelp: 'chord',
  catalogue: () => named(STAFF_CHORDS),
  generate(settings, rng = Math.random) {
    const types = chosen(named(STAFF_CHORDS), settings.items, 1).map((o) => chordType(o.id))
    const { clef, choice } = pickStyle(CHORD_STYLES, settings.styles, rng)
    const type = pick(types, rng)
    const root = readableRoot(type.degrees, rng)
    const inversion = choice === 'root' ? 0 : 1 + Math.floor(rng() * (type.degrees.length - 1))
    const notes = placeChord(root, type, inversion, clef.hand, rng)
    return {
      ask: 'Which chord is this?', itemId: type.id, response: 'choice',
      ...chordChoices(root, type, types, rng),
      sheet: { hand: clef.hand, fifths: 0, notes },
      events: together(notes.map(toMidi)), listen: false, tempo: settings.tempo,
      dimensions: { clef: clef.id, inversion: String(inversion) },
      reveal: `${pitchName(root)} ${type.name.toLowerCase()}, ${INVERSIONS[inversion]!.toLowerCase()}: ${notes.map(pitchName).join(' ')}`,
    }
  },
}

const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
const MINOR = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#']
const count = (fifths: number) => {
  const n = Math.abs(fifths)
  return n === 0 ? 'No sharps or flats' : `${n} ${fifths > 0 ? 'sharp' : 'flat'}${n > 1 ? 's' : ''}`
}
/** Every key signature. The id is the number of sharps, or of flats if negative. */
export const SIGNATURES = MAJOR.map((major, i) => {
  const fifths = fifthsOf(parseNote(major))
  return { id: String(fifths), fifths, major, minor: MINOR[i]!, label: `${count(fifths)} (${major} major, ${MINOR[i]} minor)` }
})
const upTo = (n: number) => SIGNATURES.filter((s) => Math.abs(s.fifths) <= n).map((s) => s.id)
const KEY_STYLES = withClefs([{ id: 'major', label: 'major keys' }, { id: 'minor', label: 'minor keys' }])

const nameKey: ExerciseDefinition = {
  module: 'reading', id: 'reading-key', title: 'Name the key',
  itemsTitle: 'Key signatures', stylesTitle: 'Clefs and kinds of keys', styles: KEY_STYLES,
  dimensions: [BY_CLEF, { id: 'mode', title: 'Kind of key', label: (v) => (v === 'major' ? 'Major' : 'Minor') }],
  presets: [
    { name: 'Up to 3', items: upTo(3) }, { name: 'Up to 5', items: upTo(5) },
    { name: 'Sharps', items: SIGNATURES.filter((s) => s.fifths > 0).map((s) => s.id) },
    { name: 'Flats', items: SIGNATURES.filter((s) => s.fifths < 0).map((s) => s.id) },
    { name: 'All', items: upTo(7) },
  ],
  defaults: { items: upTo(5), styles: KEY_STYLES.map((s) => s.id), tempo: 160 },
  adjustableTempo: false, showConfusions: true,
  catalogue: () => SIGNATURES.map(({ id, label }) => ({ id, label })),
  generate(settings, rng = Math.random) {
    const ids = chosen(SIGNATURES, settings.items, 2).map((o) => o.id)
    const open = SIGNATURES.filter((s) => ids.includes(s.id))
    const { clef, choice } = pickStyle(KEY_STYLES, settings.styles, rng)
    const mode = choice === 'major' ? 'major' : 'minor'
    const key = pick(open, rng)
    const scale = SCALES.find((s) => s.id === (mode === 'major' ? 'ionian' : 'aeolian'))!
    return {
      ask: `Which ${mode} key is this?`, itemId: key.id, response: 'choice',
      options: open.map((s) => ({ id: s.id, label: `${s[mode]} ${mode}` })), answers: [key.id],
      sheet: { hand: clef.hand, fifths: key.fifths, notes: [] },
      events: inOrder(spell(parseNote(`${key[mode]}3`), [...scale.degrees, '8']).map(toMidi)), listen: false, tempo: settings.tempo,
      dimensions: { clef: clef.id, mode },
      reveal: `${count(key.fifths)}: ${key.major} major or ${key.minor} minor`,
    }
  },
}

const INTERVAL_STYLES = withClefs([{ id: 'melody', label: 'one after the other' }, { id: 'together', label: 'together' }])
/** Every note with at most one sharp or flat, apart from rare spellings such as E# */
const PLAIN_NOTES: readonly Note[] = [2, 3, 4, 5].flatMap((octave) => ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'].map((name) => parseNote(`${name}${octave}`)))
const samePlace = (a: Note, b: Note) => a.letter === b.letter && a.accidental === b.accidental && a.octave === b.octave

const nameInterval: ExerciseDefinition = {
  module: 'reading', id: 'reading-interval', title: 'Name the interval',
  itemsTitle: 'Intervals', stylesTitle: 'Clefs, and how the notes are written', styles: INTERVAL_STYLES,
  dimensions: [BY_CLEF, { id: 'shown', title: 'Written', label: (v) => (v === 'melody' ? 'One after the other' : 'Together') }],
  presets: [
    { name: '2nds and 3rds', items: ['m2', 'M2', 'm3', 'M3'] }, { name: 'Up to a 5th', items: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5'] },
    { name: 'All', items: INTERVALS.map((i) => i.id) },
  ],
  defaults: { items: ['m2', 'M2', 'm3', 'M3', 'P4', 'P5'], styles: INTERVAL_STYLES.map((s) => s.id), tempo: 80 },
  adjustableTempo: false, showConfusions: true, itemHelp: 'interval',
  catalogue: () => named(INTERVALS),
  generate(settings, rng = Math.random) {
    const options = chosen(named(INTERVALS), settings.items, 2)
    const { clef, choice } = pickStyle(INTERVAL_STYLES, settings.styles, rng)
    const { id } = pick(options, rng)
    const interval = INTERVALS.find((i) => i.id === id)!
    // A tritone is written as an augmented 4th or as a diminished 5th.
    const steps = interval.id === 'TT' && rng() < 0.5 ? 3 : interval.steps
    const [bottom, top] = LINES[clef.hand]
    const places = PLAIN_NOTES.flatMap((low) => {
      const high = transpose(low, { steps, semitones: interval.semitones })
      const fits = stepOf(low) >= bottom - 3 && stepOf(high) <= top + 3 && PLAIN_NOTES.some((n) => samePlace(n, high))
      return fits ? [[low, high] as const] : []
    })
    const pair = pick(places, rng)
    const apart = choice === 'melody'
    const notes = apart && rng() < 0.5 ? [pair[1], pair[0]] : [...pair]
    const midi = notes.map(toMidi)
    return {
      ask: 'Which interval is this?', itemId: interval.id, response: 'choice', options, answers: [interval.id],
      sheet: { hand: clef.hand, fifths: 0, notes, apart }, events: apart ? inOrder(midi, 1) : together(midi), listen: false, tempo: settings.tempo,
      dimensions: { clef: clef.id, shown: choice },
      reveal: `${notes.map(pitchName).join(' to ')}: ${interval.id === 'TT' ? `tritone, written as ${steps === 3 ? 'an augmented 4th' : 'a diminished 5th'}` : interval.name.toLowerCase()}`,
    }
  },
}

const PLAY_STYLES: readonly Option[] = [
  { id: 'treble', label: 'From the treble clef' }, { id: 'bass', label: 'From the bass clef' }, { id: 'name', label: 'From its name' },
]
/** Keys to show, always the same ones so that they give nothing away */
const KEYS: Record<string, readonly [number, number]> = { treble: [53, 83], bass: [36, 64], name: [60, 83] }

const playChord: ExerciseDefinition = {
  ...staffChord, id: 'reading-play', title: 'Play the chord', stylesTitle: 'How chords are shown', styles: PLAY_STYLES,
  dimensions: [{ id: 'shown', title: 'Shown', label: (v) => PLAY_STYLES.find((s) => s.id === v)?.label ?? v }, staffChord.dimensions[1]!],
  defaults: { items: ['maj', 'min'], styles: PLAY_STYLES.map((s) => s.id), tempo: 100 }, showConfusions: false,
  generate(settings: QuizSettings, rng: Rng = Math.random): Question {
    const types = chosen(named(STAFF_CHORDS), settings.items, 1).map((o) => chordType(o.id))
    const styles = PLAY_STYLES.filter((s) => settings.styles.includes(s.id))
    if (styles.length === 0) throw new Error('Choose at least one way to show chords.')
    const shown = pick(styles, rng).id
    const type = pick(types, rng)
    const root = readableRoot(type.degrees, rng)
    const name = `${pitchName(root)} ${type.name.toLowerCase()}`
    const common = { itemId: type.id, response: 'keys' as const, options: [], keys: KEYS[shown]!, listen: false, tempo: settings.tempo }
    if (shown === 'name') {
      const notes = spell({ ...root, octave: 4 }, type.degrees)
      const pitches = new Set(notes.map((n) => toMidi(n) % 12))
      const fits = (id: string) => pitches.has(Number(id) % 12)
      return {
        ...common, ask: `Play ${name}`, hint: 'Any inversion, in any octave.', answers: notes.map((n) => String(toMidi(n))), fits,
        accepts: (response) => response.every(fits) && new Set(response.map((id) => Number(id) % 12)).size === pitches.size,
        events: together(notes.map(toMidi)), dimensions: { shown }, reveal: `${name}: ${notes.map(pitchName).join(' ')}`,
      }
    }
    const inversion = Math.floor(rng() * type.degrees.length)
    const hand = shown === 'treble' ? 'R' as const : 'L' as const
    const notes = placeChord(root, type, inversion, hand, rng)
    return {
      ...common, ask: 'Play this chord', answers: notes.map((n) => String(toMidi(n))), sheet: { hand, fifths: 0, notes },
      events: together(notes.map(toMidi)), dimensions: { shown, inversion: String(inversion) },
      reveal: `${name}, ${INVERSIONS[inversion]!.toLowerCase()}: ${notes.map(pitchName).join(' ')}`,
    }
  },
}

const OUTSIDE = 'none'
const CHORD_NOTES: readonly Option[] = [
  { id: '1', label: 'Root' }, { id: '2', label: '2nd' }, { id: '3', label: '3rd' }, { id: '4', label: '4th' }, { id: '5', label: '5th' }, { id: '7', label: '7th' },
  { id: OUTSIDE, label: 'Not in the chord' },
]
const numberOf = (degree: string) => degree.replace(/[b#]/g, '')
/** Notes that may not fit: neighbors, and the 3rd, 5th or 7th of another kind of chord */
const TEMPTING = ['2', 'b3', '3', '4', 'b5', '5', '6', 'b7', '7']
const NOTE_STYLES: readonly Option[] = [...CLEFS.map((c) => ({ id: c.id, label: c.name })), { id: 'outside', label: 'Also notes that do not fit' }]
/** How often a note does not fit, if that may happen */
const SHARE_OUTSIDE = 0.3

const chordNote: ExerciseDefinition = {
  ...staffChord, id: 'reading-chord-note', title: 'Name the chord note', stylesTitle: 'Clefs and notes', styles: NOTE_STYLES,
  dimensions: [BY_CLEF, { id: 'part', title: 'Note', label: (v) => CHORD_NOTES.find((o) => o.id === v)?.label ?? v }],
  defaults: { items: ['maj', 'min'], styles: NOTE_STYLES.map((s) => s.id), tempo: 80 }, showConfusions: false,
  generate(settings: QuizSettings, rng: Rng = Math.random): Question {
    const types = chosen(named(STAFF_CHORDS), settings.items, 1).map((o) => chordType(o.id))
    const clefs = CLEFS.filter((c) => settings.styles.includes(c.id))
    if (clefs.length === 0) throw new Error('Choose at least one clef.')
    const mayMiss = settings.styles.includes('outside')
    const clef = pick(clefs, rng)
    const type = pick(types, rng)
    const root = readableRoot(type.degrees, rng)
    const chord = spell(root, type.degrees)
    const pitches = chord.map((n) => toMidi(n) % 12)
    const misses = spell(root, TEMPTING).filter((n) => Math.abs(n.accidental) <= 1 && !pitches.includes(toMidi(n) % 12))
    const index = Math.floor(rng() * chord.length)
    const outside = mayMiss && rng() < SHARE_OUTSIDE
    const part = outside ? OUTSIDE : numberOf(type.degrees[index]!)
    const [bottom, top] = LINES[clef.hand]
    const from = outside ? pick(misses, rng) : chord[index]!
    const note = pick([1, 2, 3, 4, 5, 6].map((octave) => ({ ...from, octave })).filter((n) => stepOf(n) >= bottom - 2 && stepOf(n) <= top + 2), rng)
    // Every chord that may come up counts, so that the choices give nothing away.
    const parts = new Set(types.flatMap((t) => t.degrees.map(numberOf)))
    const name = `${pitchName(root)} ${type.name.toLowerCase()}`
    return {
      ask: `What is this note in ${name}?`, itemId: type.id, response: 'choice',
      options: CHORD_NOTES.filter((o) => (o.id === OUTSIDE ? mayMiss : parts.has(o.id))), answers: [part],
      sheet: { hand: clef.hand, fifths: 0, notes: [note] },
      // The chord first, then the note over it, to hear how well it fits
      events: [...chord.map((n) => ({ beat: 0, duration: 4, midi: toMidi(n), gain: 0.6 })), { beat: 1, duration: 3, midi: toMidi(note) }],
      listen: false, tempo: settings.tempo, dimensions: { clef: clef.id, part },
      reveal: `${pitchName(note)} is ${outside ? 'not in' : `the ${CHORD_NOTES.find((o) => o.id === part)!.label.toLowerCase()} of`} ${name}: ${chord.map(pitchName).join(' ')}`,
    }
  },
}

export const READING_EXERCISES: readonly ExerciseDefinition[] = [staffChord, playChord, nameInterval, nameKey, chordNote]
/** What a singer reads. Pressing keys is for piano. */
export const VOICE_READING_EXERCISES: readonly ExerciseDefinition[] = [nameInterval, nameKey, staffChord, chordNote]
