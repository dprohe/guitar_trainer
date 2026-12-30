import { BACKING_PROGRESSIONS } from '../backing/backing'
import { chordSymbol } from '../theory/chordShapes'
import { COMMON_ROOTS, parseDegree, parseNote, pitchName, spell, toMidi, transpose, type Note } from '../theory/notes'
import { parseProgression, progressionLabel, type NumeralChord } from '../theory/numerals'
import type { Pattern } from './patterns'
import { fifthsOf, pianoPattern, type Finger, type Hand, type KeyNote } from './piano'
import { rootName, type Hands } from './pianoScales'

export type Voicing = 'near' | 'root'
export const VOICINGS: readonly { id: Voicing; name: string }[] = [
  { id: 'near', name: 'Nearest inversion' }, { id: 'root', name: 'Root position' },
]
export type ChordStyle = 'held' | 'beats' | 'broken'
export const CHORD_STYLES: readonly { id: ChordStyle; name: string }[] = [
  { id: 'held', name: 'Held' }, { id: 'beats', name: 'On every beat' }, { id: 'broken', name: 'Broken, in eighth notes' },
]
export const PROGRESSION_HANDS: readonly { id: Hands; name: string }[] = [
  { id: 'both', name: 'Chords right, bass left' }, { id: 'R', name: 'Chords, right hand' }, { id: 'L', name: 'Chords, left hand' },
]
export const PROGRESSION_BEATS: readonly { id: number; name: string }[] = [{ id: 4, name: '1 bar' }, { id: 2, name: 'Half a bar' }]

export interface PianoProgression {
  /** Roman numerals */
  progression: string
  root: string
  beats: number
  voicing: Voicing
  style: ChordStyle
  hands: Hands
}
export const FIRST_PROGRESSION: PianoProgression = { progression: 'I -> V -> vi -> IV', root: 'C', beats: 4, voicing: 'near', style: 'held', hands: 'both' }

/** Named after a minor key if its home chord is minor */
const inMinor = (chords: readonly NumeralChord[]) => chords.some((c) => c.degree === '1' && c.text.startsWith('i'))
/** Whether the key is minor; false while the text is not finished */
export function isMinorProgression(text: string): boolean {
  try { return inMinor(parseProgression(text)) } catch { return false }
}

/** Throws a readable error if the chords cannot be read. */
export function pianoProgressionId(p: PianoProgression): string {
  const chords = parseProgression(p.progression)
  return `piano|progression|${rootName(p.root, inMinor(chords))}|${chords.map((c) => c.text).join(',')}|${p.beats}|${p.voicing}|${p.style}|${p.hands}`
}
export function parsePianoProgressionId(id: string): (PianoProgression & { minor: boolean }) | undefined {
  const [piano, kind, name, list, beats, voicing, style, hands, ...rest] = id.split('|')
  if (piano !== 'piano' || kind !== 'progression' || !list || rest.length > 0) return undefined
  let chords: NumeralChord[]
  try { chords = parseProgression(list) } catch { return undefined }
  const minor = inMinor(chords)
  const root = COMMON_ROOTS.find((r) => rootName(r, minor) === name)
  if (!root || !PROGRESSION_BEATS.some((b) => String(b.id) === beats) || !VOICINGS.some((v) => v.id === voicing)
    || !CHORD_STYLES.some((s) => s.id === style) || !PROGRESSION_HANDS.some((h) => h.id === hands)) return undefined
  return {
    root, minor, progression: chords.map((c) => c.text).join(' -> '), beats: Number(beats),
    voicing: voicing as Voicing, style: style as ChordStyle, hands: hands as Hands,
  }
}

/** The lowest and highest key for chords in each hand */
const RANGE: Record<Hand, readonly [number, number]> = { R: [55, 79], L: [43, 67] }
const BASS_FROM = 36
const FINGERS: Record<Hand, Record<number, readonly string[]>> = {
  R: { 2: ['15'], 3: ['135', '125', '135'], 4: ['1235'] }, L: { 2: ['51'], 3: ['531', '531', '521'], 4: ['5321'] },
}

/** At most four notes fit in a hand. The root goes first if the other hand has it, or else the fifth, which is missed least. */
function handful(degrees: readonly string[], bass: boolean): string[] {
  const found = degrees.filter((d) => d !== '8')
  for (const drop of bass ? ['1', '5'] : ['5', '1']) if (found.length > 4 && found.includes(drop)) found.splice(found.indexOf(drop), 1)
  return found.slice(0, 4)
}

