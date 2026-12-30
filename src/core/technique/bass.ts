import { BASS } from '../theory/fretboard'
import type { ExerciseGroup } from './exercises'
import type { Pattern, TabNote } from './patterns'

const STRING: Record<string, number> = { E: 4, A: 3, D: 2, G: 1 }
const GHOST_GAIN = 0.55
const NOTE = /^([hp]?)([EADG])(\d+)(x?)([TPim]?)$/

/**
 * Reads a line written as one word per step, such as "E3T - D5P hD7 A5x .":
 * a string and fret, then x for a ghost note, then the finger. h and p in front are hammer-ons and pull-offs.
 * - lets the last note ring on and . is silence. Without fingers, the index and middle finger take turns.
 */
export function bassLine(
  id: string, name: string, text: string,
  { perBeat = 2, beatsPerBar = 4, tempo = 60, chords }: { perBeat?: number; beatsPerBar?: number; tempo?: number; chords?: string } = {},
): Pattern {
  const steps = text.trim().split(/\s+/).filter((step) => step !== '|')
  const bars = steps.length / perBeat / beatsPerBar
  if (!Number.isInteger(bars)) throw new Error(`"${name}" does not fill whole bars`)
  const notes: TabNote[] = []
  let plucks = 0
  let ringing = false
  steps.forEach((step, i) => {
    const last = notes.at(-1)
    if (step === '.') ringing = false
    else if (step === '-') {
      if (last && ringing) last.duration += 1 / perBeat
    } else {
      const [, slur, string, fret, ghost, finger] = NOTE.exec(step) ?? []
      if (!string) throw new Error(`"${step}" in "${name}" is not a note`)
      ringing = true
      notes.push({
        beat: i / perBeat, duration: 1 / perBeat, string: STRING[string]!, fret: Number(fret),
        ...(ghost && { muted: true, gain: GHOST_GAIN }),
        ...(slur ? { slur: slur as 'h' | 'p' } : { finger: (finger || (plucks++ % 2 === 0 ? 'i' : 'm')) as NonNullable<TabNote['finger']> }),
      })
    }
  })
  const names = chords?.split(' ')
  return {
    id: `bass|${id}`, name, beatsPerBar, bars, notes, defaultTempo: tempo, neck: BASS,
    ...(names && { chords: names.map((chord, i) => ({ beat: (i * bars * beatsPerBar) / names.length, name: chord })) }),
  }
}

const NAMES = ['E', 'A', 'D', 'G']
const times = (count: number, text: string) => Array(count).fill(text).join(' ')
/** The same frets on every string going up, then the other frets coming back */
const across = (up: (string: string) => string, down = up) => [...NAMES.map(up), ...[...NAMES].reverse().map(down)].join(' ')
const frets = (list: readonly number[]) => (string: string) => list.map((f) => `${string}${f}`).join(' ')
const fingers = (order: readonly number[]) => {
  const at = order.map((f) => 4 + f)
  return across(frets(at), frets([...at].reverse()))
}
const trill = (fret: number) => across((s) => `${s}5 h${s}${fret} p${s}5 h${s}${fret}`)

