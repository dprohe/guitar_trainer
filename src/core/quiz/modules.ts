import { EAR_EXERCISES } from './ear'
import type { InstrumentId } from '../instrument'
import { BASS_FRETBOARD_EXERCISES, FRETBOARD_EXERCISES } from './fretboard'
import { CALLS } from './phrases'
import { READING_EXERCISES, VOICE_READING_EXERCISES } from './reading'
import { DRUM_RHYTHM_EXERCISES, RHYTHM_EXERCISES } from './rhythm'
import { SINGING_EXERCISES } from './singing'
import { THEORY_EXERCISES } from './theory'
import type { ExerciseDefinition } from './types'

export interface ModuleDefinition {
  id: string
  title: string
  exercises: readonly ExerciseDefinition[]
}

export const MODULES: readonly ModuleDefinition[] = [
  { id: 'ear', title: 'Ear training', exercises: Object.values(EAR_EXERCISES) },
  { id: 'fretboard', title: 'Fretboard', exercises: FRETBOARD_EXERCISES },
  { id: 'theory', title: 'Theory', exercises: THEORY_EXERCISES },
  { id: 'rhythm', title: 'Rhythm', exercises: RHYTHM_EXERCISES },
]

/** Chord shapes are for guitar. Ear training, rhythm and the rest of theory are the same for everyone, and so are their results. */
const GUITAR_ONLY = ['theory-name-shape', 'theory-draw-shape']
const BASS_MODULES: readonly ModuleDefinition[] = MODULES.map((m) => ({
  ...m, exercises: m.id === 'fretboard' ? BASS_FRETBOARD_EXERCISES : m.exercises.filter((e) => !GUITAR_ONLY.includes(e.id)),
}))
/** Reading notes takes the place of finding them on a neck. */
const PIANO_MODULES: readonly ModuleDefinition[] = BASS_MODULES.map((m) => (m.id === 'fretboard' ? { id: 'reading', title: 'Reading', exercises: READING_EXERCISES } : m))
/** Drums have no notes to name, so they have only this. */
const DRUM_MODULES: readonly ModuleDefinition[] = [{ id: 'rhythm', title: 'Rhythm', exercises: DRUM_RHYTHM_EXERCISES }]
const VOICE_MODULES: readonly ModuleDefinition[] = PIANO_MODULES.map((m) => (m.id === 'reading' ? { ...m, exercises: VOICE_READING_EXERCISES } : m))
const BY_INSTRUMENT: Record<InstrumentId, readonly ModuleDefinition[]> = { guitar: MODULES, bass: BASS_MODULES, drums: DRUM_MODULES, piano: PIANO_MODULES, voice: VOICE_MODULES }
/** These can be done without the instrument. */
export const quizModules = (instrument: InstrumentId) => BY_INSTRUMENT[instrument]
/** Quizzes that are answered with the instrument itself, which are parts of Technique. Their answers are filed under their own module. */
export const playedQuizzes = (instrument: InstrumentId): readonly ExerciseDefinition[] => [...(instrument === 'voice' ? SINGING_EXERCISES : []), CALLS[instrument]]

/** Any exercise by its id, whatever it is for */
export const findExercise = (id: string): ExerciseDefinition | undefined =>
  [...Object.values(BY_INSTRUMENT).flat().flatMap((m) => m.exercises), ...SINGING_EXERCISES, ...Object.values(CALLS)].find((e) => e.id === id)
