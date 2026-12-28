/** Spelled notes. A note keeps its letter, so Eb and D# stay distinct. */
export interface Note {
  /** 0 = C, 1 = D ... 6 = B */
  letter: number
  /** -1 = flat, 1 = sharp, and so on */
  accidental: number
  /** Scientific octave: C4 is middle C (MIDI 60) */
  octave: number
}

/** A distance measured in both letter names and semitones. */
export interface Distance {
  steps: number
  semitones: number
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const
/** Semitones above C for each letter; also the major scale. */
export const MAJOR_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const

const mod = (n: number, m: number) => ((n % m) + m) % m

/** Semitones from a letter to the letter `steps` above it in the major scale. */
export function majorSemitones(steps: number): number {
  return MAJOR_SEMITONES[mod(steps, 7)]! + 12 * Math.floor(steps / 7)
}

export function toMidi(n: Note): number {
  return 12 * (n.octave + 1) + MAJOR_SEMITONES[n.letter]! + n.accidental
}

export function parseNote(text: string): Note {
  const m = /^([A-G])(#{0,2}|b{0,2})(-?\d+)?$/.exec(text)
  if (!m) throw new Error(`Not a note: "${text}"`)
  const acc = m[2]!
  return {
    letter: LETTERS.indexOf(m[1] as (typeof LETTERS)[number]),
    accidental: acc.startsWith('b') ? -acc.length : acc.length,
    octave: m[3] === undefined ? 4 : Number(m[3]),
  }
}

export function accidentalText(accidental: number): string {
  return accidental < 0 ? 'b'.repeat(-accidental) : '#'.repeat(accidental)
}

/** Name without octave, e.g. "Eb". */
export function pitchName(n: Note): string {
  return LETTERS[n.letter]! + accidentalText(n.accidental)
}

export function noteName(n: Note): string {
  return pitchName(n) + n.octave
}

export function transpose(n: Note, d: Distance, direction: 1 | -1 = 1): Note {
  const position = n.letter + direction * d.steps
  const natural: Note = {
    letter: mod(position, 7),
    accidental: 0,
    octave: n.octave + Math.floor(position / 7),
  }
  const target = toMidi(n) + direction * d.semitones
  return { ...natural, accidental: target - toMidi(natural) }
}

/** Parses a scale degree such as "1", "b3", "#11" into a distance from the root. */
export function parseDegree(degree: string): Distance {
  const m = /^(#*|b*)(\d+)$/.exec(degree)
  if (!m || m[2] === '0') throw new Error(`Not a scale degree: "${degree}"`)
  const steps = Number(m[2]) - 1
  const acc = m[1]!
  const alteration = acc.startsWith('b') ? -acc.length : acc.length
  return { steps, semitones: majorSemitones(steps) + alteration }
}

export function spell(root: Note, degrees: readonly string[]): Note[] {
  return degrees.map((d) => transpose(root, parseDegree(d)))
}

/** Roots with ordinary spellings, used when picking a random key. */
export const COMMON_ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const
