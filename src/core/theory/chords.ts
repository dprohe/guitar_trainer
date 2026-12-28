export interface ChordType {
  id: string
  name: string
  degrees: readonly string[]
}

const chord = (id: string, name: string, degrees: string): ChordType => ({
  id,
  name,
  degrees: degrees.split(' '),
})

export const CHORDS: readonly ChordType[] = [
  chord('maj', 'Major', '1 3 5'),
  chord('min', 'Minor', '1 b3 5'),
  chord('dim', 'Diminished', '1 b3 b5'),
  chord('aug', 'Augmented', '1 3 #5'),
  chord('sus2', 'Sus2', '1 2 5'),
  chord('sus4', 'Sus4', '1 4 5'),
  chord('5', 'Power (5)', '1 5 8'),
  chord('6', 'Major 6', '1 3 5 6'),
  chord('m6', 'Minor 6', '1 b3 5 6'),
  chord('7', 'Dominant 7', '1 3 5 b7'),
  chord('maj7', 'Major 7', '1 3 5 7'),
  chord('m7', 'Minor 7', '1 b3 5 b7'),
  chord('mMaj7', 'Minor major 7', '1 b3 5 7'),
  chord('m7b5', 'Half-diminished', '1 b3 b5 b7'),
  chord('dim7', 'Diminished 7', '1 b3 b5 bb7'),
  chord('add9', 'Add 9', '1 3 5 9'),
  chord('9', 'Dominant 9', '1 3 5 b7 9'),
  chord('maj9', 'Major 9', '1 3 5 7 9'),
  chord('m9', 'Minor 9', '1 b3 5 b7 9'),
  chord('7#9', '7#9 (Hendrix)', '1 3 5 b7 #9'),
  // The 11th is left out, as guitarists normally voice it.
  chord('13', 'Dominant 13', '1 3 5 b7 9 13'),
]

export function chordType(id: string): ChordType {
  const found = CHORDS.find((c) => c.id === id)
  if (!found) throw new Error(`Unknown chord type: "${id}"`)
  return found
}
