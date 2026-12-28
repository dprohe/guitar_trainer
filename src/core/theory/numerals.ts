import { chordType, type ChordType } from './chords'
import { parseDegree, spell, transpose, type Note } from './notes'

export interface NumeralChord {
  /** Text as normalised, e.g. "bVII7" */
  text: string
  /** Scale degree relative to the major scale, e.g. "b7" */
  degree: string
  chord: ChordType
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

const MAJOR_SUFFIX: Record<string, string> = {
  '': 'maj', '7': '7', maj7: 'maj7', M7: 'maj7', '6': '6', '9': '9', maj9: 'maj9', '13': '13',
  '7#9': '7#9', add9: 'add9', sus2: 'sus2', sus4: 'sus4', '5': '5', '+': 'aug', aug: 'aug',
}
const MINOR_SUFFIX: Record<string, string> = {
  '': 'min', '7': 'm7', maj7: 'mMaj7', '6': 'm6', '9': 'm9', dim: 'dim', '°': 'dim', o: 'dim',
  dim7: 'dim7', '°7': 'dim7', o7: 'dim7', m7b5: 'm7b5', '7b5': 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5',
}

/** Upper case is major, lower case is minor. Degrees are relative to the major scale. */
export function parseNumeral(text: string): NumeralChord {
  const m = /^([b#]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(.*)$/.exec(text)
  if (!m) throw new Error(`"${text}" is not a roman numeral chord`)
  const roman = m[2]!
  const isMajor = roman === roman.toUpperCase()
  const id = (isMajor ? MAJOR_SUFFIX : MINOR_SUFFIX)[m[3]!]
  if (!id) throw new Error(`Unknown chord ending "${m[3]}" in "${text}"`)
  return {
    text,
    degree: m[1]! + (ROMAN.indexOf(roman.toUpperCase()) + 1),
    chord: chordType(id),
  }
}

/** Accepts "I -> IV -> V7", "I - IV - V7", "I, IV, V7" or "I IV V7". */
export function parseProgression(text: string): NumeralChord[] {
  const parts = text.split(/(?:->|→|[-–,|\s])+/).filter(Boolean)
  if (parts.length < 2) throw new Error('Enter at least two chords, e.g. I -> IV -> V7')
  if (parts.length > 16) throw new Error('A progression can have at most 16 chords')
  return parts.map(parseNumeral)
}

export function progressionLabel(chords: readonly NumeralChord[]): string {
  return chords.map((c) => c.text).join(' → ')
}

/** Notes for each chord. Roots above the 4th drop an octave to keep the bass compact. */
export function realize(chords: readonly NumeralChord[], tonic: Note): Note[][] {
  return chords.map((c) => {
    const d = parseDegree(c.degree)
    const root = transpose(tonic, d)
    return spell(d.steps > 3 ? { ...root, octave: root.octave - 1 } : root, c.chord.degrees)
  })
}

/** Identifies how a progression sounds when the key is unknown. */
export function soundSignature(chords: readonly NumeralChord[]): string {
  const roots = chords.map((c) => parseDegree(c.degree).semitones)
  return chords
    .map((c, i) => `${(((roots[i]! - roots[0]!) % 12) + 12) % 12}:${c.chord.id}`)
    .join(' ')
}
