import { EAR_EXERCISES } from './ear'
import { FRETBOARD_EXERCISES } from './fretboard'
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
]
