/**
 * Melodies to sing a harmony to, with their chords. Steps of the scale from 1; 8 is an octave up and 0 is the step below 1. ":2" lasts two beats.
 * Chords are named by the step they are built on, and "57" is a seventh chord on the fifth step. They only use notes of the scale.
 */
export interface MelodyChord { step: number; seventh: boolean; beats: number }
export interface Melody {
  name: string
  notes: readonly { step: number; beats: number }[]
  chords: readonly MelodyChord[]
  beatsPerBar: number
  /** Beats before the first full bar */
  pickup: number
  minor: boolean
}
export type MelodyKind = 'steps' | 'leaps' | 'minor' | 'tunes'

const total = (all: readonly { beats: number }[]) => all.reduce((n, x) => n + x.beats, 0)

export function parseMelody(text: string, chordText: string, { name = '', beatsPerBar = 4, pickup = 0, minor = false } = {}): Melody {
  const notes = text.split(' ').map((word) => {
    const [step, beats = '1'] = word.split(':')
    return { step: Number(step), beats: Number(beats) }
  })
  if (notes.some((n) => !Number.isInteger(n.step) || !(n.beats > 0))) throw new Error(`Cannot read the melody "${text}".`)
  const chords = chordText.split(' ').map((word) => {
    const found = /^([1-7])(7?):(\d+)$/.exec(word)
    if (!found) throw new Error(`Cannot read the chord "${word}".`)
    return { step: Number(found[1]), seventh: found[2] === '7', beats: Number(found[3]) }
  })
  if (total(notes) !== total(chords)) throw new Error(`The chords of "${text}" have another length.`)
  return { name, notes, chords, beatsPerBar, pickup, minor }
}

const each = (texts: readonly (readonly [string, string])[], more = {}) => texts.map(([notes, chords]) => parseMelody(notes, chords, more))
export const MELODIES: Record<MelodyKind, readonly Melody[]> = {
  steps: each([
    ['1 2 3 2 1:4', '1:8'], ['5 4 3 2 1:4', '1:3 5:1 1:4'], ['1 2 3 4 5:4', '1:3 4:1 1:4'],
    ['3 2 1 2 3:4', '1:3 5:1 1:4'], ['3 4 5 4 3:4', '1:8'], ['1 2 3 1 2:2 1:2', '1:4 5:2 1:2'],
  ]),
  leaps: each([
    ['1 3 5 3 1:4', '1:8'], ['5 3 1 3 5:4', '1:8'], ['1 5 4 3 2:2 1:2', '1:2 4:1 1:1 5:2 1:2'],
    ['3 5 6 5 3:4', '1:2 4:1 1:5'], ['1 4 3 2 1:4', '1:1 4:1 1:1 5:1 1:4'], ['5 8 7 6 5:4', '1:2 5:1 4:1 1:4'],
  ]),
  minor: [
    ...each([
      ['1 2 3 2 1:4', '1:8'], ['5 4 3 2 1:4', '1:3 7:1 1:4'], ['1 3 5 4 3:2 1:2', '1:3 4:1 1:4'],
      ['5 6 5 3 1:4', '1:1 4:1 1:6'], ['1 0 1 3 2:2 1:2', '1:1 7:1 1:2 7:2 1:2'],
    ], { minor: true }),
    parseMelody('1 1 5 5 4 3 2 1 0 1 2 3 4 5:3', '1:4 4:1 1:1 5:1 1:1 7:1 1:3 4:1 5:3', { name: 'God Rest Ye Merry, Gentlemen', pickup: 1, minor: true }),
  ],
  tunes: [
    parseMelody('3 3 4 5 5 4 3 2 1 1 2 3 3:1.5 2:0.5 2:2', '1:4 57:4 1:6 5:2', { name: 'Ode to Joy' }),
    parseMelody('1 1 5 5 6 6 5:2 4 4 3 3 2 2 1:2', '1:4 4:2 1:2 4:2 1:2 57:2 1:2', { name: 'Twinkle, Twinkle, Little Star' }),
    parseMelody('1 2 3 1 1 2 3 1 3 4 5:2 3 4 5:2', '1:16', { name: 'Frère Jacques' }),
    parseMelody('1 3 4 5:5 1 3 4 5:4', '1:15', { name: 'When the Saints Go Marching In', pickup: 3 }),
    parseMelody('-2 1:2 3:0.5 1:0.5 3:2 2 1:2 -1 -2:2', '1:7 4:3 1:2', { name: 'Amazing Grace', beatsPerBar: 3, pickup: 1 }),
    parseMelody('5:1.5 6:0.5 5 3:3 5:1.5 6:0.5 5 3:3', '1:12', { name: 'Silent Night', beatsPerBar: 3 }),
    parseMelody('-2 1:1.5 1:0.5 1 3 2:1.5 1:0.5 2 3 1:1.5 1:0.5 3 5 6:3', '1:5 57:4 1:4 4:3', { name: 'Auld Lang Syne', pickup: 1 }),
  ],
}

export const chordSteps = (c: MelodyChord) => [0, 2, 4, ...(c.seventh ? [6] : [])].map((by) => c.step + by)
export const inChord = (step: number, chord: MelodyChord) => chordSteps(chord).some((s) => (s - step) % 7 === 0)
/** The chord under each note, and whether the note stands out enough to have to fit it */
export function underNotes(m: Melody): { chord: MelodyChord; strong: boolean }[] {
  let beat = 0
  return m.notes.map((n) => {
    let end = 0
    const chord = m.chords.find((c) => (end += c.beats) > beat)!
    const strong = n.beats >= 1.5 || (beat - m.pickup) % m.beatsPerBar === 0
    beat += n.beats
    return { chord, strong }
  })
}

/** Where a second voice stays: how many steps from the melody it likes to be, the closest and the furthest it may go, and what a move costs it */
export interface Voicing { likes: number; near: number; far: number; moving: number }

/**
 * A second voice that fits the chords. Like a singer would, it keeps its distance where that gives a note of the chord, and takes
 * the next one where it does not. Only between notes of the chord may it pass through others, together with the melody.
 */
export function harmonize(m: Melody, { likes, near, far, moving }: Voicing): number[] {
  const under = underNotes(m)
  const distances = Array.from({ length: Math.abs(far - near) + 1 }, (_, i) => near + i * Math.sign(far - near))
  let paths: { cost: number; steps: number[] }[] = [{ cost: 0, steps: [] }]
  m.notes.forEach((n, i) => {
    const { chord, strong } = under[i]!
    paths = distances.map((d) => {
      const step = n.step + d
      const clash = inChord(step, chord) ? 0 : strong || inChord(n.step, chord) ? 100 : 0.5
      const from = paths.map((p) => {
        const before = p.steps.at(-1)
        // Moving along with the melody is easy; leaping when it does not is hard.
        const leap = before === undefined ? 0 : Math.max(0, Math.abs(step - before) - Math.abs(n.step - m.notes[i - 1]!.step))
        return { cost: p.cost + 0.4 * leap + (before === undefined ? 0 : moving * Math.abs(step - before)), steps: p.steps }
      }).reduce((a, b) => (b.cost < a.cost ? b : a))
      return { cost: from.cost + clash + Math.abs(d - likes), steps: [...from.steps, step] }
    })
  })
  return paths.reduce((a, b) => (b.cost < a.cost ? b : a)).steps
}

const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] }
/** Half steps above the key note */
export function halfSteps(step: number, minor: boolean): number {
  const scale = minor ? SCALE.minor : SCALE.major
  const from = step - 1
  return scale[((from % 7) + 7) % 7]! + 12 * Math.floor(from / 7)
}