/** The ids never change, since scores are filed under them. So do the titles, which saved sessions refer to. */
export const BASS_EXERCISES: readonly ExerciseGroup[] = [
  {
    title: 'Warm-ups',
    patterns: [
      bassLine('warmup-chromatic', 'Slow chromatic, one finger per fret', fingers([1, 2, 3, 4])),
      bassLine('warmup-1324', 'Finger order 1-3-2-4', fingers([1, 3, 2, 4])),
      bassLine('warmup-1423', 'Finger order 1-4-2-3', fingers([1, 4, 2, 3])),
      bassLine('warmup-open', 'Open strings, index and middle finger', across((s) => times(4, `${s}0`))),
    ],
  },
  {
    title: 'Fingerstyle',
    patterns: [
      bassLine('finger-repeat', 'Even sixteenths on one note', across((s) => times(8, `${s}5`)), { perBeat: 4 }),
      bassLine('finger-cross', 'Changing strings on every note', 'E5 A5 E5 A5 E7 A7 E7 A7 | A5 D5 A5 D5 A7 D7 A7 D7 | D5 G5 D5 G5 D7 G7 D7 G7 | A5 D5 A5 D5 A7 D7 A7 D7'),
      bassLine('finger-rake', 'Raking down with one finger', 'G7i D7i A7i E7i E5m E7i E5m E7i | G5i D5i A5i E5i E7m E5i E7m E5i'),
      bassLine('finger-skip', 'Skipping a string', 'E5 D5 E7 D7 E5 D5 E7 D7 | A5 G5 A7 G7 A5 G5 A7 G7'),
      bassLine('finger-gallop', 'Gallop', times(4, 'E5i - E5m E5i') + ' | ' + times(4, 'A5i - A5m A5i'), { perBeat: 4 }),
      bassLine('finger-triplets', 'Triplets, so each beat starts with the other finger', across((s) => `${s}5 ${s}7 ${s}5 ${s}7 ${s}5 ${s}7`), { perBeat: 3 }),
    ],
  },
  {
    title: 'Octaves and fifths',
    patterns: [
      bassLine('octaves', 'Octaves', 'E3 D5 E3 D5 E5 D7 E5 D7 | E7 D9 E7 D9 E5 D7 E5 D7'),
      bassLine('octaves-high', 'Octaves on the A and G strings', 'A3 G5 A3 G5 A5 G7 A5 G7 | A7 G9 A7 G9 A5 G7 A5 G7'),
      bassLine('root-fifth', 'Root and fifth', 'E3 - A5 - E3 - A5 - | A3 - D5 - A3 - D5 - | A5 - D7 - A5 - D7 - | A3 - D5 - A3 - D5 -', { chords: 'G C D C' }),
      bassLine('root-fifth-octave', 'Root, fifth and octave', 'E3 - A5 - D5 - A5 - | A3 - D5 - G5 - D5 - | A5 - D7 - G7 - D7 - | A3 - D5 - G5 - D5 -', { chords: 'G C D C' }),
    ],
  },
  {
    title: 'Arpeggios',
    patterns: [
      bassLine('arpeggio-maj', 'Major', 'A3 D2 D5 G5 G5 D5 D2 A3', { chords: 'C' }),
      bassLine('arpeggio-min', 'Minor', 'A3 A6 D5 G5 G5 D5 A6 A3', { chords: 'Cm' }),
      bassLine('arpeggio-maj7', 'Major 7', 'A3 D2 D5 G4 G5 G4 D5 D2', { chords: 'Cmaj7' }),
      bassLine('arpeggio-7', 'Dominant 7', 'A3 D2 D5 G3 G5 G3 D5 D2', { chords: 'C7' }),
      bassLine('arpeggio-m7', 'Minor 7', 'A3 A6 D5 G3 G5 G3 D5 A6', { chords: 'Cm7' }),
      bassLine('arpeggio-m7b5', 'Half-diminished', 'A3 A6 D4 G3 G5 G3 D4 A6', { chords: 'Cm7b5' }),
      bassLine('arpeggio-251', 'Through a ii–V–I', 'A5 D3 D7 G5 G7 G5 D7 D3 | E3 A2 A5 D3 D5 D3 A5 A2 | A3 D2 D5 G4 G5 G4 D5 D2 | A3 D2 D5 G4 G5 G4 D5 A4',
        { chords: 'Dm7 G7 Cmaj7 Cmaj7' }),
    ],
  },
  {
    title: 'Walking bass',
    patterns: [
      bassLine('walk-251', 'ii–V–I in C', 'A5 D3 D7 D6 | D5 D3 A5 A4 | A3 D2 D5 D7 | D5 D2 A3 A4', { perBeat: 1, chords: 'Dm7 G7 C C' }),
      bassLine('walk-blues', '12-bar blues in G', `
        E3 A2 A5 D2 | D3 D2 A5 A2 | E3 A2 A5 D2 | E3 A2 A5 A2 | A3 D2 D5 D7 | D8 D7 D5 D4 |
        D5 D3 A5 A2 | E3 A2 A5 A6 | A5 D4 D7 A4 | A3 D2 D5 D4 | D5 D3 A5 A2 | A5 A3 A0 E2`,
      { perBeat: 1, tempo: 80, chords: 'G7 G7 G7 G7 C7 C7 G7 G7 D7 C7 G7 D7' }),
      bassLine('walk-minor', 'i–iv–V in A minor', 'E5 E8 A7 A5 | A5 A8 A5 E4 | E5 E8 A7 A8 | A7 A5 E7 E4', { perBeat: 1, chords: 'Am Dm Am E7' }),
    ],
  },
  {
    title: 'Grooves',
    patterns: [
      bassLine('groove-eighths', 'Driving eighths', [ 'E3', 'A3', 'A5', 'A3' ].map((n) => times(8, n)).join(' | '), { chords: 'G C D C' }),
      bassLine('groove-disco', 'Disco octaves', [ 'E5 D7', 'E3 D5', 'E1 D3', 'E3 D5' ].map((n) => times(4, n)).join(' | '), { tempo: 80, chords: 'A G F G' }),
      bassLine('groove-pushed', 'Pushed ahead of the beat', 'E3 - . E3 - E3 A5 D5 | A3 - . A3 - A3 D5 G5', { chords: 'G C' }),
      bassLine('groove-shuffle', 'Shuffle', `${times(2, 'E3 - E3 A2 - A2 A5 - A5 D2 - A5')} | ${times(2, 'A3 - A3 D2 - D2 D5 - D5 D7 - D5')}`, { perBeat: 3, chords: 'G7 G7 C7 C7' }),
      bassLine('groove-funk', 'Funk sixteenths with ghost notes', 'E5 . E5x E5 . E5x D7 . E5 . E5x G5 . D7 E5x E3', { perBeat: 4, chords: 'Am7' }),
      bassLine('groove-late', 'Leaving out the first beat', '. - A5 A5 D7 - A5 - | . - A3 A3 D5 - A3 -', { chords: 'D C' }),
    ],
  },
  {
    title: 'Slap and pop',
    patterns: [
      bassLine('slap-thumb', 'Thumb only', across((s) => times(4, `${s}5T`))),
      bassLine('slap-octaves', 'Thumb and pop in octaves', 'E3T D5P E3T D5P E5T D7P E5T D7P | A3T G5P A3T G5P A5T G7P A5T G7P'),
      bassLine('slap-ghost', 'Ghost notes with the thumb', times(2, 'E5T E5xT D7P E5xT') + ' ' + times(2, 'E3T E3xT D5P E3xT'), { perBeat: 4 }),
      bassLine('slap-hammer', 'Slap, hammer-on and pop', 'E5T hE7 D7P E5xT E5T hE7 D7P E5xT A5T hA7 G7P A5xT A5T hA7 G7P A5xT', { perBeat: 4 }),
      bassLine('slap-pull', 'Pop and pull off', 'E5T . G7P pG5 E5T . D7P pD5 E3T . G7P pG5 E3T . D7P pD5', { perBeat: 4 }),
      bassLine('slap-triplets', 'Triplets: thumb, hammer-on, pop', times(4, 'E5T hE7 D7P') + ' | ' + times(4, 'A5T hA7 G7P'), { perBeat: 3 }),
    ],
  },
  {
    title: 'Ghost notes and muting',
    patterns: [
      bassLine('ghost-every-other', 'Every other note muted', across((s) => times(4, `${s}5 ${s}5x`)), { perBeat: 4 }),
      bassLine('ghost-moving', 'One note moves through the beat', 'E5 E5x E5x E5x E5x E5 E5x E5x E5x E5x E5 E5x E5x E5x E5x E5', { perBeat: 4 }),
      bassLine('mute-short', 'Short notes with silence between', 'E5 . E5 . A5 . A5 . | D5 . D5 . A5 . A5 .'),
    ],
  },
  {
    title: 'Hammer-ons and pull-offs',
    patterns: [6, 7, 8].map((fret) => bassLine(`trill-1${fret - 4}`, `Fingers 1 and ${fret - 4} on every string`, trill(fret), { perBeat: 4 })),
  },
]
