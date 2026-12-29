import { CHORDS, chordType, type ChordType } from '../theory/chords'
import {
  midiAt, parsePosition, positionId, positions, STRING_NAMES, STRINGS, triadShapes, type Position,
} from '../theory/fretboard'
import { COMMON_ROOTS, parseDegree, parseNote, pitchName, spell, toMidi } from '../theory/notes'
import { NATURALS, PITCHES, pitchOf } from '../theory/pitches'
import { chordChoices, chosen, named, pick, together } from './common'
import type { Dimension, ExerciseDefinition, QuizSettings } from './types'

const TRIADS = CHORDS.filter((c) => ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'].includes(c.id))
const INVERSIONS = ['Root in the bass', '1st inversion', '2nd inversion']

const BY_STRING: Dimension = { id: 'string', title: 'String', label: (v) => `${v} (${STRING_NAMES[Number(v)]})` }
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

function area(settings: QuizSettings) {
  const strings = settings.strings ?? ALL_STRINGS
  const frets = settings.frets ?? [0, 12]
  if (strings.length === 0) throw new Error('Choose at least one string.')
  if (frets[0] > frets[1]) throw new Error('The first fret must not be above the last fret.')
  return { strings, frets }
}

const nameNote: ExerciseDefinition = {
  module: 'fretboard', id: 'fret-name', title: 'Name the note',
  itemsTitle: 'Notes', stylesTitle: '', styles: [],
  dimensions: [BY_STRING, BY_FRET, BY_ZONE], presets: PITCH_PRESETS,
  defaults: { items: NATURALS, styles: [], tempo: 120, strings: ALL_STRINGS, frets: [0, 12] },
  adjustableTempo: false, showConfusions: true,
  catalogue: () => [...PITCHES],
  generate(settings, rng = Math.random) {
    const options = chosen(PITCHES, settings.items, 2)
    const { strings, frets } = area(settings)
    const spots = positions(strings, frets).filter((p) => settings.items.includes(pitchOf(midiAt(p)).id))
    if (spots.length === 0) throw new Error('None of these notes are on the chosen strings and frets.')
    const spot = pick(spots, rng)
    const pitch = pitchOf(midiAt(spot))
    return {
      ask: 'Which note is this?', itemId: pitch.id, response: 'choice', options, answers: [pitch.id],
      board: { strings: ALL_STRINGS, frets, marks: [positionId(spot)], clickable: [] },
      events: [{ beat: 0, duration: 2, midi: midiAt(spot) }], listen: false, tempo: settings.tempo,
      dimensions: place(spot), reveal: `${pitch.label}: ${STRING_NAMES[spot.string]} string, fret ${spot.fret}`,
    }
  },
}

const findNote: ExerciseDefinition = {
  module: 'fretboard', id: 'fret-find', title: 'Find the note',
  itemsTitle: 'Notes', stylesTitle: 'Where to look',
  styles: [{ id: 'string', label: 'On a given string' }, { id: 'anywhere', label: 'Anywhere' }],
  dimensions: [BY_STRING, BY_FRET, BY_ZONE], presets: PITCH_PRESETS,
  defaults: { items: NATURALS, styles: ['string'], tempo: 120, strings: ALL_STRINGS, frets: [0, 11] },
  adjustableTempo: false, showConfusions: true,
  catalogue: () => [...PITCHES],
  generate(settings, rng = Math.random) {
    const wanted = chosen(PITCHES, settings.items, 1)
    const { strings, frets } = area(settings)
    const styles = ['string', 'anywhere'].filter((s) => settings.styles.includes(s))
    if (styles.length === 0) throw new Error('Choose at least one place to look.')
    const spots = positions(strings, frets)
    const available = wanted.filter((w) => spots.some((p) => pitchOf(midiAt(p)).id === w.id))
    if (available.length === 0) throw new Error('None of these notes are on the chosen strings and frets.')
    const pitch = pick(available, rng)
    const style = pick(styles, rng)
    let targets = spots.filter((p) => pitchOf(midiAt(p)).id === pitch.id)
    let where = ''
    if (style === 'string') {
      const { string } = pick(targets, rng)
      targets = targets.filter((p) => p.string === string)
      where = ` on the ${STRING_NAMES[string]} string`
    }
    // With several right places there is no single string or fret to file the result under.
    const only = targets.length === 1 ? targets[0] : undefined
    const dimensions: Record<string, string> = only ? place(only)
      : style === 'string' ? { string: String(targets[0]!.string) } : {}
    return {
      ask: `Find ${pitch.label}${where}`, itemId: pitch.id, response: 'board', options: [],
      answers: targets.map(positionId),
      recordAs: ([id]) => pitchOf(midiAt(parsePosition(id!))).id,
      board: {
        strings: ALL_STRINGS, frets, marks: [],
        clickable: style === 'string' ? [targets[0]!.string] : strings,
      },
      events: [{ beat: 0, duration: 2, midi: midiAt(targets[0]!) }], listen: false, tempo: settings.tempo,
      dimensions, reveal: `${pitch.label}: ${targets.map((p) => `${STRING_NAMES[p.string]} string fret ${p.fret}`).join(', ')}`,
    }
  },
}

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

export const FRETBOARD_EXERCISES: readonly ExerciseDefinition[] = [nameNote, findNote, nameTriad]
