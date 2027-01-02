import type { DrumEvent, LoopPass, NoteEvent, SoundEvent } from '../events'
import { patternPass, type Pattern } from '../technique/patterns'
import { barsOf, checkStrum, stepBeat, strumNotes, STRUMS_READY, type Strumming } from '../technique/strumming'
import { chordShape, chordSymbol, type ChordShape, type Form } from '../theory/chordShapes'
import { COMMON_ROOTS, parseDegree, parseNote, pitchName, spell, toMidi, transpose } from '../theory/notes'
import { parseProgression, progressionLabel, type NumeralChord } from '../theory/numerals'

export type Bass = 'none' | 'roots' | 'drive' | 'octaves' | 'walking'
export type Drums = 'none' | 'light' | 'rock' | 'funk'

/** A backing track as a recipe; the sound is made while playing. The tempo is that of the media item. */
export interface Backing {
  /** Roman numerals */
  progression: string
  key: string
  /** Bars on each chord */
  bars: number
  strum: Strumming
  bass: Bass
  drums: Drums
}

export const BASSES: readonly { id: Bass; name: string }[] = [
  { id: 'none', name: 'None' }, { id: 'roots', name: 'Root and fifth' }, { id: 'drive', name: 'Steady eighth notes' },
  { id: 'octaves', name: 'Octaves' }, { id: 'walking', name: 'Walking' },
]
export const DRUMS: readonly { id: Drums; name: string }[] = [
  { id: 'none', name: 'None' }, { id: 'light', name: 'Light' }, { id: 'rock', name: 'Rock' }, { id: 'funk', name: 'Funk' },
]
export const CHORD_BARS: readonly { id: number; name: string }[] = [
  { id: 0.5, name: 'Half a bar' }, { id: 1, name: '1 bar' }, { id: 2, name: '2 bars' },
]

const strum = (id: string): Strumming => {
  const { steps, beatsPerBar, perBeat, swing } = STRUMS_READY.find((s) => s.id === id)!
  return { steps, beatsPerBar, perBeat, swing }
}
export const STYLES: readonly { id: string; name: string; bpm: number; strum: Strumming; bass: Bass; drums: Drums }[] = [
  { id: 'folk', name: 'Folk', bpm: 100, strum: strum('folk'), bass: 'roots', drums: 'light' },
  { id: 'pop', name: 'Pop', bpm: 110, strum: strum('build'), bass: 'drive', drums: 'rock' },
  { id: 'rock', name: 'Rock', bpm: 120, strum: strum('backbeat'), bass: 'drive', drums: 'rock' },
  { id: 'blues', name: 'Blues shuffle', bpm: 90, strum: strum('shuffle'), bass: 'walking', drums: 'rock' },
  { id: 'funk', name: 'Funk', bpm: 90, strum: strum('funk'), bass: 'octaves', drums: 'funk' },
  { id: 'reggae', name: 'Offbeat', bpm: 80, strum: strum('offbeat'), bass: 'roots', drums: 'light' },
  { id: 'waltz', name: 'Waltz', bpm: 120, strum: strum('waltz'), bass: 'roots', drums: 'light' },
  { id: 'ballad', name: '6/8 ballad', bpm: 55, strum: strum('six-eight'), bass: 'roots', drums: 'rock' },
]

export const BACKING_PROGRESSIONS: readonly { name: string; text: string }[] = [
  { name: '12-bar blues', text: 'I7 -> I7 -> I7 -> I7 -> IV7 -> IV7 -> I7 -> I7 -> V7 -> IV7 -> I7 -> V7' },
  { name: 'Minor blues', text: 'i7 -> i7 -> i7 -> i7 -> iv7 -> iv7 -> i7 -> i7 -> bVI7 -> V7 -> i7 -> V7' },
  { name: 'Four-chord pop', text: 'I -> V -> vi -> IV' },
  { name: 'Fifties', text: 'I -> vi -> IV -> V' },
  { name: 'Rock in Mixolydian', text: 'I -> bVII -> IV -> I' },
  { name: 'Minor rock', text: 'i -> bVI -> bIII -> bVII' },
  { name: 'Andalusian', text: 'i -> bVII -> bVI -> V7' },
  { name: 'Dorian vamp', text: 'i7 -> IV7' },
  { name: 'Jazz two-five-one', text: 'ii7 -> V7 -> Imaj7 -> Imaj7' },
]

