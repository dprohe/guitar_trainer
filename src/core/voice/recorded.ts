import type { Repeat } from '../recording/take'
import { lower, octavesOff, type NoteResult, type PartNote, type PartReading } from './part'
import { judgeNotes, partIn, type VoicePart } from './patterns'
import { sungName } from './voice'

/** Seconds between two readings of the pitch in a recording */
export const STEP = 0.02
/** A pitch at a moment of a recording, in seconds */
export interface TakePitch { at: number; midi: number | null }

export interface SungRound {
  own: PartNote[]
  readings: PartReading[]
  results: NoteResult[]
}
/** Compares one round of a recording with the pattern. Undefined if it was not to be sung. */
export function sungRound(part: VoicePart, { from, to, tempo, key }: Repeat, pitches: readonly TakePitch[], tolerance: number): SungRound | undefined {
  if (key === undefined) return undefined
  const own = partIn(part, key)
  const perSecond = tempo / 60
  const heard = pitches.flatMap((p) => (p.at >= from && p.at < to ? [{ beat: (p.at - from) * perSecond, midi: p.midi }] : []))
  const readings = lower(heard, 12 * octavesOff(own, heard))
  return { own, readings, results: judgeNotes(own, readings, STEP * perSecond, tolerance) }
}

export interface Miss { at: number; text: string }
/** The notes that were off, and when to start listening to hear each of them, in seconds */
export function missesOf({ own, results }: { own: readonly PartNote[]; results: readonly NoteResult[] }, { from, tempo }: Pick<Repeat, 'from' | 'tempo'>): Miss[] {
  return results.flatMap(({ cents, right }, i) => {
    const { midi, beat } = own[i]!
    if (right) return []
    const how = cents === null ? 'not heard' : `${Math.abs(cents)} cents ${cents < 0 ? 'flat' : 'sharp'}`
    return [{ at: Math.max(0, from + (beat * 60) / tempo - BEFORE), text: `${sungName(midi)}: ${how}` }]
  })
}
/** A little of the note before belongs to it, to hear the way there. */
const BEFORE = 0.3

/** How much of a long recording is shown at once, in seconds */
export const PAGE = 8
/** The half steps to draw: everything that was sung in this time, but at least an octave */
export function rangeOf(pitches: readonly TakePitch[]): [number, number] {
  const sung = pitches.flatMap((p) => (p.midi === null ? [] : [p.midi])).sort((a, b) => a - b)
  if (sung.length === 0) return [54, 66]
  // Single wrong readings are left out.
  const at = (share: number) => sung[Math.floor(share * (sung.length - 1))]!
  const [low, high] = [Math.floor(at(0.02)) - 1, Math.ceil(at(0.98)) + 1]
  const missing = Math.max(0, 12 - (high - low))
  return [low - Math.floor(missing / 2), high + Math.ceil(missing / 2)]
}
