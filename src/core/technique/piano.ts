import type { NoteEvent } from '../events'
import { parseNote, toMidi, type Note } from '../theory/notes'
import type { Pattern } from './patterns'

export type Hand = 'R' | 'L'
export type Finger = 1 | 2 | 3 | 4 | 5

/** One key of the piano. The note keeps its spelling, so that it can be written on a staff. */
export interface KeyNote {
  beat: number
  duration: number
  note: Note
  hand: Hand
  /** From the thumb (1) to the little finger (5) */
  finger?: Finger
}

export interface PianoPart {
  /** Sharps in the key signature, or flats if negative */
  fifths: number
  notes: readonly KeyNote[]
}

export const isBlack = (n: Note) => [1, 3, 6, 8, 10].includes(((toMidi(n) % 12) + 12) % 12)
export const handsOf = (part: PianoPart): Hand[] => (['R', 'L'] as const).filter((h) => part.notes.some((n) => n.hand === h))

/** Sharps in the key of this note; flats are negative */
export const fifthsOf = (root: Note, minor = false) => [0, 2, 4, -1, 1, 3, 5][root.letter]! + 7 * root.accidental - (minor ? 3 : 0)

/** The sound of a part. The left hand can be heard or muted by itself. */
export const pianoEvents = (part: PianoPart): NoteEvent[] => part.notes.map(({ beat, duration, note, hand }) => ({
  beat, duration, midi: toMidi(note), ...(hand === 'L' ? { part: 'left' as const } : {}),
}))

/** Lengths in beats: 4 is a quarter note, a dot makes it half as long again, and t stands for triplets */
export const LENGTHS: Readonly<Record<string, number>> = {
  '1': 4, '2.': 3, '2': 2, '4.': 1.5, '4': 1, '8.': 0.75, '8': 0.5, '16': 0.25, '8t': 1 / 3, '4t': 2 / 3,
}
/**
 * Reads the notes of one hand. "8:" sets the length of what follows, here eighth notes ("8t:" for triplets), "C4.1" is a key and
 * its finger, "[C4.1 E4.3]" is a chord, and "-" a rest. A "|" must be where a bar ends.
 */
