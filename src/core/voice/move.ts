import { INTERVALS } from '../theory/intervals'
import { HoldFinder, intervalHabits, offBy, slideInto, sungInterval, type Held } from './voice'

/** What was sung, in half steps as MIDI numbers with decimals. Times are in milliseconds. */
export interface Moved {
  first: Held
  second: Held
  /** When the first note was left, or the second one begun after a breath, and when the second was reached */
  left: number
  reached: number
  /** How long the whole move took */
  travel: number
  /** Cents missing at first on arrival; negative if the voice went past the note */
  short: number
  line: readonly Reading[]
}
interface Reading { at: number; midi: number | null }

/** Each note has to be held this long. */
const HOLD = 700
/** Further away than this is the other note, not the same one again. */
const OTHER = 0.6
/** Silence after which the first note has to be sung again */
const FORGET = 3000
/** Silence that ends a try, so that the next one can begin */
const BREATH = 220
/** A longer gap is a breath, not a consonant: the second note then starts afresh. */
const GAP = 90
/** This close to a note counts as being there: less between close notes, or most of a slide would be missed. */
const nearFor = (size: number) => Math.max(0.25, Math.min(0.5, 0.2 * size))
/** The beginning of a slide is hard to tell from the note before it. */
const EDGE = 100
/** Vibrato evens out over this long. */
const VIBRATO = 180
const MEMORY = 9000

/** Up to this many milliseconds a move is called clean; what to choose from, and the usual choice */
export const CLEAN_MOVES = [120, 200, 300] as const
export const CLEAN_MOVE = 200
/** Arriving further below than this and then sliding on is a scoop too. In cents */
const SHORT = 30
const PAST = 40
export const isClean = (travel: number, short: number, limit: number) => travel <= limit && short <= SHORT

const mean = (all: readonly number[]) => all.reduce((a, b) => a + b, 0) / all.length

/** Looks at how the voice got from one held note to the other. */
function measure(line: readonly Reading[], first: Held, second: Held): Omit<Moved, 'line'> {
  const up = Math.sign(second.midi - first.midi)
  const size = Math.abs(second.midi - first.midi)
  const near = nearFor(size)
  // Half steps from the first note, towards the second. A single wrong reading counts for nothing.
  const way = line.flatMap((p) => (p.midi === null ? [] : [{ at: p.at, by: (p.midi - first.midi) * up }]))
    .map((p, i, all) => ({ at: p.at, by: i > 0 && i < all.length - 1 ? [all[i - 1]!.by, p.by, all[i + 1]!.by].sort((a, b) => a - b)[1]! : p.by }))
  // With vibrato a voice comes close to the other note now and then, so first find the move roughly.
  const smooth = way.map((p) => mean(way.filter((q) => Math.abs(q.at - p.at) <= VIBRATO / 2).map((q) => q.by)))
  const half = Math.max(0, smooth.findLastIndex((by) => by < size / 2))
  let from = Math.max(0, way.findLastIndex((p, i) => i <= half && p.by <= near))
  const found = way.findIndex((p, i) => i >= half && p.by >= size - near)
  const to = found < 0 ? way.length - 1 : found
  // Smoothing blurs, so the first note may last a little longer than half way.
  for (let i = from + 1; i < to; i++) if (way[i]!.by <= near) from = i
  for (let i = from + 1; i <= to; i++) if (way[i]!.at - way[i - 1]!.at > GAP) from = i
  const [left, reached] = [way[from]!.at, way[to]!.at]
  // The ends of the move are too close to the notes to tell them apart, so they are added in proportion.
  const travel = (reached - left) * (size / (size - 2 * near))
  // Without the ends of the slide, which would make the notes look out of tune
  const only = (held: Held, own: readonly number[]) => (own.length < 5 ? held.midi : first.midi + up * mean(own))
  const before = way.filter((p) => p.at >= left - HOLD - EDGE && p.at <= left - EDGE).map((p) => p.by)
  const after = way.filter((p) => p.at >= reached + VIBRATO).map((p) => p.by)
  const landing = way.filter((p) => p.at >= reached && p.at <= reached + VIBRATO).map((p) => p.by)
  return {
    first: { ...first, midi: only(first, before) }, second: { ...second, midi: only(second, after) },
    left, reached, travel, short: Math.round(100 * (size - mean(landing))),
  }
}

