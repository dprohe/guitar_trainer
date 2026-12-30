import type { DrumKind } from '../events'
import type { DrumPart } from './drums'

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
}

interface Pass { times: Map<number, number>; extra: number }

/** Compares what is played with a part that repeats. It does not matter whether strokes come from keys, a screen or a drum kit. */
export class DrumJudge {
  private readonly passes = new Map<number, Pass>()

  constructor(private readonly part: DrumPart, private readonly length: number) {}

  /**
   * `beat` is counted from the first beat of the pattern, and is negative during a count-in. Returns how many milliseconds
   * late the stroke was, 'extra' if nothing was written there, or null during a count-in.
   */
  strike(pass: number, beat: number, drum: DrumKind, tempo: number): number | 'extra' | null {
    const seconds = 60 / tempo
    let best: { pass: number; index: number; late: number } | undefined
    // The first note can be played early, in the pass before, and the last one late, in the pass after.
    for (const other of [pass - 1, pass, pass + 1]) {
      if (other < 1) continue
      this.part.hits.forEach((hit, index) => {
        if (hit.drum !== drum) return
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
      return ms
    }
    if (beat < 0) return null
    const isGrace = this.part.hits.some((h) => h.drum === drum && h.grace && Math.abs(beat - h.beat) * seconds <= WINDOW)
    if (isGrace) return null
    this.at(pass).extra++
    return 'extra'
  }

  score(pass: number): PassScore {
    const { times, extra } = this.passes.get(pass) ?? { times: new Map<number, number>(), extra: 0 }
    const all = [...times.values()]
    const average = all.length > 0 ? all.reduce((a, b) => a + b, 0) / all.length : null
    return {
      hit: all.length, total: this.part.hits.length, extra, average,
      spread: average === null ? null : Math.sqrt(all.reduce((sum, ms) => sum + (ms - average) ** 2, 0) / all.length),
    }
  }

  private at(pass: number): Pass {
    let found = this.passes.get(pass)
    if (!found) this.passes.set(pass, found = { times: new Map(), extra: 0 })
    return found
  }
}