interface Voiced { notes: Note[]; inversion: number }
/** Every way to play these notes close together in the range of the hand */
function voicings(root: Note, degrees: readonly string[], hand: Hand): Voiced[] {
  const [low, high] = RANGE[hand]
  const notes = spell({ ...root, octave: 0 }, degrees).sort((a, b) => (toMidi(a) % 12 - toMidi(root) % 12 + 12) % 12 - (toMidi(b) % 12 - toMidi(root) % 12 + 12) % 12)
  return notes.flatMap((_, inversion) => {
    const order = [...notes.slice(inversion), ...notes.slice(0, inversion)]
    return [2, 3, 4, 5].flatMap((octave) => {
      const stacked: Note[] = []
      for (const n of order) {
        const next = { ...n, octave }
        while (stacked.length > 0 && toMidi(next) <= toMidi(stacked.at(-1)!)) next.octave++
        stacked.push(next)
      }
      return toMidi(stacked[0]!) >= low && toMidi(stacked.at(-1)!) <= high ? [{ notes: stacked, inversion }] : []
    })
  })
}

const middle = (notes: readonly Note[]) => notes.reduce((sum, n) => sum + toMidi(n), 0) / notes.length
/** How far the fingers move, in half steps: each key to the nearest one of the other chord */
function distance(a: readonly Note[], b: readonly Note[]): number {
  const one = (from: readonly Note[], to: readonly Note[]) => from.reduce((sum, n) => sum + Math.min(...to.map((m) => Math.abs(toMidi(m) - toMidi(n)))), 0)
  return one(a, b) + one(b, a)
}

function voice(chords: readonly { root: Note; degrees: string[] }[], hand: Hand, voicing: Voicing): Voiced[] {
  const center = (RANGE[hand][0] + RANGE[hand][1]) / 2
  const best = (all: readonly Voiced[], cost: (v: Voiced) => number) => all.reduce((a, b) => (cost(b) < cost(a) - 1e-9 ? b : a))
  let before: Voiced | undefined
  return chords.map(({ root, degrees }) => {
    const all = voicings(root, degrees, hand)
    const rooted = all.filter((v) => v.inversion === 0)
    // A little pull to the middle keeps the hand from wandering off.
    const away = (v: Voiced) => Math.abs(middle(v.notes) - center)
    const last = before
    before = !last || voicing === 'root' ? best(rooted.length > 0 ? rooted : all, away) : best(all, (v) => distance(last.notes, v.notes) + away(v) / 10)
    return before
  })
}

const BROKEN: Record<number, readonly number[]> = { 2: [0, 1, 0, 1], 3: [0, 1, 2, 1], 4: [0, 1, 2, 3] }

export const knownProgression = (text: string) => {
  const label = progressionLabel(parseProgression(text))
  return BACKING_PROGRESSIONS.find((p) => progressionLabel(parseProgression(p.text)) === label)?.name
}

export function pianoProgressionPattern(spec: PianoProgression): Pattern {
  const id = pianoProgressionId(spec)
  const chords = parseProgression(spec.progression)
  const minor = inMinor(chords)
  const key = parseNote(rootName(spec.root, minor))
  const bass = spec.hands === 'both'
  const hand: Hand = spec.hands === 'L' ? 'L' : 'R'
  const roots = chords.map((c) => transpose({ ...key, octave: 4 }, parseDegree(c.degree)))
  const voiced = voice(chords.map((c, i) => ({ root: roots[i]!, degrees: handful(c.chord.degrees, bass) })), hand, spec.voicing)
  const notes: KeyNote[] = []
  const names: { beat: number; name: string }[] = []
  let beat = 0
  chords.forEach((chord, i) => {
    // The last chord is held until the end of its bar.
    const beats = i === chords.length - 1 ? 4 - (beat % 4) : spec.beats
    const { notes: played, inversion } = voiced[i]!
    const fingerings = FINGERS[hand][played.length]!
    const fingers = [...fingerings[inversion % fingerings.length]!].map(Number) as Finger[]
    const add = (n: number, at: number, duration: number) => notes.push({ hand, note: played[n]!, finger: fingers[n]!, beat: beat + at, duration })
    if (spec.style === 'broken') for (let e = 0; e < beats * 2; e++) add(BROKEN[played.length]![e % 4]!, e / 2, 0.5)
    else {
      const step = spec.style === 'held' ? beats : 1
      for (let at = 0; at < beats; at += step) played.forEach((_, n) => add(n, at, step))
    }
    if (bass) {
      const low = { ...roots[i]!, octave: 1 }
      while (toMidi(low) < BASS_FROM) low.octave++
      notes.push({ hand: 'L', note: low, beat, duration: beats })
    }
    names.push({ beat, name: chordSymbol(pitchName(roots[i]!), chord.chord.id) })
    beat += beats
  })
  const label = progressionLabel(chords)
  const nameOf = (all: readonly { id: string; name: string }[], choice: string) => all.find((o) => o.id === choice)!.name.toLowerCase()
  return pianoPattern(id, [
    `${knownProgression(spec.progression) ?? label} in ${pitchName(key)}${minor ? ' minor' : ''}`, nameOf(VOICINGS, spec.voicing),
    ...(spec.style === 'held' ? [] : [nameOf(CHORD_STYLES, spec.style)]), ...(spec.beats === 4 ? [] : ['half a bar each']),
    ...(bass ? [] : [spec.hands === 'R' ? 'right hand' : 'left hand']),
  ].join(' · '), notes, { fifths: fifthsOf(key, minor), chords: names, about: label })
}
