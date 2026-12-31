import { pitchAt } from '../theory/fretboard'
import { apart, ENOUGH, group, lessEven, type Habits } from '../technique/drumHabits'
import { neckOf, type Pattern, type TabNote } from '../technique/patterns'
import { TimingJudge, type BarTiming, type Timing } from '../technique/timingJudge'
import type { HeardNote } from './noteFinder'

/** A note that should be played. In a song, `beat` is in seconds at the original speed. */
export interface Expected {
  beat: number
  midi: number
  /** Cannot be checked, such as a muted string or a chord */
  muted?: boolean
  note?: TabNote
  /** In a song */
  bar?: number
}
export interface PlayedNote { note: Expected; late: number }

/** Only one note at a time can be told from the sound, so there must be no chords. */
export function canListen(pattern: Pattern): boolean {
  const beats = pattern.notes.filter((n) => !n.muted).map((n) => n.beat)
  return beats.length > 0 && new Set(beats).size === beats.length && pattern.notes.every((n) => n.after === undefined)
}

export const judgePattern = (pattern: Pattern) => new StringJudge(
  pattern.notes.map((note) => ({ beat: note.beat, midi: pitchAt(note, neckOf(pattern)), muted: note.muted ?? false, note })), pattern.bars * pattern.beatsPerBar)

/** Compares the notes that are heard from a guitar or bass with a part that repeats */
export class StringJudge {
  private readonly judge: TimingJudge<Expected>
  private readonly ghosts: TimingJudge<Expected>

  /** `window` is how many seconds off a note may be. */
  constructor(all: readonly Expected[], length: number, window?: number) {
    this.judge = new TimingJudge(all.filter((n) => !n.muted), length, true, window)
    this.ghosts = new TimingJudge(all.filter((n) => n.muted), length)
  }

  /** Milliseconds late, 'extra' if this note is not written there, or null if it does not count */
  hear(pass: number, beat: number, { midi, picked, unsure }: Pick<HeardNote, 'midi' | 'picked' | 'unsure'>, tempo: number): number | 'extra' | null {
    const heard = Math.round(midi)
    // Strong overtones can make a note seem an octave off, so that counts if nothing fits better.
    const late = this.judge.strike(pass, beat, (n) => n.midi === heard, tempo)
      ?? this.judge.strike(pass, beat, (n) => (n.midi - heard) % 12 === 0, tempo)
    if (late !== null) return late
    // One stroke can sound twice, for example when a finger lands on the fret before the string is picked, or with an echo.
    if (this.judge.isWritten(pass, beat, (n) => (n.midi - heard) % 12 === 0, tempo)) return null
    // A muted string can sound like any note, and a string that is let go makes a sound without being played.
    if (beat < 0 || !picked || unsure || this.ghosts.isWritten(pass, beat, () => true, tempo)) return null
    this.judge.addExtra(pass)
    return 'extra'
  }

  score(pass: number): Timing {
    return this.judge.timing(pass)
  }

  /** How many notes of each bar were missed in these times through, for the bars where it was at least a quarter. The worst come first. */
  weakBars(passes: readonly number[]): { bar: number; missed: number; of: number }[] {
    const bars = new Map<number, { missed: number; of: number }>()
    for (const pass of passes) {
      const hit = new Set(this.judge.playedNotes(pass).map((p) => p.note))
      for (const note of this.judge.notes) {
        if (note.bar === undefined) continue
        const count = bars.get(note.bar) ?? { missed: 0, of: 0 }
        bars.set(note.bar, { missed: count.missed + (hit.has(note) ? 0 : 1), of: count.of + 1 })
      }
    }
    return [...bars].map(([bar, n]) => ({ bar, ...n })).filter((n) => n.missed / n.of >= 0.25).sort((a, b) => b.missed / b.of - a.missed / a.of || a.bar - b.bar)
  }

  byBar(pass: number, beatsPerBar: number): BarTiming[] {
    return this.judge.byBar(pass, beatsPerBar)
  }

  played(pass: number): PlayedNote[] {
    return this.judge.playedNotes(pass)
  }
}

const PAIRS: readonly (readonly [string, (n: TabNote) => boolean, string, (n: TabNote) => boolean])[] = [
  ['Downstrokes', (n) => n.stroke === 'down', 'Upstrokes', (n) => n.stroke === 'up'],
  ['Index finger', (n) => n.finger === 'i', 'Middle finger', (n) => n.finger === 'm'],
  ['Picked notes', (n) => !n.slur, 'Hammer-ons and pull-offs', (n) => n.slur !== undefined],
]

/** Looks for habits of the picking hand. Strokes and fingers cannot be heard, so they are those that are written. Null if there is too little to go by. */
export function stringHabits(notes: readonly PlayedNote[]): Habits | null {
  const groups = []
  const findings: string[] = []
  for (const [nameA, isA, nameB, isB] of PAIRS) {
    const having = (is: (n: TabNote) => boolean) => notes.filter((n) => n.note.note && is(n.note.note))
    const [own, others] = [having(isA), having(isB)]
    if (own.length < ENOUGH || others.length < ENOUGH) continue
    const [a, b] = [group(nameA, own), group(nameB, others)]
    groups.push(a, b)
    const ms = Math.round(b.average - a.average)
    if (apart(a, b)) findings.push(`${nameB}: about ${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'earlier'} than ${nameA.toLowerCase()}.`)
    for (const [x, y] of [[a, b], [b, a]] as const) {
      if (lessEven(x, y)) findings.push(`${x.name}: less even, ±${Math.round(x.spread)} ms against ±${Math.round(y.spread)} ms.`)
    }
  }
  return groups.length > 0 ? { groups, findings } : null
}

/** Listening to a guitar or bass, as set up on this device */
export interface StringListening {
  on: boolean
  /** Milliseconds between playing a note and the moment it arrives, as measured */
  delay: number
}
export const NEW_LISTENING: StringListening = { on: false, delay: 0 }
