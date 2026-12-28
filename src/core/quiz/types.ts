import type { NoteEvent } from '../events'

export type EarExercise = 'interval' | 'chord' | 'scale' | 'progression' | 'pitch'
export type PlayStyle = 'ascending' | 'descending' | 'together'

export interface Option {
  id: string
  label: string
}

export interface QuizSettings {
  /** Ids of the items that may be asked; these are also the answer choices */
  items: string[]
  styles: PlayStyle[]
  tempo: number
}

export interface Question {
  answerId: string
  options: Option[]
  events: NoteEvent[]
  tempo: number
  /** Extra facts to break statistics down by, e.g. { style: 'ascending' } */
  dimensions: Record<string, string>
  /** Shown after answering, e.g. the notes played */
  reveal: string
}

export interface Preset {
  name: string
  items: string[]
}

/** Shared by every module so practice sessions can pick from any of them. */
export interface ExerciseDefinition {
  module: string
  id: string
  title: string
  prompt: string
  styles: readonly PlayStyle[]
  presets: readonly Preset[]
  defaults: QuizSettings
}

/** Returns a number in [0, 1); injected so tests are repeatable. */
export type Rng = () => number
