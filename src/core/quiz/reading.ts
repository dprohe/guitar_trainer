import { CHORDS, chordType, type ChordType } from '../theory/chords'
import { parseNote, pitchName, spell, toMidi, transpose, type Note } from '../theory/notes'
import { fifthsOf, stepOf, type Hand } from '../technique/piano'
import { SCALES } from '../theory/scales'
import { chordChoices, chosen, inOrder, named, pick, readableRoot, together } from './common'
import type { Dimension, ExerciseDefinition, Option, Rng } from './types'

const CLEFS: readonly { id: string; name: string; hand: Hand }[] = [
  { id: 'treble', name: 'Treble clef', hand: 'R' }, { id: 'bass', name: 'Bass clef', hand: 'L' },
]
const BY_CLEF: Dimension = { id: 'clef', title: 'Clef', label: (v) => CLEFS.find((c) => c.id === v)?.name ?? v }
const INVERSIONS = ['Root position', '1st inversion', '2nd inversion', '3rd inversion']

/** Every clef with each of two choices, since a quiz has one list of these */
const withClefs = (choices: readonly Option[]): Option[] =>
  CLEFS.flatMap((c) => choices.map((o) => ({ id: `${c.id}-${o.id}`, label: `${c.name}, ${o.label}` })))
function pickStyle(styles: readonly Option[], settings: readonly string[], rng: Rng) {
  const open = styles.filter((s) => settings.includes(s.id))
  if (open.length === 0) throw new Error('Choose at least one clef.')
  const [clef, choice] = pick(open, rng).id.split('-') as [string, string]
  return { clef: CLEFS.find((c) => c.id === clef)!, choice }
}

const STAFF_CHORDS = CHORDS.filter((c) => ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4', '7', 'maj7', 'm7', 'mMaj7', 'm7b5', 'dim7'].includes(c.id))
const CHORD_STYLES = withClefs([{ id: 'root', label: 'root position' }, { id: 'inversions', label: 'inversions' }])
const OCTAVE = { steps: 7, semitones: 12 }
/** The bottom and top lines of the staff, as places counted in letter names */
const LINES: Record<Hand, readonly [number, number]> = { R: [30, 38], L: [18, 26] }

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

export const READING_EXERCISES: readonly ExerciseDefinition[] = [staffChord, nameKey]
