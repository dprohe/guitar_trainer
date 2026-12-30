import { GUITAR, pitchAt, type Neck } from '../theory/fretboard'
import type { LoopPass, SoundEvent } from '../events'
import { drumEvents, type DrumPart } from './drums'
import { pianoEvents, type PianoPart } from './piano'
import type { VoicePart } from '../voice/patterns'

export interface TabNote {
  beat: number
  duration: number
  string: number
  fret: number
  /** Set when the note is hammered on or pulled off instead of picked */
  slur?: 'h' | 'p'
  stroke?: 'down' | 'up'
  /** Of the picking hand: thumb, index, middle or ring finger. On bass, T is a slap with the thumb and P a pop. */
  finger?: 'p' | 'i' | 'm' | 'a' | 'T' | 'P'
  /** The string is hit but does not ring */
  muted?: boolean
  /** Seconds after the beat, for a pick that crosses the strings */
  after?: number
  /** Loudness relative to a normal note */
  gain?: number
}

export interface Pattern {
  /** Identifies the pattern in saved tempos and ratings; must never change meaning */
  id: string
  name: string
  beatsPerBar: number
  bars: number
  notes: readonly TabNote[]
  defaultTempo: number
  /** What it is played on; missing for a guitar */
  neck?: Neck
  /** For drums, in place of the notes */
  drums?: DrumPart
  /** For piano, in place of the notes */
  piano?: PianoPart
  /** For a voice, in place of the notes */
  voice?: VoicePart
  /** A tip for playing it */
  about?: string
  /** Names to show above the tab */
  chords?: readonly { beat: number; name: string }[]
}

export const neckOf = (pattern: Pattern) => pattern.neck ?? GUITAR

export type Fingering = { string: number; fret: number; slur?: 'h' | 'p' }

/** Spaces notes evenly, adds alternate picking and pads the result to whole bars. */
export function buildPattern(
  id: string, name: string, steps: readonly Fingering[], perBeat: number, defaultTempo = 60, beatsPerBar = 4,
): Pattern {
  const bars = Math.ceil(steps.length / perBeat / beatsPerBar)
  let picks = 0
  const notes = steps.map((s, i): TabNote => ({
    ...s, beat: i / perBeat, duration: 1 / perBeat,
    ...(s.slur ? {} : { stroke: picks++ % 2 === 0 ? 'down' as const : 'up' as const }),
  }))
  const last = notes.at(-1)
  if (last) last.duration = Math.min(2, bars * beatsPerBar - last.beat)
  return { id, name, beatsPerBar, bars, notes, defaultTempo }
}

/** Picks only the first note on each string; the rest are hammered or pulled. */
export function legato(steps: readonly Fingering[]): Fingering[] {
  return steps.map((s, i) => {
    const before = steps[i - 1]
    if (!before || before.string !== s.string || before.fret === s.fret) return { ...s }
    return { ...s, slur: s.fret > before.fret ? 'h' : 'p' }
  })
}

const SLUR_GAIN = 0.7

/** Everything heard in one pass: an optional bar of count-in, the notes and the clicks. */
export function patternPass(pattern: Pattern, tempo: number, countIn: boolean): LoopPass {
  const lead = countIn ? pattern.beatsPerBar : 0
  const beats = lead + pattern.bars * pattern.beatsPerBar
  const clicks = Array.from({ length: beats }, (_, beat): SoundEvent => ({
    beat, click: beat % pattern.beatsPerBar === 0 ? 'accent' : 'beat', ...(beat < lead ? { countIn: true } : {}),
  }))
  const notes = pattern.notes.map((n): SoundEvent => ({
    beat: lead + n.beat + ((n.after ?? 0) * tempo) / 60, ...(n.muted ? { muted: true } : {}), duration: n.duration, midi: pitchAt(n, neckOf(pattern)), ...(n.slur ? { gain: SLUR_GAIN } : n.gain ? { gain: n.gain } : {}),
  }))
  const drums = pattern.drums ? drumEvents(pattern.drums, tempo, beats - lead).map((e) => ({ ...e, beat: lead + e.beat })) : []
  const keys = pattern.piano ? pianoEvents(pattern.piano).map((e) => ({ ...e, beat: lead + e.beat })) : []
  return { events: [...clicks, ...notes, ...drums, ...keys], beats, lead, tempo }
}
