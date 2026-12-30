import { INTERVALS } from '../theory/intervals'
import { detectPitch } from '../tuner/pitch'

/** Lowest and highest pitch that is looked for, in Hz */
const VOICE_HZ = [60, 1600] as const
/** A voice changes all the time, so only a short piece of it has one pitch. In seconds */
const PIECE = 0.043
/** Breath makes the periods of a voice less alike than those of a string. */
const CLEAR = 0.75

/** The pitch of a voice as a MIDI number with decimals, or null if nobody sings */
export function voicePitch(samples: Float32Array, rate: number): number | null {
  const hz = detectPitch(samples.slice(-Math.round(PIECE * rate)), rate, VOICE_HZ[0], VOICE_HZ[1], CLEAR)
  return hz === null ? null : 69 + 12 * Math.log2(hz / 440)
}

/** The pitch at a moment of a recording, in seconds */
export function pitchAt(samples: Float32Array, rate: number, at: number): number | null {
  const end = Math.round((at + PIECE / 2) * rate)
  const from = end - Math.round(PIECE * rate)
  return from < 0 || end > samples.length ? null : voicePitch(samples.subarray(from, end), rate)
}

/** What was sung, in half steps as MIDI numbers with decimals */
export interface Held {
  midi: number
  /** Where the voice began, before it settled */
  start: number
  /** How far it moved while it was held; negative if it sank */
  drift: number
}

/** Milliseconds without a voice after which the next sound is a new try */
const BREATH = 220
/** Vibrato goes up and down about six times a second, so over this many milliseconds it evens out. */
const VIBRATO = 180
/** A held note stays within this many half steps, vibrato aside. */
const STEADY = 0.7
/** Nobody needs longer to find a note; older readings only cost time. */
const MEMORY = 6000

const mean = (all: readonly number[]) => all.reduce((a, b) => a + b, 0) / all.length
const middle = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c))

/** Waits until a voice stays on one note. Times are in milliseconds. */
export class HoldFinder {
  private line: { at: number; midi: number }[] = []
  private start: number | undefined
  private heardAt = -Infinity

  constructor(private readonly hold = 1000) {}

  /** How much of the time it has been held, from 0 to 1 */
  progress = 0

  add(at: number, midi: number | null): Held | null {
    if (at - this.heardAt > BREATH) this.clear()
    if (midi === null) return null
    this.heardAt = at
    this.line = [...this.line.filter((p) => at - p.at < MEMORY), { at, midi }]
    // A single wrong reading, often an octave off, counts for nothing.
    const line = this.line.map((p, i, all) => ({ at: p.at, midi: i > 0 && i < all.length - 1 ? middle(all[i - 1]!.midi, p.midi, all[i + 1]!.midi) : p.midi }))
    if (line.length < 4) return null
    this.start ??= mean(line.slice(1, 3).map((p) => p.midi))
    const smooth = line.map((p) => mean(line.filter((q) => Math.abs(q.at - p.at) <= VIBRATO / 2).map((q) => q.midi)))
    let from = line.length - 2
    let [low, high] = [smooth[from]!, smooth[from]!]
    while (from > 0) {
      const next = smooth[from - 1]!
      if (Math.max(high, next) - Math.min(low, next) > STEADY) break
      ;[low, high] = [Math.min(low, next), Math.max(high, next)]
      from--
    }
    const held = line.slice(from)
    this.progress = Math.min(1, (at - held[0]!.at) / this.hold)
    if (this.progress < 1) return null
    const own = held.filter((p) => at - p.at <= this.hold)
    const third = Math.floor(own.length / 3)
    const all = own.map((p) => p.midi)
    return { midi: mean(all), start: this.start, drift: mean(all.slice(-third)) - mean(all.slice(0, third)) }
  }

  clear(): void {
    this.line = []
    this.start = undefined
    this.progress = 0
  }
}

