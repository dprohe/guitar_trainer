import { parseDegree } from '../theory/notes'
import { parseProgression } from '../theory/numerals'
import { SCALES, type ScaleType } from '../theory/scales'

export interface Advice {
  scales: ScaleType[]
  /** Whether they hold every note of every chord */
  exact: boolean
}

const scale = (id: string) => SCALES.find((s) => s.id === id)!
const pitches = (degrees: readonly string[]) => degrees.map((d) => ((parseDegree(d).semitones % 12) + 12) % 12)
/** Most familiar first */
const SEVEN = ['ionian', 'aeolian', 'dorian', 'mixolydian', 'lydian', 'phrygian', 'harmonicMinor', 'melodicMinor', 'phrygianDominant']

/** Scales on the key note that suit a progression, the easiest first. */
export function scalesFor(progression: string): Advice {
  const chords = parseProgression(progression)
  const root = (degree: string) => parseDegree(degree).semitones
  const notes = new Set(chords.flatMap((c) => pitches(c.chord.degrees).map((p) => (p + root(c.degree) + 12) % 12)))
  const missing = (s: ScaleType) => [...notes].filter((n) => !pitches(s.degrees).includes(n)).length
  const all = SEVEN.map(scale)
  const fits = all.filter((s) => missing(s) === 0)
  const home = chords.find((c) => c.degree === '1')?.chord.id
  // The blues puts minor over major chords on purpose, which no single scale contains.
  if (fits.length === 0 && home && ['7', '9', '13', '7#9'].includes(home)) {
    return { scales: ['blues', 'minorPentatonic', 'majorPentatonic', 'mixolydian'].map(scale), exact: false }
  }
  const least = Math.min(...all.map(missing))
  const chosen = fits.length ? fits : all.filter((s) => missing(s) === least)
  const inside = (id: string) => chosen.some((s) => pitches(scale(id).degrees).every((p) => pitches(s.degrees).includes(p)))
  const small = [...(inside('minorPentatonic') ? ['minorPentatonic', 'blues'] : []), ...(inside('majorPentatonic') ? ['majorPentatonic'] : [])]
  return { scales: [...small.map(scale), ...chosen], exact: fits.length > 0 }
}
