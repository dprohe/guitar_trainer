import type { InstrumentId } from '../instrument'
import { BASS_EXERCISES } from './bass'
import { DRUM_EXERCISES } from './drumExercises'
import { chordChangePattern, COMMON_CHANGES, parseChordChangeId } from './chordChanges'
import { customToPattern, type CustomPattern } from './customPattern'
import { TECHNIQUE_EXERCISES, type ExerciseGroup } from './exercises'
import { parsePickId, PICK_EXERCISES, pickPattern } from './fingerpicking'
import type { Pattern } from './patterns'
import { parsePianoChordId, pianoChordPattern } from './pianoChords'
import { parsePianoProgressionId, pianoProgressionPattern } from './pianoProgressions'
import { exerciseKey, inKey, PIANO_EXERCISES } from './pianoExercises'
import { parsePianoScaleId, pianoScalePattern } from './pianoScales'
import { parseScalePatternId, scalePattern } from './scalePatterns'
import { parseStrumId, STRUM_EXERCISES, strumPattern } from './strumming'
import { VOICE_EXERCISES } from '../voice/patterns'

/** Groups of exercises without a picker of their own */
const PLAIN_EXERCISES = TECHNIQUE_EXERCISES.filter((g) => g !== COMMON_CHANGES && g !== STRUM_EXERCISES && g !== PICK_EXERCISES)

/** Every part of Technique that has patterns. Saved sessions refer to these ids, so they must not change. */
const PATTERN_SECTIONS: readonly { id: string; title: string }[] = [
  { id: 'scales', title: 'Scales' },
  { id: 'chords', title: 'Chord changes' },
  { id: 'strumming', title: STRUM_EXERCISES.title },
  { id: 'picking', title: PICK_EXERCISES.title },
  ...PLAIN_EXERCISES.map((g) => ({ id: g.title, title: g.title })),
  { id: 'custom', title: 'Your patterns' },
]
const BASS_SECTIONS: typeof PATTERN_SECTIONS = [
  { id: 'scales', title: 'Scales' }, ...BASS_EXERCISES.map((g) => ({ id: g.title, title: g.title })), { id: 'custom', title: 'Your patterns' },
]
const DRUM_SECTIONS: typeof PATTERN_SECTIONS = [
  ...DRUM_EXERCISES.map((g) => ({ id: g.title, title: g.title })), { id: 'custom', title: 'Your patterns' },
]
const PIANO_SECTIONS: typeof PATTERN_SECTIONS = [
  { id: 'scales', title: 'Scales' }, { id: 'chords', title: 'Chords and arpeggios' }, { id: 'progressions', title: 'Chord progressions' }, ...PIANO_EXERCISES.map((g) => ({ id: g.title, title: g.title })), { id: 'custom', title: 'Your patterns' },
]
const VOICE_SECTIONS: typeof PATTERN_SECTIONS = [
  ...VOICE_EXERCISES.map((g) => ({ id: g.title, title: g.title })), { id: 'custom', title: 'Your patterns' },
]
const BY_INSTRUMENT = {
  guitar: { sections: PATTERN_SECTIONS, all: TECHNIQUE_EXERCISES, plain: PLAIN_EXERCISES },
  bass: { sections: BASS_SECTIONS, all: BASS_EXERCISES, plain: BASS_EXERCISES },
  drums: { sections: DRUM_SECTIONS, all: DRUM_EXERCISES, plain: DRUM_EXERCISES },
  piano: { sections: PIANO_SECTIONS, all: PIANO_EXERCISES, plain: PIANO_EXERCISES },
  voice: { sections: VOICE_SECTIONS, all: VOICE_EXERCISES, plain: VOICE_EXERCISES },
} as const
export const sectionsFor = (instrument: InstrumentId): typeof PATTERN_SECTIONS => BY_INSTRUMENT[instrument].sections
/** Ready-made exercises, which practice sessions can choose from */
export const exercisesFor = (instrument: InstrumentId): readonly ExerciseGroup[] => BY_INSTRUMENT[instrument].all
/** Those that are listed in a section of their own */
export const plainExercisesFor = (instrument: InstrumentId): readonly ExerciseGroup[] => BY_INSTRUMENT[instrument].plain

const READY = [...TECHNIQUE_EXERCISES, ...BASS_EXERCISES, ...DRUM_EXERCISES, ...PIANO_EXERCISES, ...VOICE_EXERCISES]

/** The part of Technique that a pattern belongs to: one with a picker of its own, or the title of a group of exercises */
export function sectionOf(id: string): string | undefined {
  if (parseScalePatternId(id) || parsePianoScaleId(id)) return 'scales'
  if (parseChordChangeId(id) || parsePianoChordId(id)) return 'chords'
  if (parsePianoProgressionId(id)) return 'progressions'
  if (parseStrumId(id)) return 'strumming'
  if (parsePickId(id)) return 'picking'
  if (id.startsWith('custom|')) return 'custom'
  const base = exerciseKey(id)?.base.id ?? id
  return READY.find((g) => g.patterns.some((p) => p.id === base))?.title
}

/** Finds the pattern behind a saved id, or undefined if it no longer exists. */
export function findPattern(id: string, custom: readonly CustomPattern[]): Pattern | undefined {
  const spec = parseScalePatternId(id)
  if (spec) return scalePattern(spec)
  const pianoScale = parsePianoScaleId(id)
  if (pianoScale) return pianoScalePattern(pianoScale)
  const pianoChord = parsePianoChordId(id)
  if (pianoChord) return pianoChordPattern(pianoChord)
  const progression = parsePianoProgressionId(id)
  if (progression) return pianoProgressionPattern(progression)
  const inOther = exerciseKey(id)
  if (inOther) return inKey(inOther.base, inOther.root)
  const changes = parseChordChangeId(id)
  if (changes) return chordChangePattern(changes)
  const strum = parseStrumId(id)
  if (strum) return strumPattern(strum)
  const picking = parsePickId(id)
  if (picking) return pickPattern(picking)
  const own = custom.find((c) => `custom|${c.id}` === id && !c.deleted)
  if (own) return customToPattern(own)
  return READY.flatMap((g) => g.patterns).find((p) => p.id === id)
}
