import type { LoopPass, SoundEvent } from '../events'
import type { ExerciseGroup } from '../technique/exercises'
import type { Pattern } from '../technique/patterns'
import { judgePart, type NoteResult, type PartNote, type PartReading } from './part'
import { voiceHabits, type VoiceRange } from './voice'

/** A pattern to sing, in half steps above the key note, so that it fits every voice */
export interface VoicePart {
  notes: readonly { beat: number; duration: number; step: number }[]
  /** Played before each round, to give the key */
  chord: readonly number[]
}

const BAR = 4
const MAJOR = [0, 2, 4, 5, 7, 9, 11]
export const CHORDS = { major: [0, 4, 7], minor: [0, 3, 7], dim: [0, 3, 6] } as const

/** Reads steps of the major scale: "b3" is a half step lower, 8 is an octave up, 0 is the step below 1, and "1:2" lasts two beats. */
export function parseSteps(text: string, usual: number): VoicePart['notes'] {
  let beat = 0
  return text.split(' ').map((word) => {
    const found = /^([b#]?)(-?\d+)(?::([\d.]+))?$/.exec(word)
    if (!found) throw new Error(`Cannot read the step "${word}".`)
    const from = Number(found[2]) - 1
    const step = MAJOR[((from % 7) + 7) % 7]! + 12 * Math.floor(from / 7) + (found[1] === 'b' ? -1 : found[1] === '#' ? 1 : 0)
    const duration = found[3] === undefined ? usual : Number(found[3])
    const note = { beat, duration, step }
    beat += duration
    return note
  })
}

interface Options { about: string; chord?: keyof typeof CHORDS; tempo?: number; each?: number }
/** The last note is held to the end of its bar, for at least a beat. */
function voicePattern(id: string, name: string, steps: string, { about, chord = 'major', tempo = 80, each = 0.5 }: Options): Pattern {
  const notes = [...parseSteps(steps, each)]
  const last = notes.at(-1)!
  const bars = Math.ceil((last.beat + 1) / BAR)
  notes[notes.length - 1] = { ...last, duration: bars * BAR - last.beat }
  return { id: `voice|${id}`, name, beatsPerBar: BAR, bars, notes: [], defaultTempo: tempo, voice: { notes, chord: CHORDS[chord] }, about }
}

/** The ids never change, since scores are filed under them. So do the titles, which saved sessions refer to. */
export const VOICE_EXERCISES: readonly ExerciseGroup[] = [
  {
    title: 'Warm-ups',
    patterns: [
      voicePattern('hold', 'One long note', '1:8', { about: 'Hold one note for two bars. Begin softly, and let the breath flow evenly to the end.', tempo: 70 }),
      voicePattern('five-down', 'Five notes down', '5 4 3 2 1', { about: 'Hum, or sing "ng" as in "sing". Coming down from the top keeps the throat relaxed.' }),
      voicePattern('five-up-down', 'Five notes up and down', '1 2 3 4 5 4 3 2 1', { about: 'The classic warm-up. Use one vowel, such as "ah" or "oo", and join the notes without a new breath.' }),
      voicePattern('triad', 'Up and down the chord', '1 3 5 3 1', { about: 'Try "mee-meh-mah-moh-moo", one syllable for each note.' }),
      voicePattern('five-twice', 'Five notes, twice in one breath', '1 2 3 4 5 4 3 2 1 2 3 4 5 4 3 2 1', { about: 'Save air for the second time.' }),
      voicePattern('staccato', 'Short notes on one pitch', '1:1 1:1 1:1 1:1 1', { about: 'Sing "ha" on every beat, from the belly. Each one should begin right on the pitch.' }),
    ],
  },
  {
    title: 'Scales',
    patterns: [
      voicePattern('major', 'Major scale', '1 2 3 4 5 6 7 8 7 6 5 4 3 2 1', { about: 'Mind the 3rd and the 7th: they are the first to go flat, on the way down above all.' }),
      voicePattern('major-down', 'Major scale, from the top', '8 7 6 5 4 3 2 1', { about: 'Keep the steps small on the way down, so that the last note is not flat.' }),
      voicePattern('minor', 'Natural minor scale', '1 2 b3 4 5 b6 b7 8 b7 b6 5 4 b3 2 1', { about: 'The 3rd, 6th and 7th are a half step lower than in major.', chord: 'minor' }),
      voicePattern('harmonic-minor', 'Harmonic minor scale', '1 2 b3 4 5 b6 7 8 7 b6 5 4 b3 2 1', { about: 'The step between the 6th and 7th is a wide one. Listen for it.', chord: 'minor', tempo: 70 }),
      voicePattern('major-pentatonic', 'Major pentatonic scale', '1 2 3 5 6 8 6 5 3 2 1', { about: 'Five notes for each octave, without half steps. Many melodies are made of it.' }),
      voicePattern('minor-pentatonic', 'Minor pentatonic scale', '1 b3 4 5 b7 8 b7 5 4 b3 1', { about: 'The scale of rock and blues melodies.', chord: 'minor' }),
      voicePattern('blues', 'Blues scale', '1 b3 4 b5 5 b7 8 b7 5 b5 4 b3 1', { about: 'The flat 5th lies between two neighbors. Do not slide through it.', chord: 'minor', tempo: 70 }),
      voicePattern('chromatic', 'Half steps', '1 b2 2 b3 3 4 3 b3 2 b2 1', { about: 'Half steps are easily too large going up and too small coming down.', tempo: 60 }),
    ],
  },
  {
    title: 'Arpeggios',
    patterns: [
      voicePattern('arpeggio-major', 'Major chord, one octave', '1 3 5 8 5 3 1', { about: 'Think of the top note before you begin, and do not push towards it.' }),
      voicePattern('arpeggio-minor', 'Minor chord, one octave', '1 b3 5 8 5 b3 1', { about: 'Only the 3rd differs from major.', chord: 'minor' }),
      voicePattern('arpeggio-broken', 'Major chord, skipping', '1 5 3 8 5 3 1', { about: 'The leaps come in another order. Hear each note before you sing it.', tempo: 70 }),
      voicePattern('arpeggio-maj7', 'Major 7th chord', '1 3 5 7 8 7 5 3 1', { about: 'The 7th wants to go up to the octave. Keep it high.', tempo: 70 }),
      voicePattern('arpeggio-7', '7th chord', '1 3 5 b7 5 3 1', { about: 'The flat 7th gives it the sound of blues.', tempo: 70 }),
      voicePattern('arpeggio-dim', 'Diminished chord', '1 b3 b5 b3 1', { about: 'Two small 3rds on top of each other.', chord: 'dim', tempo: 60 }),
    ],
  },
  {
    title: 'Agility and leaps',
    patterns: [
      voicePattern('thirds', 'Scale in 3rds', '1 3 2 4 3 5 4 2 1', { about: 'Up two steps, back one. Every note gets its own pitch, without sliding.', tempo: 70 }),
      voicePattern('turns', 'Turns', '1:0.25 2:0.25 1:0.25 0:0.25 1:1 3:0.25 4:0.25 3:0.25 2:0.25 3:1 1', { about: 'A quick turn around a note, then rest on it. Start slowly.', tempo: 50 }),
      voicePattern('fifths', 'Leaps of a 5th', '1:1 5:1 1:1 5:1 1', { about: 'Go straight to each note. Do not scoop.', tempo: 70 }),
      voicePattern('octaves', 'Leaps of an octave', '1:1 8:1 1:1 8:1 1', { about: 'Keep the throat relaxed at the top. The voice may change its color.', tempo: 70 }),
      voicePattern('growing', 'Growing leaps', '1 2 1 3 1 4 1 5 1', { about: 'The key note stays home. Come back to exactly the same pitch each time.', tempo: 70 }),
    ],
  },
]

/** How the key changes from round to round */
export type VoiceMoves = 'up' | 'stay'

/** The key note of each round. They go up by half steps through the range and down again, or stay in the middle. */
export function roundKeys(part: VoicePart, [low, high]: VoiceRange, moves: VoiceMoves): number[] {
  const steps = part.notes.map((n) => n.step)
  const [first, last] = [low - Math.min(...steps), high - Math.max(...steps)]
  if (first > last) throw new Error('This pattern is wider than your range. Choose a smaller one.')
  if (moves === 'stay') return [Math.floor((first + last) / 2)]
  const up = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  return [...up, ...up.slice(1, -1).reverse()]
}
/** The first time through is played to the singer; the rounds begin after it. */
export const isDemo = (pass: number) => pass === 1
export const keyOf = (keys: readonly number[], pass: number) => keys[Math.max(0, pass - 2) % keys.length]!

const CHORD_GAIN = 0.4
/** One bar with the chord of the key, which is also the count-in, and then the pattern. With more bars, the chord comes in the last one. */
export function voicePass(pattern: Pattern, tempo: number, key: number, demo: boolean, countInBars = 1): LoopPass {
  const { notes, chord } = pattern.voice!
  const [lead, beats] = [countInBars * BAR, (countInBars + pattern.bars) * BAR]
  const events: SoundEvent[] = [
    ...Array.from({ length: beats }, (_, beat): SoundEvent => ({ beat, click: beat % BAR === 0 ? 'accent' : 'beat', ...(beat < lead && { countIn: true }) })),
    // What is always heard is kept apart from the notes, which can be switched off.
    ...chord.map((step): SoundEvent => ({ beat: lead - BAR, duration: BAR - 1, midi: key + step, gain: CHORD_GAIN, part: 'left' })),
    ...notes.map(({ beat, duration, step }): SoundEvent => ({ beat: lead + beat, duration, midi: key + step, ...(demo && { part: 'left' }) })),
  ]
  return { events, beats, lead, tempo }
}
export const partIn = (part: VoicePart, key: number): PartNote[] => part.notes.map(({ beat, duration, step }) => ({ beat, duration, midi: key + step }))

export function judgeNotes(own: readonly PartNote[], readings: readonly PartReading[], every: number, tolerance: number): NoteResult[] {
  return judgePart({ melody: [], own, chords: [], lead: 0, beatsPerBar: BAR, tolerance, anyOctave: false, guide: false, playChords: false }, readings, every)
}

/** From 1 to 10. A note that is off keeps it below 9, so that the tempo only goes up after rounds without mistakes. */
export function rateRound(results: readonly NoteResult[], tolerance: number): number {
  const right = results.filter((r) => r.right)
  if (right.length < results.length) return Math.min(8, Math.round(1 + 9 * (right.length / results.length) ** 2))
  return right.reduce((sum, r) => sum + Math.abs(r.cents!), 0) / right.length <= tolerance / 2 ? 10 : 9
}

export interface SungNote { midi: number; cents: number | null; right: boolean }
const THIRDS = [{ id: 'low', name: 'Low' }, { id: 'middle', name: 'Middle' }, { id: 'high', name: 'High' }]
const FEW = 5
/** How each part of the range is going, and whether it is flat or sharp again and again */
export function rangeSummary(notes: readonly SungNote[], [low, high]: VoiceRange): string[] {
  const third = (midi: number) => THIRDS[Math.max(0, Math.min(2, Math.floor((3 * (midi - low)) / (high - low + 1))))]!.id
  const own = notes.map((n) => ({ ...n, part: third(n.midi) }))
  return [
    ...THIRDS.flatMap(({ id, name }) => {
      const some = own.filter((n) => n.part === id)
      return some.length < FEW ? [] : [`${name} notes: ${some.filter((n) => n.right).length} of ${some.length} in tune.`]
    }),
    ...voiceHabits(own.flatMap((n) => (n.cents === null ? [] : [{ part: n.part, cents: n.cents }]))),
  ]
}
