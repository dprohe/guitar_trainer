import { detectPitch } from '../tuner/pitch'
import { limitsOf, USUAL_TUNING, type HearingTuning } from './tuning'

/** A single note that was heard. `at` is in seconds since the listening began. */
export interface HeardNote {
  at: number
  /** MIDI number with decimals */
  midi: number
  /** Heard as a new stroke, and not only as a change of pitch. A firm hammer-on can sound like a stroke. */
  picked: boolean
  /** It may only be an echo or a string that is let go, so it should not count as a mistake. */
  unsure?: boolean
}

/** Pitches that an instrument can have, in Hz */
export interface HearingRange {
  low: number
  high: number
  /** Samples in one look at the sound, a power of two. It has to hold about a period of the lowest note. */
  size: number
}
export const GUITAR_HEARING: HearingRange = { low: 75, high: 1400, size: 1024 }
export const BASS_HEARING: HearingRange = { low: 38, high: 500, size: 2048 }

/** Seconds between two looks at the sound */
const HOP = 0.005
/** The sound is compared with how it was this many looks ago. */
const BACK = 3
/** Seconds that strokes are noticed too late on average, found by trying it with sounds whose start is known */
const LATE = 0.008
/** In half steps */
const CHANGE = 0.6
/** The noise of the pick is over after this many seconds. */
const PICK_NOISE = 0.012
const CLEAR = 0.8
/** Right after a stroke a string changes quickly, so two periods can match better than one. That must not make it an octave lower. */
const OCTAVE = 0.85
/** If less than this share of the sound is left without the note before, that note was played again. */
const NEW = 0.1
/** Samples per second that are enough to tell the pitch, which takes far less work */
const PITCH_RATE = 16_000
/** Not even the quietest input is made louder than if its loudest sound were this. */
const QUIET = 0.0006
/** Sounds are looked at as if the loudest recent one were this loud, so that a quiet input works as well as a loud one. */
const USUAL = 0.3
/** The usual strength is known after this many notes. */
const KNOWN = 3
/** An echo repeats a note of the last ECHO seconds. */
const ECHO = 0.9
/** Up to this share of its strength it may be one. */
const MAYBE_ECHO = 0.9
/** A stroke that is not clearly stronger than what rang before may be something else. */
const CLEARLY = 1.3
/** The same string played again gets louder by at least this factor, or starts very suddenly. Otherwise it only wobbled. */
const GROWTH = 1.15
const SUDDEN = 1.5
/** The strength is the loudest piece of this many seconds, within SWELL seconds after the stroke. */
const STRENGTH = 0.01
const SWELL = 0.05
/** The pick touches the string a moment before it plays it. A rise that is this much bigger is the real stroke, however soon it comes. */
const BIGGER = 2
/** A sound that is weaker than what rang before may only be a string that is let go. So this many seconds are waited for a real stroke. */
const DOUBT = 0.115
/** It was not a note if the stroke after it has the same pitch or is stronger by this factor, or if it was out of tune by this many half steps. */
const STRONGER = 1.8
const OUT_OF_TUNE = 0.25
/** The loudest recent sound is forgotten by half in this many seconds. */
const FORGET = 4

/**
 * What was found out about a recording that does not depend on the tuning. With it, listening to the same recording again is quick.
 * It can only be used again once the recording was listened to until the end.
 */
export class HearingMemory {
  readonly looks = new Map<number, { level: number; rise: number }>()
  readonly pitches = new Map<string, number | null>()
}

/**
 * Finds the notes in the sound of a guitar or bass while it comes in, one note at a time. A stroke is a sudden growth of the
 * spectrum. Its pitch is looked up once the noise of the pick is over. In between, a change of pitch is a hammer-on or pull-off.
 */
export class NoteFinder {
  private readonly hop: number
  /** Samples needed to tell the lowest pitch */
  private readonly piece: number
  private readonly keep: number
  /** Only frequencies where the instrument has much to say are looked at for strokes. */
  private readonly bins: number
  private loudest = 0
  private sound = new Float32Array(0)
  /** Position of the first kept sample, and of the next look */
  private from = 0
  private next: number
  private earlier: Float32Array[] = []
  private readonly window: Float32Array
  private rises: number[] = []
  private stroke: { at: number; pitches: number[]; look: number; before: number; rise: number; sudden: boolean } | undefined
  private doubtful: { at: number; midi: number; strength: number } | undefined
  /** The latest notes, with how strong they were */
  private strokes: { at: number; midi: number; strength: number }[] = []
  private lastStroke = -Infinity
  private lastNote = { at: -Infinity, midi: 0, unsure: false }
  private current: number | undefined
  private changed: { at: number; midi: number[] } | undefined

