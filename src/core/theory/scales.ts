export interface ScaleType {
  id: string
  name: string
  degrees: readonly string[]
}

const scale = (id: string, name: string, degrees: string): ScaleType => ({
  id,
  name,
  degrees: degrees.split(' '),
})

export const SCALES: readonly ScaleType[] = [
  scale('ionian', 'Major (Ionian)', '1 2 3 4 5 6 7'),
  scale('dorian', 'Dorian', '1 2 b3 4 5 6 b7'),
  scale('phrygian', 'Phrygian', '1 b2 b3 4 5 b6 b7'),
  scale('lydian', 'Lydian', '1 2 3 #4 5 6 7'),
  scale('mixolydian', 'Mixolydian', '1 2 3 4 5 6 b7'),
  scale('aeolian', 'Natural minor (Aeolian)', '1 2 b3 4 5 b6 b7'),
  scale('locrian', 'Locrian', '1 b2 b3 4 b5 b6 b7'),
  scale('harmonicMinor', 'Harmonic minor', '1 2 b3 4 5 b6 7'),
  scale('melodicMinor', 'Melodic minor', '1 2 b3 4 5 6 7'),
  scale('majorPentatonic', 'Major pentatonic', '1 2 3 5 6'),
  scale('minorPentatonic', 'Minor pentatonic', '1 b3 4 5 b7'),
  scale('blues', 'Blues', '1 b3 4 b5 5 b7'),
  scale('phrygianDominant', 'Phrygian dominant', '1 b2 3 4 5 b6 b7'),
  scale('wholeTone', 'Whole tone', '1 2 3 #4 #5 b7'),
  scale('diminished', 'Diminished (whole-half)', '1 2 b3 4 b5 b6 6 7'),
  scale('chromatic', 'Chromatic', '1 b2 2 b3 3 4 b5 5 b6 6 b7 7'),
]
