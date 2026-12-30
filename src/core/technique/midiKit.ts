import type { DrumKind } from '../events'
import { type DrumKey } from './drumKey'

/** What a signal of an electronic kit stands for. A half-open hi-hat counts as closed or open, whichever is written. */
export type Target = DrumKind | 'half' | 'none'

/**
 * Signals are numbered as in MIDI. These are the numbers in the user guide of the Alesis Nitro Max (v1.1, page 25), which
 * fit other Alesis kits and mostly also General MIDI. The numbers after them are those of other brands.
 */
const NOTES: Record<number, Target> = {
  36: 'kick', 38: 'snare', 40: 'rim', 48: 'tom1', 50: 'tom1', 45: 'tom2', 47: 'tom2', 43: 'tom3', 58: 'tom3', 41: 'tom4', 39: 'tom4',
  51: 'ride', 49: 'crash', 57: 'crash2', 46: 'open', 23: 'half', 42: 'hat', 44: 'pedal', 21: 'pedal',
  35: 'kick', 37: 'rim', 22: 'hat', 26: 'open', 53: 'bell', 59: 'ride', 55: 'splash', 52: 'china',
}

export interface KitSettings {
  /** Whether to listen to a kit */
  on: boolean
  /** Signals that stand for something else than usual */
  notes: Record<string, Target>
  /** Milliseconds between a stroke and the moment it is noticed, as measured */
  delay: number
  /** Whether the app makes the sound. The kit itself has sounds too. */
  sound: boolean
}
export const NEW_KIT: KitSettings = { on: false, notes: {}, delay: 0, sound: false }

export const targetOf = (kit: Pick<KitSettings, 'notes'>, note: number): Target => kit.notes[note] ?? NOTES[note] ?? 'none'
/** The drums that a stroke can be meant for. Many snares also send the signal of the rim when both are hit. */
export function drumsOf(target: Target): readonly DrumKind[] {
  if (target === 'none') return []
  return target === 'half' ? ['hat', 'open'] : target === 'rim' ? ['rim', 'snare'] : [target]
}

export interface Stroke { note: number; velocity: number }
/** Reads a message from a kit. Anything but a stroke gives nothing. */
export function readStroke(data: ArrayLike<number>): Stroke | null {
  const [status = 0, note = 0, velocity = 0] = [data[0], data[1], data[2]]
  // Any channel will do. A stroke without force is how many kits say that a note has ended.
  return (status & 0xf0) === 0x90 && velocity > 0 ? { note, velocity } : null
}

/** The key that is let go, if that is what the message says */
export function readRelease(data: ArrayLike<number>): number | null {
  const [status = 0, note = 0, velocity = 0] = [data[0], data[1], data[2]]
  return (status & 0xf0) === 0x80 || ((status & 0xf0) === 0x90 && velocity === 0) ? note : null
}

/** One stroke can make other pads tremble, so the loudest signal is the one that was meant. */
export const loudest = (strokes: readonly Stroke[]): Stroke | undefined =>
  strokes.reduce<Stroke | undefined>((best, s) => (best && best.velocity >= s.velocity ? best : s), undefined)

/** The foot comes before the hi-hat, so that its signal is known when the pedal is pressed for a closed hi-hat. */
const ORDER: readonly DrumKind[] = [
  'kick', 'snare', 'rim', 'pedal', 'hat', 'open', 'tom1', 'tom2', 'tom3', 'tom4', 'crash', 'crash2', 'ride', 'bell', 'splash', 'china',
]
export const toLearn = (key: DrumKey) => ORDER.filter((d) => !key.missing.includes(d))

/** What was learned so far: signal to drum */
export type Learned = Readonly<Record<string, Target>>

/** Handles a stroke while the app asks for `drum`. Returns what is known now, a drum that already has this signal, or null to ignore it. */
export function learn(learned: Learned, drum: DrumKind, { note }: Stroke): { learned: Learned } | { taken: Target } | null {
  const before = learned[note]
  if (drum !== 'pedal' && (before === 'pedal' || (before === undefined && NOTES[note] === 'pedal'))) return null
  if (before === undefined || before === drum) return { learned: { ...learned, [note]: drum } }
  // Some kits send one signal for the hi-hat, whether it is open or closed.
  if (drum === 'open' && before === 'hat') return { learned: { ...learned, [note]: 'half' } }
  return { taken: before }
}

/** The drums of a Nitro Max as it is sold: one crash, a ride without a bell, and three toms */
export const NITRO_MISSING: readonly DrumKind[] = ['china', 'splash', 'crash2', 'bell', 'tom4']
export const isNitro = (device: string) => /nitro/i.test(device)

export const CALIBRATION = { tempo: 90, beats: 16, needed: 10 }
/** Strokes less even than this say little about the delay */
export const UNEVEN = 35

/** How late strokes on each beat come, in milliseconds. `beats` says when each was noticed. Null if there are too few. */
export function measureDelay(beats: readonly number[], tempo: number): { delay: number; spread: number } | null {
  const byBeat = new Map<number, number>()
  for (const at of beats) {
    const beat = Math.round(at)
    // The first two are for getting into it.
    if (beat < 2) continue
    const late = ((at - beat) * 60_000) / tempo
    const before = byBeat.get(beat)
    if (before === undefined || Math.abs(late) < Math.abs(before)) byBeat.set(beat, late)
  }
  if (byBeat.size < CALIBRATION.needed) return null
  const all = [...byBeat.values()].sort((a, b) => a - b)
  const middle = all[Math.floor(all.length / 2)]!
  // A stroke that went wrong should not count.
  const good = all.filter((ms) => Math.abs(ms - middle) < 80)
  const delay = good.reduce((a, b) => a + b, 0) / good.length
  return { delay: Math.round(delay), spread: Math.round(Math.sqrt(good.reduce((sum, ms) => sum + (ms - delay) ** 2, 0) / good.length)) }
}
