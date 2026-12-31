import type { SungPart } from '../voice/part'
import type { Phrase } from './phrases'
import type { NoteEvent, SoundEvent } from '../events'
import type { TopicKind } from '../help/topics'
import type { DrumPart } from '../technique/drums'
import type { Hand } from '../technique/piano'
import type { Neck } from '../theory/fretboard'
import type { Note } from '../theory/notes'

export interface Option {
  id: string
  label: string
  /** Shown in place of the label */
  rhythm?: DrumPart
}

export interface QuizSettings {
  /** Ids of the items that may be asked */
  items: string[]
  /** Ids of the enabled variations, such as "ascending" */
  styles: string[]
  tempo: number
  /** Fretboard exercises only */
  strings?: number[]
  frets?: [number, number]
  /** Singing only: the lowest and highest note, how many cents off is still right, and whether another octave is too */
  range?: readonly [number, number]
  tolerance?: number
  anyOctave?: boolean
  /** Plays the part to be sung softly as well */
  guide?: boolean
  playChords?: boolean
  /** Singing at sight only: whether the first note is given, the length, and whether there are eighth notes */
  startNote?: boolean
  bars?: number
  eighths?: boolean
  /** Phrases only: whether the first note and the key are named, and whether longer ones are added after some right answers */
  showFirst?: boolean
  showKey?: boolean
  grow?: boolean
  /** How many milliseconds a clean move from one note to another may take */
  cleanMove?: number
  /** Chord shape exercises only: names of the roots that may be asked */
  roots?: string[]
}

export interface BoardView {
  strings: number[]
  frets: [number, number]
  /** Position ids to highlight */
  marks: string[]
  /** Strings that can be clicked to answer; empty when the board is only shown */
  clickable: number[]
  /** Spelling to use for each pitch; by default the sharp name */
  names?: Record<string, string>
}

export interface Question {
  ask: string
  hint?: string
  /** What the statistics are filed under */
  itemId: string
  /**
   * choice: pick one option. notes: pick exactly the right set of options.
   * board: click any one of the right positions. shape: mark a whole chord on the board. keys: press a whole chord on a piano.
   * sing: hold a note with the voice. phrase: play or sing something back on the instrument.
   */
  response: 'choice' | 'notes' | 'board' | 'shape' | 'keys' | 'sing' | 'phrase'
  options: Option[]
  /** Ids of the right option(s) or position(s) */
  answers: string[]
  /** Set when other responses than `answers` can also be right */
  accepts?: (response: readonly string[]) => boolean
  /** With `accepts`: whether one part of the response is fine by itself */
  fits?: (id: string) => boolean
  /** Turns a response into the answer kept for statistics; by default the ids themselves */
  recordAs?: (response: readonly string[]) => string
  /** Notes to read, shown large */
  notes?: string[]
  board?: BoardView
  /** The lowest and highest piano key that can be pressed on the screen */
  keys?: readonly [number, number]
  /** A chord or only a key signature on the staff of one hand */
  sheet?: { hand: Hand; fifths: number; notes: readonly Note[]
    /** Written one after the other instead of as a chord */
    apart?: boolean }
  /** A note to sing */
  sing?: {
    target: number; tolerance: number; anyOctave: boolean
    /** The note that was played, if another one is to be sung */
    from?: number
    /** Both notes are to be sung, and the way from one to the other may take this many milliseconds. */
    move?: number
  }
  /** A part to sing in time, while another one plays */
  part?: SungPart
  /** Something to play or sing back. It is played again until it is right. */
  phrase?: Phrase
  /** Heard after a wrong answer, and with Play again from then on, in place of the question */
  after?: NoteEvent[]
  /** A rhythm to read */
  rhythm?: DrumPart
  events: NoteEvent[]
  /** Heard in place of the notes, if there are drums or clicks */
  sounds?: SoundEvent[]
  /** True if the sound is the question; otherwise it is played after answering */
  listen: boolean
  tempo: number
  /** Extra facts to break statistics down by, e.g. { style: 'ascending' } */
  dimensions: Record<string, string>
  /** Shown after answering */
  reveal: string
}

export interface Preset {
  name: string
  items: string[]
}

export interface Dimension {
  id: string
  title: string
  label: (value: string) => string
}

/** Shared by every module so practice sessions can pick from any of them. */
export interface ExerciseDefinition {
  module: string
  /** Unique across all modules */
  id: string
  title: string
  itemsTitle: string
  stylesTitle: string
  styles: readonly Option[]
  dimensions: readonly Dimension[]
  presets: readonly Preset[]
  defaults: QuizSettings
  adjustableTempo: boolean
  /** What its strings and frets are on; missing for a guitar */
  neck?: Neck
  /** The sound it is always played with, if not the one that was chosen */
  tone?: 'piano'
  /** Rhythms are written on a single line, as for any instrument but drums. */
  oneLine?: boolean
  /** More to ask from now on, after several right answers in a row */
  longer?: (settings: QuizSettings) => { settings: QuizSettings; text: string } | undefined
  /** Whether "played X, answered Y" is meaningful for this exercise */
  showConfusions: boolean
  /** Looks for habits in answers of the past */
  habits?: (answers: readonly { itemId: string; answerId: string; dimensions: Record<string, string> }[]) => string[]
  /** Which explanations belong to the items and styles, if there are any */
  itemHelp?: TopicKind
  styleHelp?: TopicKind
  /** Everything that can be asked. `custom` holds user-defined progressions. */
  catalogue: (custom?: readonly string[]) => Option[]
  /** Throws an error with a readable message if the settings cannot produce a question. */
  generate: (settings: QuizSettings, rng?: Rng, custom?: readonly string[]) => Question
}

/** Returns a number in [0, 1); injected so tests are repeatable. */
export type Rng = () => number
