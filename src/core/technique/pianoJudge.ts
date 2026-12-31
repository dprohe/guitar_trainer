import { weakBars, type WeakBar } from '../listen/songNotes'
import { toMidi } from '../theory/notes'
import { apart, ENOUGH, group, lessEven, type Group, type Habits } from './drumHabits'
import type { Finger, Hand, KeyNote, PianoPart } from './piano'
import { TimingJudge, type BarTiming, type Timing } from './timingJudge'

/** A key to press. `bar` is known in a song. */
export interface Expected { beat: number; midi: number; hand: Hand; finger?: Finger; bar?: number }
export interface PlayedKey { note: Expected; late: number; force?: number }

/** Both hands can have the same key, which is only pressed once. */
const once = (notes: readonly Expected[]): Expected[] => {
  const found = new Map<string, Expected>()
  for (const note of notes) {
    const id = `${note.beat}/${note.midi}`
    if (!found.has(id)) found.set(id, note)
  }
  return [...found.values()]
}

const keyOf = ({ beat, note, hand, finger }: KeyNote): Expected => ({ beat, midi: toMidi(note), hand, ...(finger && { finger }) })

/** Compares the keys that are pressed with a part that repeats, or with one hand of it */
export class PianoJudge {
  private readonly judge: TimingJudge<Expected>
  private readonly others: TimingJudge<Expected>

  constructor(part: PianoPart | readonly Expected[], length: number, hands: Hand | 'both' = 'both') {
    const notes = 'notes' in part ? part.notes.map(keyOf) : part
    const mine = (n: Expected) => hands === 'both' || n.hand === hands
    this.judge = new TimingJudge(once(notes.filter(mine)), length)
    this.others = new TimingJudge(once(notes.filter((n) => !mine(n))), length)
  }

  /** Milliseconds late, 'extra' if this key is not written there, or null if it does not count: in a count-in, or for the other hand */
  press(pass: number, beat: number, midi: number, tempo: number, force?: number): number | 'extra' | null {
    const fits = (n: Expected) => n.midi === midi
    const late = this.judge.strike(pass, beat, fits, tempo, force)
    if (late !== null) return late
    if (beat < 0 || this.others.strike(pass, beat, fits, tempo) !== null) return null
    this.judge.addExtra(pass)
    return 'extra'
  }

  weakBars(passes: readonly number[]): WeakBar[] {
    return weakBars(this.judge.notes, (pass) => this.played(pass).map((p) => p.note), passes)
  }

  score(pass: number): Timing {
    return this.judge.timing(pass)
  }

  byBar(pass: number, beatsPerBar: number): BarTiming[] {
    return this.judge.byBar(pass, beatsPerBar)
  }

  played(pass: number): PlayedKey[] {
    return this.judge.playedNotes(pass)
  }
}

const NAMES: Record<Hand, string> = { R: 'Right hand', L: 'Left hand' }
const amount = (ms: number) => `${Math.abs(Math.round(ms))} ms ${ms > 0 ? 'later' : 'earlier'}`

/**
 * Looks for habits of the hands, and of single fingers within a hand. The keys cannot tell which finger pressed them, so the
 * fingers are those that are written. Null if there is too little to go by.
 */
export function pianoHabits(notes: readonly PlayedKey[]): Habits | null {
  const hands = (['R', 'L'] as const).map((hand) => ({ hand, own: notes.filter((n) => n.note.hand === hand) })).filter((h) => h.own.length >= ENOUGH)
  if (hands.length === 0) return null
  const groups = hands.map(({ hand, own }) => group(NAMES[hand], own))
  const findings: string[] = []
  const [right, left] = groups
  if (right && left) {
    if (apart(left, right)) findings.push(`Your left hand comes about ${amount(left.average - right.average)} than your right.`)
    for (const [a, b] of [[left, right], [right, left]] as const) {
      if (lessEven(a, b)) findings.push(`Your ${a.name.toLowerCase()} is less even: ±${Math.round(a.spread)} ms, against ±${Math.round(b.spread)} ms for the other.`)
    }
  }
  for (const { hand, own } of hands) for (const finger of [1, 2, 3, 4, 5]) {
    const [mine, rest] = [own.filter((n) => n.note.finger === finger), own.filter((n) => n.note.finger !== finger)]
    if (mine.length < ENOUGH || rest.length < ENOUGH) continue
    const [one, others]: [Group, Group] = [group('', mine), group('', rest)]
    const who = `${NAMES[hand]}, finger ${finger}`
    if (apart(one, others)) findings.push(`${who} comes about ${amount(one.average - others.average)} than the others.`)
    if (one.force !== null && others.force !== null && (one.force < others.force * 0.8 || one.force > others.force * 1.25)) {
      findings.push(`${who} plays ${one.force < others.force ? 'softer' : 'louder'} than the others: ${one.force} against ${others.force}.`)
    }
  }
  return { groups, findings }
}

/** The keyboard, as set up on this device */
export interface KeyboardSettings {
  on: boolean
  /** Milliseconds between pressing a key and the moment it is noticed, as measured */
  delay: number
  /** Whether the app makes the sound. Most keyboards have sounds of their own. */
  sound: boolean
}
export const NEW_KEYBOARD: KeyboardSettings = { on: false, delay: 0, sound: false }
