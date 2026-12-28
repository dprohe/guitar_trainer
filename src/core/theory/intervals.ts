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
