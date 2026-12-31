import type { DrumKind } from '../events'
import { forKit, type DrumKey } from '../technique/drumKey'
import type { Hit } from '../technique/drums'
import type { Hand } from '../technique/piano'

/** A note of a tab file as it is heard. `beat` is in seconds at the original speed. */
export interface SongNote {
  beat: number
  midi: number
  /** Counted from 1 */
  bar: number
  /** Known if a piano part has two staves */
  hand?: Hand
}

/** Notes that begin within this many seconds are a chord, or a grace note with its main note. */
export const TOGETHER = 0.045

/** Drums as numbered in MIDI */
export const MIDI_DRUMS: Partial<Record<number, DrumKind>> = {
  35: 'kick', 36: 'kick', 37: 'rim', 38: 'snare', 40: 'snare', 41: 'tom4', 43: 'tom3', 45: 'tom2', 47: 'tom2', 48: 'tom1', 50: 'tom1',
  42: 'hat', 44: 'pedal', 46: 'open', 49: 'crash', 57: 'crash2', 52: 'china', 55: 'splash', 51: 'ride', 59: 'ride', 53: 'bell',
}

export type SongHit = Hit & { bar: number }

/** What to play on the drums that are in the kit. Anything that is no part of a drum kit, such as a tambourine, is left out. */
export function songHits(notes: readonly SongNote[], key: DrumKey): SongHit[] {
  const hits: SongHit[] = []
  const last = new Map<DrumKind, SongHit>()
  for (const { beat, midi, bar } of notes) {
    const drum = MIDI_DRUMS[midi]
    if (!drum) continue
    const before = last.get(drum)
    if (before && beat - before.beat < TOGETHER) {
      // The soft notes of a flam or drag belong to the one after them.
      if (beat > before.beat) Object.assign(before, { beat, bar, grace: before.grace ? 2 : 1 })
      continue
    }
    const hit: SongHit = { beat, drum, touch: 'normal', bar }
    hits.push(hit)
    last.set(drum, hit)
  }
  // The extra details of a hit are kept.
  return forKit({ perBeat: [], hits }, key).hits as SongHit[]
}

export interface WeakBar { bar: number; missed: number; of: number }

/** How many notes of each bar were missed in these times through, for the bars where it was at least a quarter. The worst come first. */
export function weakBars<Note extends { bar?: number }>(notes: readonly Note[], hitIn: (pass: number) => readonly Note[], passes: readonly number[]): WeakBar[] {
  const bars = new Map<number, { missed: number; of: number }>()
  for (const pass of passes) {
    const hit = new Set(hitIn(pass))
    for (const note of notes) {
      if (note.bar === undefined) continue
      const count = bars.get(note.bar) ?? { missed: 0, of: 0 }
      bars.set(note.bar, { missed: count.missed + (hit.has(note) ? 0 : 1), of: count.of + 1 })
    }
  }
  return [...bars].map(([bar, n]) => ({ bar, ...n })).filter((n) => n.missed / n.of >= 0.25).sort((a, b) => b.missed / b.of - a.missed / a.of || a.bar - b.bar)
}