  private limits: ReturnType<typeof limitsOf>

  constructor(private readonly rate: number, private readonly range: HearingRange, tuning: HearingTuning = USUAL_TUNING, private readonly memory?: HearingMemory) {
    this.limits = limitsOf(tuning)
    this.hop = Math.round(HOP * rate)
    this.piece = Math.round(Math.max(0.026, 2.4 / range.low) * rate)
    this.keep = 2 * this.piece + range.size + 8 * this.hop
    this.next = range.size
    this.window = Float32Array.from({ length: range.size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / range.size))
    this.bins = Math.min(range.size / 2, Math.round((4 * range.high * range.size) / rate))
  }

  tune(tuning: HearingTuning): void {
    this.limits = limitsOf(tuning)
  }

  push(samples: Float32Array): HeardNote[] {
    const joined = new Float32Array(this.sound.length + samples.length)
    joined.set(this.sound)
    joined.set(samples, this.sound.length)
    this.sound = joined
    const found: HeardNote[] = []
    while (this.next <= this.from + this.sound.length) {
      found.push(...this.look(this.next))
      this.next += this.hop
    }
    const drop = Math.max(0, this.sound.length - this.keep)
    this.sound = this.sound.slice(drop)
    this.from += drop
    return found
  }

  private cut(end: number, size: number): Float32Array {
    return this.sound.subarray(Math.max(0, end - this.from - size), end - this.from)
  }

  /** The pitch of a new stroke, also while the note before it still rings: taking away the sound one of its periods ago cancels it. */
  private newPitch(end: number): number | null {
    return this.remembered(`${end} ${this.current}`, () => this.findNewPitch(end))
  }

  private remembered(key: string, find: () => number | null): number | null {
    const known = this.memory?.pitches.get(key)
    if (known !== undefined) return known
    const found = find()
    this.memory?.pitches.set(key, found)
    return found
  }

  private findNewPitch(end: number): number | null {
    const heard = this.pitch(end)
    if (this.current === undefined) return heard
    const period = this.rate / (440 * 2 ** ((this.current - 69) / 12))
    const [whole, part] = [Math.floor(period), period % 1]
    const now = this.cut(end, this.piece)
    const [then, earlier] = [this.cut(end - whole, this.piece), this.cut(end - whole - 1, this.piece)]
    if (earlier.length < now.length) return heard
    const rest = now.map((v, i) => v - (1 - part) * then[i]! - part * earlier[i]!)
    if (energy(rest) < NEW * energy(now)) return heard
    return this.pitchOf(rest) ?? heard
  }

  private pitch(end: number): number | null {
    return this.remembered(`${end}`, () => this.pitchOf(this.cut(end, this.piece)))
  }

  private pitchOf(sound: Float32Array): number | null {
    const thin = Math.max(1, Math.floor(this.rate / PITCH_RATE))
    const gain = USUAL / Math.max(this.loudest, QUIET)
    const hz = detectPitch(thinned(sound, thin).map((v) => v * gain), this.rate / thin, this.range.low, this.range.high, CLEAR, OCTAVE)
    return hz === null ? null : 69 + 12 * Math.log2(hz / 440)
  }

  /** How loud it is, and how much the spectrum has grown */
  private measure(end: number): { level: number; rise: number } {
    const known = this.memory?.looks.get(end)
    if (known) {
      this.loudest = Math.max(known.level, this.loudest * 0.5 ** (HOP / FORGET))
      return known
    }
    const frame = this.cut(end, this.range.size)
    const level = frame.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
    this.loudest = Math.max(level, this.loudest * 0.5 ** (HOP / FORGET))
    const gain = 20 * USUAL / Math.max(this.loudest, QUIET)
    const spectrum = magnitudes(frame, this.window)
    const before = this.earlier[0] ?? spectrum
    this.earlier = [...this.earlier.slice(1 - BACK), spectrum]
    let rise = 0
    // Compressed as in hearing
    for (let i = 1; i < this.bins; i++) {
      const most = Math.max(before[i - 1]!, before[i]!, before[i + 1]!)
      if (spectrum[i]! > most) rise += Math.log((1 + gain * spectrum[i]!) / (1 + gain * most))
    }
    rise /= this.bins
    this.memory?.looks.set(end, { level, rise })
    return { level, rise }
  }