/** Waits for one held note and then another. Times are in milliseconds. */
export class MoveFinder {
  private readonly finder = new HoldFinder(HOLD)
  private line: Reading[] = []
  private heardAt = -Infinity
  /** Whether both notes were sung. The next try begins after a silence. */
  done = false
  /** The first note, once it has been held */
  first: Held | undefined
  /** How much of the time the note has been held, from 0 to 1 */
  progress = 0

  add(at: number, midi: number | null): Moved | null {
    const silence = at - this.heardAt
    if (midi !== null) this.heardAt = at
    if (silence > (this.done ? BREATH : FORGET)) this.clear()
    if (this.done) return null
    this.line = [...this.line.filter((p) => at - p.at < MEMORY), { at, midi }]
    const held = this.finder.add(at, midi)
    const same = (other: number) => this.first !== undefined && Math.abs(other - this.first.midi) < OTHER
    this.progress = midi !== null && same(midi) ? 0 : this.finder.progress
    if (!held) return null
    if (!this.first || same(held.midi)) {
      this.first = { ...held, start: this.first?.start ?? held.start }
      this.progress = 0
      return null
    }
    this.done = true
    return { ...measure(this.line, this.first, held), line: this.line }
  }

  clear(): void {
    this.finder.clear()
    this.line = []
    this.first = undefined
    this.done = false
    this.progress = 0
  }
}

/** The response to a question, in the order in which it is saved */
export const moveResponse = (m: Moved, from: number, target: number, limit: number): string[] =>
  [100 * (m.first.midi - from), 100 * (m.second.midi - target), m.travel, m.short, limit].map((n) => String(Math.round(n)))
const readResponse = (response: readonly string[]) => {
  const [first, second, travel, short, limit] = response.map(Number) as [number, number, number, number, number]
  return { first, second, clean: isClean(travel, short, limit) }
}
export function moveIsRight(response: readonly string[], tolerance: number): boolean {
  const { first, second, clean } = readResponse(response)
  return clean && Math.abs(first) <= tolerance && Math.abs(second) <= tolerance
}

export function describeMove(m: Moved, from: number, target: number, limit: number): string[] {
  const travel = Math.round(m.travel / 10) * 10
  const up = m.second.midi > m.first.midi
  const small = (text: string) => text[0]!.toLowerCase() + text.slice(1)
  const other = sungInterval(m.second.midi, from, target)
  const slide = slideInto(m.first)
  return [
    travel > limit ? `You slid into the second note. The move took ${travel} ms.`
      : m.short > SHORT ? `You landed about ${m.short} cents too ${up ? 'low' : 'high'} and slid the rest of the way.`
        : `A clean move, without sliding. It took ${travel} ms.`,
    ...(m.short < -PAST ? [`At first you went past the second note, by about ${-m.short} cents.`] : []),
    `First note: ${small(offBy(100 * (m.first.midi - from)))}.${slide ? ` ${slide}` : ''}`,
    `Second note: ${small(offBy(100 * (m.second.midi - target)))}.${other ? ` ${other}` : ''}`,
  ]
}

/** Fewer moves than this say nothing about a habit */
const ENOUGH = 8
/** Looks for moves that are slid into again and again, and for intervals that are too small or too large. */
export function moveHabits(moves: readonly { interval: string; up: boolean; response: string }[]): string[] {
  const all = moves.map((m) => ({ ...m, ...readResponse(m.response.split(' ')) }))
  const often = (some: typeof all, what: string) => {
    const slid = some.filter((m) => !m.clean).length
    return some.length >= ENOUGH && slid >= some.length / 2 ? [`${what}: you slid into ${slid} of ${some.length}.`] : []
  }
  const slides = [true, false].flatMap((up) => {
    const own = all.filter((m) => m.up === up)
    const word = up ? 'up' : 'down'
    const each = INTERVALS.flatMap((i) => often(own.filter((m) => m.interval === i.id), `${i.name}s going ${word}`))
    return each.length > 0 ? each : often(own, `Notes going ${word}`)
  })
  return [...slides, ...intervalHabits(all.map((m) => ({ interval: m.interval, up: m.up, cents: m.second - m.first })))]
}
