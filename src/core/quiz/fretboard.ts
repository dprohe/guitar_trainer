import { CHORDS, chordType, type ChordType } from '../theory/chords'
import {
  BASS, GUITAR, midiAt, parsePosition, pitchAt, positionId, positions, STRINGS, triadShapes, type Neck, type Position,
} from '../theory/fretboard'
import { COMMON_ROOTS, parseDegree, parseNote, pitchName, spell, toMidi } from '../theory/notes'
import { NATURALS, PITCHES, pitchOf } from '../theory/pitches'
import { chordChoices, chosen, named, pick, together } from './common'
import type { Dimension, ExerciseDefinition, QuizSettings } from './types'

const TRIADS = CHORDS.filter((c) => ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'].includes(c.id))
const INVERSIONS = ['Root in the bass', '1st inversion', '2nd inversion']

const byString = (neck: Neck): Dimension => ({ id: 'string', title: 'String', label: (v) => `${v} (${neck.names[Number(v)]})` })
const BY_FRET: Dimension = { id: 'fret', title: 'Fret', label: (v) => (v === '0' ? 'Open' : `Fret ${v}`) }
const BY_ZONE: Dimension = {
  id: 'zone', title: 'Octave', label: (v) => (v === 'low' ? 'Frets 0 to 11' : 'Frets 12 and up'),
}
const place = (p: Position) => ({ string: String(p.string), fret: String(p.fret), zone: p.fret < 12 ? 'low' : 'high' })

const ALL_STRINGS: number[] = [...STRINGS]
const PITCH_PRESETS = [
  { name: 'Natural notes', items: NATURALS },
  { name: 'All', items: PITCHES.map((p) => p.id) },
]

function area(settings: QuizSettings, neck = GUITAR) {
  const strings = settings.strings ?? [...neck.strings]
  const frets = settings.frets ?? [0, 12]
  if (strings.length === 0) throw new Error('Choose at least one string.')
  if (frets[0] > frets[1]) throw new Error('The first fret must not be above the last fret.')
  return { strings, frets }
}

/** Results are filed under the id, so each instrument has its own. */
const own = (neck: Neck, id: string) => (neck === GUITAR ? { id } : { id: `${neck.id}-${id}`, neck })

const nameNote = (neck: Neck): ExerciseDefinition => ({
  module: 'fretboard', ...own(neck, 'fret-name'), title: 'Name the note',
  itemsTitle: 'Notes', stylesTitle: '', styles: [],
  dimensions: [byString(neck), BY_FRET, BY_ZONE], presets: PITCH_PRESETS,
  defaults: { items: NATURALS, styles: [], tempo: 120, strings: [...neck.strings], frets: [0, 12] },
  adjustableTempo: false, showConfusions: true,
  catalogue: () => [...PITCHES],
  generate(settings, rng = Math.random) {
    const options = chosen(PITCHES, settings.items, 2)
    const { strings, frets } = area(settings, neck)
    const spots = positions(strings, frets, neck).filter((p) => settings.items.includes(pitchOf(pitchAt(p, neck)).id))
    if (spots.length === 0) throw new Error('None of these notes are on the chosen strings and frets.')
    const spot = pick(spots, rng)
    const pitch = pitchOf(pitchAt(spot, neck))
    return {
      ask: 'Which note is this?', itemId: pitch.id, response: 'choice', options, answers: [pitch.id],
      board: { strings: [...neck.strings], frets, marks: [positionId(spot)], clickable: [] },
      events: [{ beat: 0, duration: 2, midi: pitchAt(spot, neck) }], listen: false, tempo: settings.tempo,
      dimensions: place(spot), reveal: `${pitch.label}: ${neck.names[spot.string]} string, fret ${spot.fret}`,
    }
  },
})

const findNote = (neck: Neck): ExerciseDefinition => ({
  module: 'fretboard', ...own(neck, 'fret-find'), title: 'Find the note',
  itemsTitle: 'Notes', stylesTitle: 'Where to look',
  styles: [{ id: 'string', label: 'On a given string' }, { id: 'anywhere', label: 'Anywhere' }],
  dimensions: [byString(neck), BY_FRET, BY_ZONE], presets: PITCH_PRESETS,
  defaults: { items: NATURALS, styles: ['string'], tempo: 120, strings: [...neck.strings], frets: [0, 11] },
  adjustableTempo: false, showConfusions: true,
  catalogue: () => [...PITCHES],
  generate(settings, rng = Math.random) {
    const wanted = chosen(PITCHES, settings.items, 1)
    const { strings, frets } = area(settings, neck)
    const pitchIn = (p: Position) => pitchOf(pitchAt(p, neck)).id
    const styles = ['string', 'anywhere'].filter((s) => settings.styles.includes(s))
    if (styles.length === 0) throw new Error('Choose at least one place to look.')
    const spots = positions(strings, frets, neck)
    const available = wanted.filter((w) => spots.some((p) => pitchIn(p) === w.id))
    if (available.length === 0) throw new Error('None of these notes are on the chosen strings and frets.')
    const pitch = pick(available, rng)
    const style = pick(styles, rng)
    let targets = spots.filter((p) => pitchIn(p) === pitch.id)
    let where = ''
    if (style === 'string') {
      const { string } = pick(targets, rng)
      targets = targets.filter((p) => p.string === string)
      where = ` on the ${neck.names[string]} string`
    }
    // With several right places there is no single string or fret to file the result under.
    const only = targets.length === 1 ? targets[0] : undefined
    const dimensions: Record<string, string> = only ? place(only)
      : style === 'string' ? { string: String(targets[0]!.string) } : {}
    return {
      ask: `Find ${pitch.label}${where}`, itemId: pitch.id, response: 'board', options: [],
      answers: targets.map(positionId),
      recordAs: ([id]) => pitchIn(parsePosition(id!)),
      board: {
        strings: [...neck.strings], frets, marks: [],
        clickable: style === 'string' ? [targets[0]!.string] : strings,
      },
      events: [{ beat: 0, duration: 2, midi: pitchAt(targets[0]!, neck) }], listen: false, tempo: settings.tempo,
      dimensions, reveal: `${pitch.label}: ${targets.map((p) => `${neck.names[p.string]} string fret ${p.fret}`).join(', ')}`,
    }
  },
})

function findTriads(type: ChordType, strings: readonly number[], frets: readonly [number, number]) {
  const semitones = type.degrees.map((d) => parseDegree(d).semitones)
  return COMMON_ROOTS.flatMap((name) => {
    const root = parseNote(name)
    return triadShapes(toMidi(root) % 12, semitones, strings, frets).map((shape) => ({ root, shape }))
  })
}

/** Finding them takes a while, and every question needs them. Kept for one part of the neck at a time. */
const triads = { area: '', byType: new Map<string, ReturnType<typeof findTriads>>() }
function allTriads(type: ChordType, strings: readonly number[], frets: readonly [number, number]) {
  const area = JSON.stringify([strings, frets])
  if (area !== triads.area) Object.assign(triads, { area, byType: new Map() })
  const found = triads.byType.get(type.id) ?? findTriads(type, strings, frets)
  triads.byType.set(type.id, found)
  return found
}

const nameTriad: ExerciseDefinition = {
  module: 'fretboard', id: 'fret-triad', title: 'Name the triad',
  itemsTitle: 'Chord types', stylesTitle: '', styles: [],
  dimensions: [
    { id: 'inversion', title: 'Inversion', label: (v) => INVERSIONS[Number(v)] ?? v },
    { id: 'set', title: 'Strings', label: (v) => v },
  ],
  presets: [
    { name: 'Major and minor', items: ['maj', 'min'] },
    { name: 'All', items: TRIADS.map((c) => c.id) },
  ],
  defaults: { items: ['maj', 'min'], styles: [], tempo: 100, strings: ALL_STRINGS, frets: [0, 12] },
  adjustableTempo: false, showConfusions: true, itemHelp: 'chord',
  catalogue: () => named(TRIADS),
  generate(settings, rng = Math.random) {
    const types = chosen(named(TRIADS), settings.items, 1).map((o) => chordType(o.id))
    const { strings, frets } = area(settings)
    const byType = types.map((type) => ({ type, shapes: allTriads(type, strings, frets) })).filter((t) => t.shapes.length > 0)
    if (byType.length === 0) {
      throw new Error('No triads fit here. Include three neighbouring strings and more frets.')
    }
    const { type, shapes } = pick(byType, rng)
    const { root, shape } = pick(shapes, rng)
    return {
      ask: 'Which chord is this?', itemId: type.id, response: 'choice',
      ...chordChoices(root, type, types, rng),
      board: { strings: ALL_STRINGS, frets, marks: shape.positions.map(positionId), clickable: [] },
      events: together(shape.positions.map(midiAt)), listen: false, tempo: settings.tempo,
      dimensions: { inversion: String(shape.inversion), set: shape.positions.map((p) => p.string).join('-') },
      reveal: `${pitchName(root)} ${type.name.toLowerCase()}, ${INVERSIONS[shape.inversion]!.toLowerCase()}: ${spell(root, type.degrees).map(pitchName).join(' ')}`,
    }
  },
}

const DEGREES = [
  { id: 'b2', label: 'Flat 2nd' }, { id: '2', label: '2nd' }, { id: 'b3', label: 'Minor 3rd' }, { id: '3', label: 'Major 3rd' },
  { id: '4', label: '4th' }, { id: 'b5', label: 'Flat 5th' }, { id: '5', label: '5th' }, { id: 'b6', label: 'Minor 6th' },
  { id: '6', label: 'Major 6th' }, { id: 'b7', label: 'Minor 7th' }, { id: '7', label: 'Major 7th' }, { id: '8', label: 'Octave' },
]

/** Bass lines are built from the notes of the chord, found by feel from its root. */
const chordTone = (neck: Neck): ExerciseDefinition => ({
  module: 'fretboard', ...own(neck, 'fret-degree'), title: 'Find the chord note',
  itemsTitle: 'Distances from the root', stylesTitle: '', styles: [],
  dimensions: [{ ...byString(neck), title: 'String of the root' }],
  presets: [
    { name: 'Root, 5th and octave', items: ['5', '8'] },
    { name: 'Notes of 7th chords', items: ['b3', '3', 'b5', '5', 'b7', '7', '8'] },
    { name: 'All', items: DEGREES.map((d) => d.id) },
  ],
  defaults: { items: ['3', 'b3', '5', '8'], styles: [], tempo: 120, strings: [...neck.strings], frets: [0, 12] },
  adjustableTempo: false, showConfusions: true,
  catalogue: () => DEGREES,
  generate(settings, rng = Math.random) {
    const wanted = chosen(DEGREES, settings.items, 1)
    const { strings, frets } = area(settings, neck)
    const spots = positions(strings, frets, neck)
    const above = (root: Position, p: Position) => pitchAt(p, neck) - pitchAt(root, neck)
    /** Higher than the root and within reach of the hand that plays it */
    const near = (root: Position, id: string) => spots.filter((p) =>
      above(root, p) === DEGREES.findIndex((d) => d.id === id) + 1 && Math.abs(p.fret - root.fret) <= 4)
    const open = wanted.flatMap((degree) => {
      const roots = spots.filter((root) => near(root, degree.id).length > 0)
      return roots.length ? [{ degree, roots }] : []
    })
    if (open.length === 0) throw new Error('These notes do not fit here. Include more strings or frets.')
    const { degree, roots } = pick(open, rng)
    const root = pick(roots, rng)
    const targets = near(root, degree.id)
    const name = (p: Position) => pitchOf(pitchAt(p, neck)).label
    return {
      ask: `The marked note is the root. Find the ${degree.label.toLowerCase()} above it`, itemId: degree.id, response: 'board', options: [],
      answers: targets.map(positionId),
      recordAs: ([id]) => DEGREES[(((above(root, parsePosition(id!)) - 1) % 12) + 12) % 12]!.id,
      board: { strings: [...neck.strings], frets, marks: [positionId(root)], clickable: strings },
      events: [root, targets[0]!].map((p, beat) => ({ beat, duration: 1 + beat, midi: pitchAt(p, neck) })), listen: false, tempo: settings.tempo,
      dimensions: { string: String(root.string) },
      reveal: `The ${degree.label.toLowerCase()} above ${name(root)} is ${name(targets[0]!)}: ${targets.map((p) => `${neck.names[p.string]} string fret ${p.fret}`).join(', ')}`,
    }
  },
})

export const FRETBOARD_EXERCISES: readonly ExerciseDefinition[] = [nameNote(GUITAR), findNote(GUITAR), nameTriad]
export const BASS_FRETBOARD_EXERCISES: readonly ExerciseDefinition[] = [nameNote(BASS), findNote(BASS), chordTone(BASS)]