export const firstBacking = (): Backing => {
  const { strum, bass, drums } = STYLES[0]!
  return { progression: BACKING_PROGRESSIONS[2]!.text, key: 'G', bars: 1, strum, bass, drums }
}

/** Throws a readable error if it cannot be played. */
export function checkBacking(b: Backing): void {
  parseProgression(b.progression)
  if (!(COMMON_ROOTS as readonly string[]).includes(b.key)) throw new Error('Choose a key.')
  checkStrum(b.strum)
  if (!CHORD_BARS.some((c) => c.id === b.bars) || !Number.isInteger(b.bars * b.strum.beatsPerBar)) {
    throw new Error('With an odd number of beats, a chord cannot last half a bar.')
  }
}

export function backingTitle({ progression, key }: Backing): string {
  const label = progressionLabel(parseProgression(progression))
  const known = BACKING_PROGRESSIONS.find((p) => progressionLabel(parseProgression(p.text)) === label)
  return `${known?.name ?? label} in ${key}`
}

export interface BackingChord {
  beat: number
  numeral: string
  name: string
  /** Pitches from 0 to 11 with their names; the root comes first */
  tones: { pitch: number; name: string }[]
}

const FORM_ORDER: readonly Form[] = ['open', 'E', 'A', 'D', 'C', 'G']

/** Worth knowing, but hardly anyone's first choice for playing along, even where they are lowest. */
const UNUSUAL: Partial<Record<Form, readonly string[]>> = {
  C: ['dim', 'aug', 'm7'], G: ['min', 'dim', 'aug', '7', 'maj7', 'm7'],
}

/** An open chord if there is one, otherwise the movable shape that is lowest on the neck. */
export function voicing(pitch: number, type: string): ChordShape {
  const root = COMMON_ROOTS[pitch]!
  const shapes = FORM_ORDER.filter((form) => !UNUSUAL[form]?.includes(type)).flatMap((form) => chordShape(root, type, form) ?? [])
  const height = (s: ChordShape) => (s.form === 'open' ? -1 : Math.max(...s.frets.map((f) => f ?? 0)))
  const best = shapes.sort((a, b) => height(a) - height(b))[0]
  if (!best) throw new Error(`There is no shape for ${chordSymbol(root, type)}.`)
  return best
}

export interface Arrangement {
  chords: BackingChord[]
  shapes: ChordShape[]
  pattern: Pattern
  /** Bass and drums */
  band: (NoteEvent | DrumEvent)[]
}

export function arrange(b: Backing): Arrangement {
  checkBacking(b)
  const numerals = parseProgression(b.progression)
  const { beatsPerBar } = b.strum
  const each = b.bars * beatsPerBar
  // Repeated until the chords and the strum both come out even.
  let times = 1
  while (!Number.isInteger((times * numerals.length * b.bars) / barsOf(b.strum))) times++
  const all = Array.from({ length: times }, () => numerals).flat()
  const bars = all.length * b.bars
  const tonic = parseNote(b.key)
  const chords = all.map((c, i): BackingChord => {
    const root = transpose(tonic, parseDegree(c.degree))
    return {
      beat: i * each, numeral: c.text, name: chordSymbol(pitchName(root), c.chord.id),
      tones: spell(root, c.chord.degrees).map((n) => ({ pitch: mod12(toMidi(n)), name: pitchName(n) })),
    }
  })
  const shapes = all.map((c, i) => voicing(chords[i]!.tones[0]!.pitch, c.chord.id))
  const pattern: Pattern = {
    id: '', name: '', beatsPerBar, bars, defaultTempo: 0, notes: strumNotes(b.strum, shapes, each, bars * beatsPerBar),
  }
  return { chords, shapes, pattern, band: [...bassLine(b, all, chords, each), ...drumPart(b, bars)] }
}

const mod12 = (n: number) => ((n % 12) + 12) % 12

/** Everything heard in one time through. The clicks belong to the metronome, apart from the count-in. */
export function backingPass({ pattern, band }: Arrangement, tempo: number, countInBars: number): LoopPass {
  const pass = patternPass(pattern, tempo, countInBars)
  return { ...pass, events: [...pass.events, ...band.map((e): SoundEvent => ({ ...e, beat: e.beat + pass.lead }))] }
}

/** The lowest note of a bass */
const LOW_E = 28
const BASS_GAIN = 0.75
const bassRoot = (pitch: number) => LOW_E + mod12(pitch - LOW_E)

