import type { Neck } from './fretboard'
import type { Distance } from './notes'

export interface IntervalType extends Distance {
  id: string
  name: string
}

export const INTERVALS: readonly IntervalType[] = [
  { id: 'm2', name: 'Minor 2nd', steps: 1, semitones: 1 },
  { id: 'M2', name: 'Major 2nd', steps: 1, semitones: 2 },
  { id: 'm3', name: 'Minor 3rd', steps: 2, semitones: 3 },
  { id: 'M3', name: 'Major 3rd', steps: 2, semitones: 4 },
  { id: 'P4', name: 'Perfect 4th', steps: 3, semitones: 5 },
  { id: 'TT', name: 'Tritone', steps: 4, semitones: 6 },
  { id: 'P5', name: 'Perfect 5th', steps: 4, semitones: 7 },
  { id: 'm6', name: 'Minor 6th', steps: 5, semitones: 8 },
  { id: 'M6', name: 'Major 6th', steps: 5, semitones: 9 },
  { id: 'm7', name: 'Minor 7th', steps: 6, semitones: 10 },
  { id: 'M7', name: 'Major 7th', steps: 6, semitones: 11 },
  { id: 'P8', name: 'Octave', steps: 7, semitones: 12 },
]

/** Farther apart than this, one hand position no longer reaches both notes. */
const REACH = 4

export interface IntervalPlace {
  /** How many strings thinner the higher note is */
  over: number
  /** Frets from the lower note to the higher one; negative is towards the nut */
  shift: number
  /** The strings the lower note can be on, thickest first */
  from: number[]
}

/**
 * Where the higher note of an interval lies, on the same string or up to two strings over. Strings that are
 * tuned differently from the rest, such as G and B on a guitar, give a place of their own.
 */
export function intervalPlaces(semitones: number, neck: Neck): IntervalPlace[] {
  return [0, 1, 2].filter((over) => Math.abs(semitones - 5 * over) <= REACH).flatMap((over) => {
    const places = new Map<number, number[]>()
    for (const string of neck.strings.filter((s) => s > over)) {
      const shift = semitones - (neck.open[string - over]! - neck.open[string]!)
      places.set(shift, [...places.get(shift) ?? [], string])
    }
    return [...places].map(([shift, from]) => ({ over, shift, from }))
  })
}
