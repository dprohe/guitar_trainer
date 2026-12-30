import type { NoteEvent } from '../events'
import { centsOff } from './voice'

/** A note to be sung or played in time */
export interface PartNote { beat: number; duration: number; midi: number }
export interface SungPart {
  /** What the app plays meanwhile */
  melody: readonly PartNote[]
  /** What is to be sung, one note for each note of the melody */
  own: readonly PartNote[]
  /** What is played under both, softly */
  chords: readonly { beat: number; duration: number; name: string; notes: readonly number[] }[]
  /** Beats of count-in before the first note */
  lead: number
  beatsPerBar: number
  tolerance: number
  anyOctave: boolean
  /** Plays the part to be sung softly as well */
  guide: boolean
  playChords: boolean
}
/** Where in the music a pitch was sung */
export interface PartReading { beat: number; midi: number | null }
export interface NoteResult {
  /** Cents off, or null if hardly anything was sung */
  cents: number | null
  right: boolean
  /** The note of the melody was sung instead. */
  slipped: boolean
}

/** How loud chords are, next to a melody */
const CHORD_GAIN = 0.22
/** The notes of the chords, or none if they are not wanted */
export const chordEvents = ({ chords, playChords }: SungPart): NoteEvent[] => (!playChords ? [] : chords.flatMap(({ beat, duration, notes }) =>
  notes.map((midi, i) => ({ beat, duration, midi, gain: i === 0 ? 2 * CHORD_GAIN : CHORD_GAIN, ...(i === 0 && { part: 'bass' as const }) }))))

export const beatsOf = (notes: readonly PartNote[]) => Math.max(0, ...notes.map((n) => n.beat + n.duration))

/** The first part of a note is for getting there, and at the end the next one may begin early. */
const [SETTLE, LEAVE] = [0.3, 0.1]
/** Less than this share of a note is as good as nothing. */
const COVERED = 0.5
/** This close to the melody, in cents, is singing the melody. */
const SAME = 60

const middle = (all: readonly number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]!
const mean = (all: readonly number[]) => all.reduce((a, b) => a + b, 0) / all.length

/** Compares what was sung with each note. `every` is the time between two readings, in beats. */
export function judgePart(part: SungPart, readings: readonly PartReading[], every: number): NoteResult[] {
  return part.own.map((note, i) => {
    const [from, to] = [note.beat + SETTLE * note.duration, note.beat + (1 - LEAVE) * note.duration]
    const sung = readings.flatMap((r) => (r.midi !== null && r.beat >= from && r.beat < to ? [r.midi] : []))
    if (sung.length < Math.max(1, (COVERED * (to - from)) / every)) return { cents: null, right: false, slipped: false }
    const off = sung.map((m) => centsOff(m, note.midi, part.anyOctave))
    // Single wrong readings, often an octave off, count for nothing; vibrato evens out.
    const centre = middle(off)
    const cents = Math.round(mean(off.filter((c) => Math.abs(c - centre) < 150)))
    const right = Math.abs(cents) <= part.tolerance
    const other = part.melody[i]
    return { cents, right, slipped: !right && other !== undefined && other.midi !== note.midi && Math.abs(centsOff(middle(sung), other.midi, part.anyOctave)) <= SAME }
  })
}

/** This share of the notes has to be right. */
const ENOUGH = 0.8
const LITTLE = 10
/** Further off is another note, not one that is out of tune. */
const OTHER_NOTE = 100

/** The response to a question, in the order in which it is saved: notes, right ones, slips, and cents off on average */
export function partResponse(results: readonly NoteResult[]): string[] {
  const near = results.flatMap((r) => (r.cents !== null && Math.abs(r.cents) <= OTHER_NOTE ? [r.cents] : []))
  return [results.length, results.filter((r) => r.right).length, results.filter((r) => r.slipped).length, near.length > 0 ? Math.round(mean(near)) : 0].map(String)
}
const readResponse = (response: readonly string[]) => {
  const [notes, right, slips, cents] = response.map(Number) as [number, number, number, number]
  return { notes, right, slips, cents }
}
export function partIsRight(response: readonly string[]): boolean {
  const { notes, right } = readResponse(response)
  return right >= ENOUGH * notes
}

const times = (n: number) => (n === 1 ? 'one note' : `${n} notes`)
export function describePart(results: readonly NoteResult[]): string[] {
  const { notes, right, slips, cents } = readResponse(partResponse(results))
  const missing = results.filter((r) => r.cents === null).length
  return [
    `${right} of ${notes} notes in tune.`,
    ...(slips > 0 ? [`You slipped to the melody on ${times(slips)}.`] : []),
    ...(missing > 0 ? [`I did not hear you on ${times(missing)}.`] : []),
    ...(Math.abs(cents) >= LITTLE ? [`You were about ${Math.abs(cents)} cents ${cents < 0 ? 'flat' : 'sharp'} on average.`] : []),
  ]
}

/** Fewer melodies than this say nothing about a habit */
const MELODIES = 5
/** Looks for harmonies that are lost to the melody, or sung flat or sharp, again and again. */
export function partHabits(answers: readonly { name: string; response: string }[]): string[] {
  return [...new Set(answers.map((a) => a.name))].flatMap((name) => {
    const own = answers.filter((a) => a.name === name).map((a) => readResponse(a.response.split(' ')))
    if (own.length < MELODIES) return []
    const [notes, slips] = [own.reduce((n, a) => n + a.notes, 0), own.reduce((n, a) => n + a.slips, 0)]
    const cents = own.map((a) => a.cents)
    const lean = Math.round(mean(cents))
    const chance = Math.sqrt(mean(cents.map((c) => (c - lean) ** 2)) / cents.length)
    return [
      ...(slips >= 0.15 * notes ? [`${name}: you slipped to the melody on ${slips} of ${notes} notes.`] : []),
      ...(Math.abs(lean) > Math.max(LITTLE, 2.5 * chance) ? [`${name}: you are about ${Math.abs(lean)} cents ${lean < 0 ? 'flat' : 'sharp'} on average.`] : []),
    ]
  })
}

/** Whether the microphone hears the app itself: most of what it hears are notes that are being played. */
export function hearsApp(readings: readonly PartReading[], playing: readonly PartNote[]): boolean {
  const during = readings.filter((r) => playing.some((n) => r.beat >= n.beat && r.beat < n.beat + n.duration))
  const same = during.filter((r) => r.midi !== null
    && playing.some((n) => r.beat >= n.beat && r.beat < n.beat + n.duration && Math.abs(centsOff(r.midi!, n.midi, true)) < 40))
  return during.length >= 20 && same.length > during.length / 2
}
