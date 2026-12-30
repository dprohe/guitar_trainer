import type { Rng } from '../quiz/types'

/** How a melody to sing at sight moves */
export type SightKind = 'steps' | 'thirds' | 'leaps'
export interface SightNote { beat: number; duration: number; step: number }

/** How often each distance is chosen, in steps of the scale */
const MOVES: Record<SightKind, Record<number, number>> = {
  steps: { 0: 1, 1: 5 },
  thirds: { 0: 1, 1: 5, 2: 4 },
  leaps: { 0: 1, 1: 5, 2: 3, 3: 2, 4: 2, 5: 1, 7: 1 },
}
const PLAIN = [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [2, 2]]
const LIVELY = [[1, 0.5, 0.5, 1, 1], [0.5, 0.5, 1, 1, 1], [1, 1, 0.5, 0.5, 1], [1.5, 0.5, 1, 1], [1, 0.5, 0.5, 2]]
const ENDS = [[2, 2], [1, 1, 2], [4]]
/** Notes of the chord that the key is built on */
const HOME = [1, 3, 5]
const isHome = (step: number) => HOME.includes((((step - 1) % 7) + 7) % 7 + 1)

function weighted<T>(all: readonly (readonly [T, number])[], rng: Rng): T {
  let left = rng() * all.reduce((n, [, w]) => n + w, 0)
  for (const [value, w] of all) if ((left -= w) < 0) return value
  return all.at(-1)![0]
}

/** A melody of some bars that begins on a note of the home chord and ends on the key note, between two steps of the scale */
export function sightMelody(kind: SightKind, bars: number, eighths: boolean, [low, high]: readonly [number, number], rng: Rng): SightNote[] {
  const any = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]!
  const lengths = Array.from({ length: bars }, (_, bar) => (bar === bars - 1 ? any(ENDS) : any(eighths && rng() < 0.6 ? LIVELY : PLAIN))).flat()
  const steps = Array.from({ length: high - low + 1 }, (_, i) => low + i)
  const weight = (from: number, to: number) => {
    const wide = Math.abs(to - from)
    // A wide leap is easier to hear if it lands on the home chord.
    return wide > 2 && !isHome(to) ? 0 : MOVES[kind][wide] ?? 0
  }
  // From the end backwards: the steps that can still get home by then
  const open: Set<number>[] = [new Set([1])]
  for (let i = lengths.length - 2; i >= 0; i--) open.unshift(new Set(steps.filter((s) => [...open[0]!].some((t) => weight(s, t) > 0))))
  let beat = 0
  let now = 0
  return lengths.map((duration, i) => {
    now = i === 0 ? any([...open[0]!].filter(isHome)) : weighted([...open[i]!].map((s) => [s, weight(now, s)] as const).filter(([, w]) => w > 0), rng)
    const note = { beat, duration, step: now }
    beat += duration
    return note
  })
}
