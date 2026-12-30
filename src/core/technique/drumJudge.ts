import type { DrumKind } from '../events'
import type { DrumPart, Hit } from './drums'

/** Further off than this, a stroke is not meant for the note. In seconds */
export const WINDOW = 0.12

export interface PassScore {
  hit: number
  total: number
  /** Strokes where nothing is written */
  extra: number
  /** Milliseconds; negative is early. Null if nothing was hit */
  average: number | null
  /** How far the strokes lie from that average, in milliseconds */
  spread: number | null
  /** Average force of the strokes, from 1 to 127, if it is known */
  force: Partial<Record<Hit['touch'], number>>
}

/** A note that was hit, how many milliseconds late, and how hard if that is known */
export interface PlayedNote { hit: Hit; late: number; force?: number }

interface Pass { times: Map<number, number>; force: Map<number, number>; extra: number }

/** Off by this many milliseconds is still as good as it gets. */
const PERFECT = 18

/** From 1 to 10. A missed or extra note keeps it below 9, so that the tempo only goes up after playing without mistakes. */
export function rate({ hit, total, extra, average, spread }: PassScore): number {
  if (hit === 0 || average === null || spread === null) return 1
  const right = Math.max(0, hit - extra / 2) / total
  const off = Math.sqrt(average ** 2 + spread ** 2)
  const timing = Math.min(1, Math.max(0.3, 1 - (off - PERFECT) / 80))
  const score = Math.round(1 + 9 * right ** 2 * timing)
  return hit < total || extra > 0 ? Math.min(8, score) : score
}

const newPass = (): Pass => ({ times: new Map(), force: new Map(), extra: 0 })

/** Compares what is played with a part that repeats. It does not matter whether strokes come from keys, a screen or a drum kit. */
export class DrumJudge {
  private readonly passes = new Map<number, Pass>()

  constructor(private readonly part: DrumPart, private readonly length: number) {}

  /**
   * `beat` is counted from the first beat of the pattern, and is negative during a count-in. Returns how many milliseconds
   * late the stroke was, 'extra' if nothing was written there, or null during a count-in.
   */
  strike(pass: number, beat: number, drums: DrumKind | readonly DrumKind[], tempo: number, force?: number): number | 'extra' | null {
    const seconds = 60 / tempo
    const can = typeof drums === 'string' ? [drums] : drums
    let best: { pass: number; index: number; late: number } | undefined
    // The first note can be played early, in the pass before, and the last one late, in the pass after.
    for (const other of [pass - 1, pass, pass + 1]) {
      if (other < 1) continue
      this.part.hits.forEach((hit, index) => {
        if (!can.includes(hit.drum)) return
        const late = (beat - hit.beat - (other - pass) * this.length) * seconds
        if (Math.abs(late) > WINDOW || (best && Math.abs(best.late) <= Math.abs(late))) return
        const before = this.passes.get(other)?.times.get(index)
        // The soft notes of a flam come first, so there the stroke that is closest counts.
        if (before !== undefined && (!hit.grace || Math.abs(before) <= Math.abs(late * 1000))) return
        best = { pass: other, index, late }
      })
    }
    if (best) {
      const ms = Math.round(best.late * 1000)
      this.at(best.pass).times.set(best.index, ms)
      if (force) this.at(best.pass).force.set(best.index, force)
      return ms
    }
    if (beat < 0) return null
    // Many drummers tap the pedal to keep time, also where it is not written.
    if (can.includes('pedal') && !this.part.hits.some((h) => h.drum === 'pedal')) return null
    const isGrace = this.part.hits.some((h) => can.includes(h.drum) && h.grace && Math.abs(beat - h.beat) * seconds <= WINDOW)
    if (isGrace) return null
    this.at(pass).extra++
    return 'extra'
  }

  score(pass: number): PassScore {
    const { times, force: forces, extra } = this.passes.get(pass) ?? newPass()
    const all = [...times.values()]
    const average = all.length > 0 ? all.reduce((a, b) => a + b, 0) / all.length : null
    const force: PassScore['force'] = {}
    for (const touch of ['accent', 'normal', 'ghost'] as const) {
      const some = [...forces].filter(([index]) => this.part.hits[index]!.touch === touch).map(([, f]) => f)
      if (some.length > 0) force[touch] = Math.round(some.reduce((a, b) => a + b, 0) / some.length)
    }
    return {
      force, hit: all.length, total: this.part.hits.length, extra, average,
      spread: average === null ? null : Math.sqrt(all.reduce((sum, ms) => sum + (ms - average) ** 2, 0) / all.length),
    }
  }

  played(pass: number): PlayedNote[] {
    const { times, force } = this.passes.get(pass) ?? newPass()
    return [...times].map(([index, late]) => ({ hit: this.part.hits[index]!, late, ...(force.has(index) && { force: force.get(index)! }) }))
  }

  private at(pass: number): Pass {
    let found = this.passes.get(pass)
    if (!found) this.passes.set(pass, found = newPass())
    return found
  }
}