export function parseHand(hand: Hand, text: string, beatsPerBar = 4): { notes: KeyNote[]; beats: number } {
  const notes: KeyNote[] = []
  let [beat, duration, inChord] = [0, 1, false]
  for (const token of text.replace(/([[\]|])/g, ' $1 ').trim().split(/\s+/)) {
    if (token === '|') {
      if (Math.abs(beat / beatsPerBar - Math.round(beat / beatsPerBar)) > 1e-6) throw new Error(`A bar ends after ${beat} beats in "${text}"`)
    } else if (token.endsWith(':')) {
      const length = LENGTHS[token.slice(0, -1)]
      if (length === undefined) throw new Error(`"${token}" is not a length`)
      duration = length
    } else if (token === '[') inChord = true
    else if (token === ']' || token === '-') {
      inChord = false
      beat += duration
    } else {
      const m = /^([A-G][#b]*\d)\.([1-5])$/.exec(token)
      if (!m) throw new Error(`"${token}" is not a key with a finger`)
      notes.push({ beat, duration, note: parseNote(m[1]!), hand, finger: Number(m[2]) as Finger })
      if (!inChord) beat += duration
    }
  }
  return { notes, beats: beat }
}

const FIGURES: readonly { duration: number; value: 1 | 2 | 4 | 8 | 16; dotted?: true; triplet?: true }[] = [
  { duration: 4, value: 1 }, { duration: 3, value: 2, dotted: true }, { duration: 2, value: 2 }, { duration: 1.5, value: 4, dotted: true },
  { duration: 1, value: 4 }, { duration: 0.75, value: 8, dotted: true }, { duration: 0.5, value: 8 }, { duration: 0.25, value: 16 },
  { duration: 2 / 3, value: 4, triplet: true }, { duration: 1 / 3, value: 8, triplet: true },
]
/** A note, chord or rest as it is written. `beat` is counted from the start of the bar. */
export interface Figure {
  beat: number
  duration: number
  value: 1 | 2 | 4 | 8 | 16
  dotted?: true
  triplet?: true
  /** From low to high; empty for a rest. `accidental` is set only where one has to be written. */
  notes: readonly (KeyNote & { accidental?: number })[]
}
const figureFor = (duration: number) => FIGURES.find((f) => Math.abs(f.duration - duration) < 1e-6)

/** Place on the staff, counted in letter names */
export const stepOf = (n: Note) => n.letter + 7 * n.octave
const SHARPS = [3, 0, 4, 1, 5, 2, 6]
/** Letters that the key signature changes, in the order they are written */
export const signature = (fifths: number) => (fifths >= 0 ? SHARPS.slice(0, fifths) : [...SHARPS].reverse().slice(0, -fifths))

/** Whether this many beats end at a third of a beat, and not at a whole one */
const inThirds = (beats: number) => Math.abs(beats - Math.round(beats)) > 1e-6 && Math.abs(beats * 3 - Math.round(beats * 3)) < 1e-6
function restsBetween(from: number, to: number, beatsPerBar: number): Figure[] {
  const rests: Figure[] = []
  for (let at = from; to - at > 1e-6;) {
    const left = to - at
    const inBeat = Math.ceil(at + 1e-6) - at
    const whole = inBeat > 1 - 1e-6
    if (at === 0 && Math.abs(left - beatsPerBar) < 1e-6) return [{ beat: 0, duration: left, value: 1, notes: [] }]
    const longest = whole ? (left >= 2 - 1e-6 && Math.round(at) % 2 === 0 ? 2 : 1) : inBeat
    const fits = FIGURES.filter((f) => !f.dotted && f.duration <= Math.min(longest, left) + 1e-6
      // A beat is written in twos or in threes, but not in both.
      && (!f.triplet || inThirds(left) || inThirds(inBeat)))
      .sort((a, b) => b.duration - a.duration)
    const exact = fits.find((f) => Math.abs(f.duration - Math.min(longest, left)) < 1e-6) ?? fits[0]
    if (!exact) throw new Error(`No rest is ${left} beats long`)
    rests.push({ ...exact, beat: at, notes: [] })
    at += exact.duration
  }
  return rests
}

/** Writes one bar for one hand. */
export function engraveHand(part: PianoPart, hand: Hand, bar: number, beatsPerBar: number): Figure[] {
  const start = bar * beatsPerBar
  const own = part.notes.filter((n) => n.hand === hand && n.beat >= start - 1e-6 && n.beat < start + beatsPerBar - 1e-6)
  const inKey = signature(part.fifths)
  /** What an unmarked note on each place means by now */
  const current = new Map<number, number>()
  const found: Figure[] = []
  let at = 0
  for (const beat of [...new Set(own.map((n) => n.beat))].sort((a, b) => a - b)) {
    const together = own.filter((n) => n.beat === beat).sort((a, b) => toMidi(a.note) - toMidi(b.note))
    const figure = figureFor(together[0]!.duration)
    if (!figure) throw new Error(`No note is ${together[0]!.duration} beats long`)
    found.push(...restsBetween(at, beat - start, beatsPerBar), {
      ...figure, beat: beat - start,
      notes: together.map((n) => {
        const step = stepOf(n.note)
        const before = current.get(step) ?? (inKey.includes(n.note.letter) ? Math.sign(part.fifths) : 0)
        current.set(step, n.note.accidental)
        return before === n.note.accidental ? n : { ...n, accidental: n.note.accidental }
      }),
    })
    at = beat - start + figure.duration
  }
  return [...found, ...restsBetween(at, beatsPerBar, beatsPerBar)]
}

/** Which figures are joined by a beam: those within a beat, or four eighth notes in half a bar */
export function beamGroups(figures: readonly Figure[], beatsPerBar: number): Figure[][] {
  const beats = Array.from({ length: beatsPerBar }, (_, b) => figures.filter((f) => f.beat >= b - 1e-6 && f.beat < b + 1 - 1e-6))
  const plain = (b: number) => beats[b]!.length === 2 && beats[b]!.every((f) => f.value === 8 && !f.triplet && !f.dotted && f.notes.length > 0)
  const groups: Figure[][] = []
  for (let b = 0; b < beatsPerBar; b++) {
    const joined = beatsPerBar % 2 === 0 && b % 2 === 0 && plain(b) && plain(b + 1)
    const all = joined ? [...beats[b]!, ...beats[b + 1]!] : beats[b]!
    if (joined) b++
    let run: Figure[] = []
    for (const f of all) {
      if (f.value >= 8 && f.notes.length > 0) run.push(f)
      else { if (run.length > 1) groups.push(run); run = [] }
    }
    if (run.length > 1) groups.push(run)
  }
  return groups
}

interface Options { fifths?: number; beatsPerBar?: number; tempo?: number; about?: string; chords?: Pattern['chords'] }

export function pianoPattern(id: string, name: string, notes: readonly KeyNote[], { fifths = 0, beatsPerBar = 4, tempo = 60, about, chords }: Options = {}): Pattern {
  const end = Math.max(...notes.map((n) => n.beat + n.duration))
  return {
    id, name, beatsPerBar, bars: Math.ceil(end / beatsPerBar - 1e-6), notes: [], defaultTempo: tempo,
    piano: { fifths, notes: [...notes].sort((a, b) => a.beat - b.beat || toMidi(a.note) - toMidi(b.note)) },
    ...(about && { about }), ...(chords && { chords }),
  }
}
/** The length of the last note of a run: until the end of its beat, or as long as fits in the bar */
export function lastLength(beat: number, beatsPerBar = 4): number {
  const inBeat = Math.ceil(beat - 1e-6) - beat
  if (inBeat > 1e-6) return inBeat
  const left = beatsPerBar - (Math.round(beat) % beatsPerBar)
  return left
}