function bassLine(b: Backing, numerals: readonly NumeralChord[], chords: readonly BackingChord[], each: number): NoteEvent[] {
  if (b.bass === 'none') return []
  const { perBeat, swing, beatsPerBar } = b.strum
  // Offbeats follow the feel of the strum.
  const off = stepBeat(1, { ...b.strum, perBeat: 2, swing: swing && perBeat === 2 })
  const found: { beat: number; midi: number }[] = []
  chords.forEach((chord, i) => {
    const root = bassRoot(chord.tones[0]!.pitch)
    const next = bassRoot(chords[(i + 1) % chords.length]!.tones[0]!.pitch)
    const [, third = 7, fifth = 7, top = 12] = numerals[i]!.chord.degrees.map((d) => parseDegree(d).semitones)
    const walk = [0, third, fifth, top < 12 ? top : 12, 12, top < 12 ? top : fifth, fifth, third]
    for (let k = 0; k < each; k++) {
      const beat = chord.beat + k
      const inBar = beat % beatsPerBar
      if (b.bass === 'roots') {
        if (k === 0 || inBar === 0) found.push({ beat, midi: root })
        else if (beatsPerBar % 2 === 0 && inBar === beatsPerBar / 2) found.push({ beat, midi: root + fifth })
      } else if (b.bass === 'walking') {
        // The last beat leads into the next chord by a half step.
        const lead = k === each - 1 && k > 0 && next !== root
        const from = next < root || next === LOW_E ? next + 1 : next - 1
        found.push({ beat, midi: lead ? from : root + walk[k % walk.length]! })
      } else {
        found.push({ beat, midi: root })
        const up = b.bass === 'octaves' ? 12 : 0
        if (perBeat !== 3) found.push({ beat: beat + off, midi: root + up })
        else for (const part of [1 / 3, 2 / 3]) found.push({ beat: beat + part, midi: root + up })
      }
    }
  })
  const end = chords.length * each
  return found.map(({ beat, midi }, i) => (
    { beat, midi, duration: ((found[i + 1]?.beat ?? end) - beat) * 0.95, gain: BASS_GAIN, part: 'bass' }))
}

/** Where the snare falls, counted from 0, by the number of beats in a bar */
const BACKBEATS: Record<number, number[]> = { 2: [1], 3: [2], 4: [1, 3], 5: [1, 3], 6: [3], 7: [2, 5] }
/** Fills need a form long enough to mark the end of. */
const FILL_BARS = 4

function drumPart({ drums, strum }: Backing, bars: number): DrumEvent[] {
  if (drums === 'none') return []
  const { beatsPerBar, perBeat, swing } = strum
  const back = BACKBEATS[beatsPerBar] ?? []
  const half = beatsPerBar === 4 ? 2 : -1
  const straight = perBeat !== 3
  // Sixteenth notes do not fit between swung eighth notes.
  const funk = drums === 'funk' && beatsPerBar === 4 && straight && !(swing && perBeat === 2)
  const grid = straight ? (funk ? 4 : 2) : 3
  const at = (beat: number, part: number) => beat + stepBeat(part, { ...strum, perBeat: grid, swing: swing && perBeat === grid })
  const found: DrumEvent[] = []
  const add = (drum: DrumEvent['drum'], beat: number, gain: number) => found.push({ beat, drum, gain })
  const last = bars * beatsPerBar - 1
  for (let beat = 0; beat <= last; beat++) {
    const inBar = beat % beatsPerBar
    if (beat === last && bars >= FILL_BARS && drums !== 'light') {
      for (let part = 0; part < grid; part++) add('snare', at(beat, part), 0.45 + (0.4 * part) / grid)
      continue
    }
    if (inBar === 0) add('kick', beat, 1)
    if (drums === 'light') {
      if (inBar === half) add('kick', beat, 0.7)
      if (back.includes(inBar)) add('rim', beat, 0.8)
      add('hat', beat, 0.7)
      continue
    }
    if (back.includes(inBar)) add('snare', beat, 1)
    for (let part = 0; part < grid; part++) add('hat', at(beat, part), part === 0 ? 0.9 : part * 2 === grid ? 0.6 : 0.45)
    if (funk) {
      if (inBar === 1) { add('kick', at(beat, 2), 0.9); add('snare', at(beat, 3), 0.25) }
      if (inBar === 2) { add('snare', at(beat, 1), 0.25); add('kick', at(beat, 2), 0.9) }
    } else if (inBar === half) {
      add('kick', beat, 0.9)
      add('kick', at(beat, grid - 1), 0.7)
    }
  }
  return found
}