  private look(end: number): HeardNote[] {
    const found: HeardNote[] = []
    const now = end / this.rate
    const { level, rise } = this.measure(end)
    const { floor, quiet, least, growth, apart, settle, change } = this.limits
    this.rises = [...this.rises.slice(-30), rise]
    // Neighbors are looked at too, since the sound of a string wobbles a little.
    // The one before the last is a peak if both neighbors are lower.
    const n = this.rises.length
    const [a, b, c] = [this.rises[n - 3] ?? 0, this.rises[n - 2] ?? 0, rise]
    const usual = [...this.rises].sort((x, y) => x - y)[Math.floor(n / 2)]!
    const loud = level > Math.max(quiet, floor * this.loudest)
    // The stroke came near the end of the window that first grew.
    const at = now - HOP - 0.35 * this.range.size / this.rate - LATE
    const needed = least + growth * usual
    const real = this.stroke !== undefined && b > BIGGER * this.stroke.rise
    if (loud && b >= a && b > c && b > needed && (real || at - this.lastStroke > apart)) {
      if (this.stroke && at - this.lastStroke > apart) found.push(...this.settle())
      this.lastStroke = at
      this.changed = undefined
      this.stroke = { at, pitches: [], look: at + PICK_NOISE + this.piece / this.rate, before: this.strength(at - 0.025, 0.02), rise: b, sudden: b > SUDDEN * needed }
    }
    if (this.stroke) {
      if (now >= this.stroke.look) {
        const midi = this.newPitch(end)
        if (midi !== null) this.stroke.pitches.push(midi)
        if (this.stroke.pitches.length >= 3 || now > this.stroke.look + 0.06) found.push(...this.settle())
      }
      return found
    }
    if (this.doubtful && now - this.doubtful.at > DOUBT + SWELL) found.push(...this.decide())
    if (!loud) this.current = undefined
    const midi = loud ? this.pitch(end) : null
    if (midi === null || (this.current !== undefined && Math.abs(midi - this.current) < change)) {
      this.changed = undefined
      return found
    }
    if (!this.changed || Math.abs(midi - middle(this.changed.midi)) > CHANGE) this.changed = { at: now, midi: [midi] }
    else this.changed.midi.push(midi)
    if (now - this.changed.at >= settle) {
      const picked = this.current === undefined
      this.current = middle(this.changed.midi)
      if (this.isTouch(this.changed.at, this.current, this.strength(now - 0.02, 0.02))) {
        this.changed = undefined
        return found
      }
      // It was heard as soon as it filled about half of the piece.
      found.push({ at: this.changed.at - this.piece / this.rate / 2 - LATE, midi: this.current, picked })
      this.changed = undefined
    }
    return found
  }

  /** The strength of the loudest short piece of the sound during some seconds */
  private strength(start: number, seconds: number): number {
    const size = Math.round(STRENGTH * this.rate)
    const from = Math.max(0, Math.round(start * this.rate) - this.from)
    let most = 0
    for (let i = from; i < from + seconds * this.rate - size / 2; i += size) {
      const piece = this.sound.subarray(i, i + size)
      if (piece.length > 0) most = Math.max(most, Math.sqrt(energy(piece) / piece.length))
    }
    return most
  }

  /** Whether the doubtful sound was a note, now that it is known what came after it */
  private decide(next?: { at: number; midi: number; strength: number }): HeardNote[] {
    const note = this.doubtful
    this.doubtful = undefined
    if (!note) return []
    if (next && next.at - note.at < DOUBT && (Math.abs(next.midi - note.midi) < CHANGE || next.strength > STRONGER * note.strength)) return []
    // Compared with how the guitar is tuned
    const off = (midi: number) => midi - Math.round(midi)
    const usual = this.strokes.length >= KNOWN ? middle(this.strokes.map((s) => off(s.midi))) : 0
    if (Math.abs(off(note.midi - usual)) > OUT_OF_TUNE) return []
    return this.accept(note, true)
  }

