/** Standard tuning. String 6 is the low E, as guitarists number them. */
const OPEN_STRINGS: Record<number, number> = { 6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64 }

export const STRINGS = [6, 5, 4, 3, 2, 1] as const
export const STRING_NAMES: Record<number, string> = {
  6: 'low E', 5: 'A', 4: 'D', 3: 'G', 2: 'B', 1: 'high E',
}
export const MAX_FRET = 24

export type InstrumentId = 'guitar' | 'bass'

/** The strings of an instrument. Strings are numbered from the thinnest, which is 1. */
export interface Neck {
  id: InstrumentId
  /** From the thickest string to the thinnest */
  strings: readonly number[]
  /** The pitch of each open string */
  open: Readonly<Record<number, number>>
  names: Readonly<Record<number, string>>
}
export const GUITAR: Neck = { id: 'guitar', strings: STRINGS, open: OPEN_STRINGS, names: STRING_NAMES }
/** The four thick strings of a guitar, an octave lower. So every shape on those strings fits here too. */
export const BASS: Neck = {
  id: 'bass', strings: [4, 3, 2, 1], open: { 4: 28, 3: 33, 2: 38, 1: 43 }, names: { 4: 'E', 3: 'A', 2: 'D', 1: 'G' },
}
export const NECKS: Record<InstrumentId, Neck> = { guitar: GUITAR, bass: BASS }

export const pitchAt = ({ string, fret }: Position, neck: Neck) => neck.open[string]! + fret

export interface Position {
  string: number
  fret: number
}

/** On a guitar. Anything that other instruments use too needs pitchAt. */
export const midiAt = (position: Position): number => pitchAt(position, GUITAR)

export const positionId = (p: Position) => `s${p.string}f${p.fret}`

export function parsePosition(id: string): Position {
  const m = /^s([1-6])f(\d+)$/.exec(id)
  if (!m) throw new Error(`Not a fretboard position: "${id}"`)
  return { string: Number(m[1]), fret: Number(m[2]) }
}

export function positions(strings: readonly number[], [low, high]: readonly [number, number], neck = GUITAR): Position[] {
  return neck.strings.filter((s) => strings.includes(s)).flatMap((string) =>
    Array.from({ length: Math.max(0, high - low + 1) }, (_, i) => ({ string, fret: low + i })))
}

export interface TriadShape {
  /** Low string first */
  positions: Position[]
  /** 0 = root in the bass, 1 = first inversion, 2 = second inversion */
  inversion: number
}

const MAX_SPAN = 4

/** Every close-voiced shape on three neighbouring strings, for a triad given as semitones. */
export function triadShapes(
  rootPitch: number, semitones: readonly number[],
  strings: readonly number[], [low, high]: readonly [number, number],
): TriadShape[] {
  const shapes: TriadShape[] = []
  for (const top of [4, 3, 2, 1]) {
    const set = [top + 2, top + 1, top]
    if (!set.every((s) => strings.includes(s))) continue
    for (let inversion = 0; inversion < 3; inversion++) {
      const voices = semitones.map((s, i) => rootPitch + s + (i < inversion ? 12 : 0)).sort((a, b) => a - b)
      for (let octave = 0; octave <= 8; octave++) {
        const placed = set.map((string, i) => ({ string, fret: voices[i]! + 12 * octave - OPEN_STRINGS[string]! }))
        const frets = placed.map((p) => p.fret)
        if (Math.min(...frets) < low || Math.max(...frets) > high) continue
        if (Math.max(...frets) - Math.min(...frets) > MAX_SPAN) continue
        shapes.push({ positions: placed, inversion })
      }
    }
  }
  return shapes
}