export type VoiceRange = readonly [number, number]
/** Notes that most voices reach in one octave or another */
export const USUAL_RANGE: VoiceRange = [55, 72]
export const RANGE_LIMITS: VoiceRange = [36, 88]
/** A fifth, so that there is something to choose from */
const NARROWEST = 7
/** Throws a readable error if there is too little to sing. */
export function checkRange([low, high]: VoiceRange): void {
  if (high - low < NARROWEST) throw new Error('Your highest note has to be at least a fifth above your lowest.')
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
export const sungName = (midi: number) => `${NAMES[Math.round(midi) % 12]}${Math.floor(Math.round(midi) / 12) - 1}`

/** Hundredths of a half step from the target; negative is flat. In any octave, the nearest one counts. */
export function centsOff(midi: number, target: number, anyOctave: boolean): number {
  const cents = 100 * (midi - target)
  return anyOctave ? cents - 1200 * Math.round(cents / 1200) : cents
}

export const TOLERANCES = [10, 15, 25, 40, 50] as const
/** Differences that are too small to mention, in cents */
const SLIDE = 80
const DRIFT = 20

const steps = (cents: number) => {
  const n = Math.round(Math.abs(cents) / 100)
  return n <= 1 ? 'a half step' : `${n} half steps`
}
export function offBy(cents: number): string {
  const n = Math.round(cents)
  const octaves = Math.round(n / 1200)
  if (octaves !== 0 && Math.abs(n - 1200 * octaves) <= 50) return `${Math.abs(octaves) === 1 ? 'An octave' : `${Math.abs(octaves)} octaves`} too ${n < 0 ? 'low' : 'high'}`
  if (Math.abs(n) > 90) return `About ${steps(n)} too ${n < 0 ? 'low' : 'high'}`
  return n === 0 ? 'Exactly on the note' : `${Math.abs(n)} cents ${n < 0 ? 'flat' : 'sharp'}`
}
export function slideInto(held: Held): string | undefined {
  const slide = 100 * (held.start - held.midi)
  return Math.abs(slide) > SLIDE ? `You slid ${slide < 0 ? 'up' : 'down'} to it from ${steps(slide)} ${slide < 0 ? 'below' : 'above'}.` : undefined
}
/** What to say about a note, the most important first */
export function describeHeld(held: Held, target: number, anyOctave: boolean): string[] {
  const octaves = anyOctave ? Math.round((held.midi - target) / 12) : 0
  const slide = slideInto(held)
  return [
    `${offBy(centsOff(held.midi, target, anyOctave))}${octaves === 0 ? '' : `, ${Math.abs(octaves) === 1 ? 'an octave' : `${Math.abs(octaves)} octaves`} ${octaves < 0 ? 'lower' : 'higher'}`}.`,
    ...(slide ? [slide] : []),
    ...(Math.abs(100 * held.drift) > DRIFT ? [`It ${held.drift < 0 ? 'sank' : 'rose'} by ${Math.round(Math.abs(100 * held.drift))} cents while you held it.`] : []),
  ]
}

/** Which interval was sung from a note, if it was another one than asked for */
export function sungInterval(midi: number, from: number, target: number): string | undefined {
  const [sung, asked] = [Math.round(midi - from), target - from]
  if (Math.abs(100 * (midi - target)) <= 50) return undefined
  if (sung === 0) return 'You sang the note that was played.'
  const found = INTERVALS.find((i) => i.semitones === Math.abs(sung))
  if (!found || sung === asked) return undefined
  return `That was a ${found.name.toLowerCase()} ${sung > 0 ? 'up' : 'down'}.`.replace('a octave', 'an octave')
}

/** Fewer notes than this say nothing about a habit */
const ENOUGH = 8
const SMALL = 6
/** Further off is another note, not one that is out of tune. */
const OTHER_NOTE = 100
const inTuneEnough = <T extends { cents: number }>(notes: readonly T[]) => notes.filter((n) => Math.abs(n.cents) <= OTHER_NOTE)
/** How flat or sharp these are on average, or null if that is little, or may be chance */
function lean(some: readonly { cents: number }[]): number | null {
  if (some.length < ENOUGH) return null
  const average = mean(some.map((n) => n.cents))
  const chance = Math.sqrt(mean(some.map((n) => (n.cents - average) ** 2)) / some.length)
  return Math.abs(average) > Math.max(SMALL, 2.5 * chance) ? Math.round(average) : null
}
/** Looks for intervals that come out too small or too large again and again. `cents` is negative if the note was flat. */
export function intervalHabits(notes: readonly { interval: string; up: boolean; cents: number }[]): string[] {
  const own = inTuneEnough(notes)
  return [true, false].flatMap((up) => INTERVALS.flatMap(({ id, name }) => {
    const cents = lean(own.filter((n) => n.interval === id && n.up === up))
    if (cents === null) return []
    return [`Going ${up ? 'up' : 'down'}, your ${name.toLowerCase()}s are about ${Math.abs(cents)} cents too ${cents > 0 === up ? 'large' : 'small'} on average.`]
  }))
}

/** Looks for notes that are flat or sharp again and again. `part` is a part of the range, such as "low". */
export function voiceHabits(notes: readonly { part: string; cents: number }[]): string[] {
  const own = inTuneEnough(notes)
  const words = (cents: number) => `about ${Math.abs(cents)} cents ${cents < 0 ? 'flat' : 'sharp'} on average`
  const parts = ['low', 'middle', 'high'].map((part) => ({ part, cents: lean(own.filter((n) => n.part === part)) }))
  const all = lean(own)
  if (all !== null && parts.every((p) => p.cents === null || Math.abs(p.cents - all) < SMALL)) return [`You sing ${words(all)}.`]
  return parts.flatMap((p) => (p.cents === null ? [] : [`Your ${p.part} notes are ${words(p.cents)}.`]))
}