  private accept(note: { at: number; midi: number; strength: number }, unsure: boolean): HeardNote[] {
    const { at, midi } = note
    const maybe = unsure || this.isSoft(note.strength, this.limits.soft) || this.isEcho(at, midi, note.strength, MAYBE_ECHO)
    this.strokes = [...this.strokes.slice(-7), note]
    // After an unsure one, this can be the real stroke.
    if (!this.lastNote.unsure && at - this.lastNote.at < this.limits.again && Math.abs(midi - this.lastNote.midi) < CHANGE) return []
    this.lastNote = { at, midi, unsure: maybe }
    return [{ at, midi, picked: true, ...(maybe && { unsure: true }) }]
  }

  /** Whether this was too quiet for a stroke, or an echo */
  private isTouch(at: number, midi: number, strength: number): boolean {
    if (this.isSoft(strength, this.limits.touch)) return true
    return this.isEcho(at, midi, strength, this.limits.echo)
  }

  private isSoft(strength: number, share: number): boolean {
    return this.strokes.length >= KNOWN && strength < share * middle(this.strokes.map((s) => s.strength))
  }

  private isEcho(at: number, midi: number, strength: number, share: number): boolean {
    return this.strokes.some((s) => at - s.at < ECHO && Math.abs(s.midi - midi) < CHANGE && strength < share * s.strength)
  }

  private settle(): HeardNote[] {
    const { at, pitches, before, sudden } = this.stroke!
    const strength = this.strength(at, SWELL)
    this.stroke = undefined
    if (pitches.length === 0) return []
    const midi = middle(pitches)
    // After a doubtful sound, this can be the real stroke, however alike they are.
    const same = !this.doubtful && this.current !== undefined && Math.abs(midi - this.current) < CHANGE
    if (this.isTouch(at, midi, strength) || (same && !sudden && strength < GROWTH * before)) {
      this.current ??= midi
      return []
    }
    this.current = midi
    const note = { at, midi, strength }
    const found = this.decide(note)
    if (strength < before && !same) {
      this.doubtful = note
      return found
    }
    return [...found, ...this.accept(note, strength < CLEARLY * before)]
  }
}

/** Keeps one of every few samples, each the average of those around it, so that high overtones do not turn into false pitches */
function thinned(samples: Float32Array, every: number): Float32Array {
  if (every === 1) return samples
  const out = new Float32Array(Math.floor(samples.length / every) - 1)
  for (let i = 0; i < out.length; i++) {
    let sum = 0
    for (let k = -every + 1; k < every; k++) sum += (every - Math.abs(k)) * samples[(i + 1) * every + k]!
    out[i] = sum / every ** 2
  }
  return out
}

const energy = (samples: Float32Array) => samples.reduce((sum, v) => sum + v * v, 0)

const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!

/** How strong each frequency is */
function magnitudes(frame: Float32Array, window: Float32Array): Float32Array<ArrayBuffer> {
  const SIZE = window.length
  const re = new Float32Array(SIZE)
  const im = new Float32Array(SIZE)
  for (let i = 0, j = 0; i < SIZE; i++) {
    re[j] = (frame[i] ?? 0) * window[i]!
    let bit = SIZE >> 1
    while (j & bit) { j ^= bit; bit >>= 1 }
    j |= bit
  }
  for (let size = 2; size <= SIZE; size *= 2) {
    const half = size / 2
    for (let k = 0; k < half; k++) {
      const [cos, sin] = [Math.cos((-2 * Math.PI * k) / size), Math.sin((-2 * Math.PI * k) / size)]
      for (let i = k; i < SIZE; i += size) {
        const [x, y] = [re[i + half]! * cos - im[i + half]! * sin, re[i + half]! * sin + im[i + half]! * cos]
        re[i + half] = re[i]! - x; im[i + half] = im[i]! - y
        re[i]! += x; im[i]! += y
      }
    }
  }
  return Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.hypot(re[i]!, im[i]!))
}
