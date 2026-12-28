import { toMidi, type Note } from './notes'

/** The twelve notes regardless of spelling, in order from C. */
export const PITCHES: readonly { id: string; label: string }[] = [
  'C', 'C# / Db', 'D', 'D# / Eb', 'E', 'F', 'F# / Gb', 'G', 'G# / Ab', 'A', 'A# / Bb', 'B',
].map((label) => ({ id: label.split(' ')[0]!, label }))

export const NATURALS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

export function pitchOf(midi: number): { id: string; label: string } {
  return PITCHES[((midi % 12) + 12) % 12]!
}

export const pitchIdOf = (note: Note) => pitchOf(toMidi(note)).id
