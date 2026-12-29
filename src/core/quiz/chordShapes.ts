import { CHORDS, chordType } from '../theory/chords'
import {
  drawingCheck, formName, FORMS, shapeName, shapePositions, shapesIn, shapeText, type ChordShape, type Form,
} from '../theory/chordShapes'
import { midiAt, parsePosition, positionId, STRINGS } from '../theory/fretboard'
import { COMMON_ROOTS, parseNote, pitchName, spell } from '../theory/notes'
import { pitchIdOf } from '../theory/pitches'
import { chordChoices, chosen, named, pick, together } from './common'
import type { BoardView, ExerciseDefinition, QuizSettings, Rng } from './types'

const ALL_STRINGS: number[] = [...STRINGS]
/** Enough for nearly every shape; the board only grows when one sits higher. */
const USUAL_FRETS = 12
const MAX_SHAPE_FRET = 16

function pickShape(settings: QuizSettings, rng: Rng): ChordShape {
  const types = chosen(named(CHORDS), settings.items, 1).map((o) => o.id)
  if (!FORMS.some((f) => settings.styles.includes(f.id))) throw new Error('Choose at least one shape.')
  const roots = settings.roots ?? COMMON_ROOTS
  if (roots.length === 0) throw new Error('Choose at least one root note.')
  // The type and the shape come first, so those with more roots are not asked more often.
  const byType = types.map((type) => shapesIn({ roots, types: [type], forms: settings.styles })).filter((s) => s.length > 0)
  if (byType.length === 0) throw new Error('These chords have no such shape. Choose more roots, chord types or shapes.')
  const shapes = pick(byType, rng)
  const form = pick([...new Set(shapes.map((s) => s.form))], rng)
  return pick(shapes.filter((s) => s.form === form), rng)
}

function describe(shape: ChordShape) {
  const notes = spell(parseNote(shape.root), chordType(shape.type).degrees)
  const spots = shapePositions(shape)
  const highest = Math.max(...spots.map((p) => p.fret))
  const board: BoardView = {
    strings: ALL_STRINGS, frets: [0, highest > USUAL_FRETS ? MAX_SHAPE_FRET : USUAL_FRETS], marks: [], clickable: [],
    names: Object.fromEntries(notes.map((n) => [pitchIdOf(n), pitchName(n)])),
  }
  return {
    spots, board, events: together(spots.map(midiAt)), listen: false,
    dimensions: { shape: shape.form, root: shape.root },
    reveal: `${shapeName(shape)}: ${shapeText(shape)} (${[...new Set(notes.map(pitchName))].join(' ')})`,
  }
}

const base = {
  module: 'theory', itemsTitle: 'Chord types', stylesTitle: 'Shapes',
  styles: FORMS.map((f) => ({ id: f.id, label: f.name })),
  dimensions: [
    { id: 'shape', title: 'Shape', label: (v: string) => (v === 'open' ? 'Open' : formName(v as Form)) },
    { id: 'root', title: 'Root', label: (v: string) => v },
  ],
  presets: [
    { name: 'Major and minor', items: ['maj', 'min'] },
    { name: 'Common', items: ['maj', 'min', '7', 'maj7', 'm7'] },
    { name: 'Sus and add', items: ['sus2', 'sus4', 'add9'] },
    { name: 'Extended', items: ['9', 'maj9', 'm9', '7#9', '13'] },
    { name: 'All', items: CHORDS.map((c) => c.id) },
  ],
  defaults: { items: ['maj', 'min'], styles: ['open', 'E', 'A'], tempo: 100, roots: [...COMMON_ROOTS] },
  adjustableTempo: false, itemHelp: 'chord' as const, styleHelp: 'shape' as const,
  catalogue: () => named(CHORDS),
}

export const nameShape: ExerciseDefinition = {
  ...base, id: 'theory-name-shape', title: 'Name the chord shape', showConfusions: true,
  generate(settings, rng = Math.random) {
    const shape = pickShape(settings, rng)
    const { spots, board, ...rest } = describe(shape)
    const types = CHORDS.filter((c) => settings.items.includes(c.id))
    return {
      ...rest, ask: 'Which chord is this?', hint: 'Strings without a marker are not played.',
      itemId: shape.type, response: 'choice',
      ...chordChoices(parseNote(`${shape.root}3`), chordType(shape.type), types, rng, new Set(spots.map((p) => midiAt(p) % 12))),
      board: { ...board, marks: spots.map(positionId) }, tempo: settings.tempo,
    }
  },
}

export const drawShape: ExerciseDefinition = {
  ...base, id: 'theory-draw-shape', title: 'Draw a chord', showConfusions: false,
  generate(settings, rng = Math.random) {
    const shape = pickShape(settings, rng)
    const { spots, board, ...rest } = describe(shape)
    const { fits, accepts } = drawingCheck(shape)
    return {
      ...rest, ask: `Draw ${shapeName(shape)}`,
      hint: 'Root in the bass. Strings you leave empty are not played, and fret 0 is an open string.',
      itemId: shape.type, response: 'shape', options: [], answers: spots.map(positionId),
      accepts: (ids) => accepts(ids.map(parsePosition)), fits: (id) => fits(parsePosition(id)),
      board: { ...board, clickable: ALL_STRINGS }, tempo: settings.tempo,
    }
  },
}
