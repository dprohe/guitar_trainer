import type { InstrumentId } from '../instrument'
import { parseNote, pitchName, toMidi } from '../theory/notes'
import { pitchOf } from '../theory/pitches'

export interface Tuning {
  id: string
  name: string
  /** From the thickest string to the thinnest. Empty for any note. */
  notes: readonly string[]
}

const tuning = (id: string, name: string, notes: string): Tuning => ({ id, name, notes: notes.split(' ').filter(Boolean) })

export const TUNINGS: readonly Tuning[] = [
  tuning('standard', 'Standard', 'E2 A2 D3 G3 B3 E4'),
  tuning('half-down', 'Half step down', 'Eb2 Ab2 Db3 Gb3 Bb3 Eb4'),
  tuning('whole-down', 'Whole step down', 'D2 G2 C3 F3 A3 D4'),
  tuning('drop-d', 'Drop D', 'D2 A2 D3 G3 B3 E4'),
  tuning('double-drop-d', 'Double drop D', 'D2 A2 D3 G3 B3 D4'),
  tuning('drop-c', 'Drop C', 'C2 G2 C3 F3 A3 D4'),
  tuning('dadgad', 'DADGAD', 'D2 A2 D3 G3 A3 D4'),
  tuning('open-g', 'Open G', 'D2 G2 D3 G3 B3 D4'),
  tuning('open-d', 'Open D', 'D2 A2 D3 F#3 A3 D4'),
  tuning('open-e', 'Open E', 'E2 B2 E3 G#3 B3 E4'),
  tuning('seven', '7 strings', 'B1 E2 A2 D3 G3 B3 E4'),
  tuning('any', 'Any note', ''),
]

const BASS_TUNINGS: readonly Tuning[] = [
  tuning('standard', 'Standard', 'E1 A1 D2 G2'),
  tuning('half-down', 'Half step down', 'Eb1 Ab1 Db2 Gb2'),
  tuning('whole-down', 'Whole step down', 'D1 G1 C2 F2'),
  tuning('drop-d', 'Drop D', 'D1 A1 D2 G2'),
  tuning('five', '5 strings', 'B0 E1 A1 D2 G2'),
  tuning('five-high', '5 strings with a high C', 'E1 A1 D2 G2 C3'),
  tuning('six', '6 strings', 'B0 E1 A1 D2 G2 C3'),
  tuning('any', 'Any note', ''),
]
export const tuningsFor = (instrument: InstrumentId) => (instrument === 'bass' ? BASS_TUNINGS : TUNINGS)

export interface Target {
  /** 1 is the thinnest string; null when tuning to any note */
  string: number | null
  name: string
  midi: number
}

export const targetsOf = (t: Tuning): Target[] => t.notes.map((text, i) => {
  const note = parseNote(text)
  return { string: t.notes.length - i, name: pitchName(note), midi: toMidi(note) }
})

export const REFERENCE = { min: 430, max: 450, usual: 440 }
/** Closer than most people can hear */
export const IN_TUNE = 3

/** The lowest pitch to look for, leaving room for a slack string. Standard tuning stays just above mains hum. */
export const lowestHz = (targets: readonly Target[], reference: number, instrument: InstrumentId = 'guitar') =>
  targets.length ? 0.75 * reference * 2 ** ((Math.min(...targets.map((t) => t.midi)) - 69) / 12) : instrument === 'bass' ? 28 : 40

export interface Reading {
  target: Target
  /** Hundredths of a half step; negative when too low */
  cents: number
}

/** Compares a pitch with the nearest of the targets, or with the nearest note if there are none. */
export function compare(hz: number, targets: readonly Target[], reference: number): Reading {
  const midi = 69 + 12 * Math.log2(hz / reference)
  const target = targets.length
    ? targets.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a))
    : { string: null, name: pitchOf(Math.round(midi)).label, midi: Math.round(midi) }
  return { target, cents: 100 * (midi - target.midi) }
}

export function advice({ target, cents }: Reading): string {
  if (Math.abs(cents) <= IN_TUNE) return 'In tune'
  const [is, turn] = cents < 0 ? ['Too low', 'tighten'] : ['Too high', 'loosen']
  return target.string === null ? is : `${is}: ${turn} the string`
}
