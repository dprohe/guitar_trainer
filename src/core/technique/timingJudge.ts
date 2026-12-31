/** Further off than this, a stroke is not meant for the note. In seconds */
export const WINDOW = 0.12

export interface Timing {
  hit: number
  total: number
  /** Strokes where nothing is written */
  extra: number
  /** Milliseconds; negative is early. Null if nothing was hit */
  average: number | null
  /** How far the strokes lie from that average, in milliseconds */
  spread: number | null
}

/** The notes of one bar, and how many milliseconds late those that were hit came */
export interface BarTiming { total: number; late: number[] }

/** Off by this many milliseconds is still as good as it gets. */
const PERFECT = 18

/** From 1 to 10. A missed or extra note keeps it below 9, so that the tempo only goes up after playing without mistakes. */
export function rate({ hit, total, extra, average, spread }: Timing): number {
  if (hit === 0 || average === null || spread === null) return 1
  const right = Math.max(0, hit - extra / 2) / total
  const off = Math.sqrt(average ** 2 + spread ** 2)
  const timing = Math.min(1, Math.max(0.3, 1 - (off - PERFECT) / 80))
  const score = Math.round(1 + 9 * right ** 2 * timing)
  return hit < total || extra > 0 ? Math.min(8, score) : score
}

interface Written { beat: number; grace?: unknown }
interface Pass { times: Map<number, number>; force: Map<number, number>; extra: number }
const newPass = (): Pass => ({ times: new Map(), force: new Map(), extra: 0 })

/** Matches what is played with the written notes of a part that repeats, for any instrument */
export class TimingJudge<Note extends Written> {
  private readonly passes = new Map<number, Pass>()

  /** With `closest`, a second stroke on the same note takes the place of the first if it is closer to the beat. `window` is in seconds. */
  constructor(readonly notes: readonly Note[], private readonly length: number, private readonly closest = false, private readonly window = WINDOW) {}

  /**
   * `beat` is counted from the first beat of the pattern, and is negative during a count-in. `fits` says which notes the stroke
   * can be meant for. Returns how many milliseconds late it was, or null if it fits none.
   */
  strike(pass: number, beat: number, fits: (note: Note) => boolean, tempo: number, force?: number): number | null {
    let best: { pass: number; index: number; late: number } | undefined
    for (const near of this.near(pass, beat, fits, tempo)) {
      if (best && Math.abs(best.late) <= Math.abs(near.late)) continue
      const before = this.passes.get(near.pass)?.times.get(near.index)
      // The soft notes of a flam come first, so there the stroke that is closest counts.
      if (before !== undefined && (!(this.closest || this.notes[near.index]!.grace) || Math.abs(before) <= Math.abs(near.late * 1000))) continue
      best = near
    }
    if (!best) return null
    const ms = Math.round(best.late * 1000)
    this.at(best.pass).times.set(best.index, ms)
    if (force) this.at(best.pass).force.set(best.index, force)
    return ms
  }

  /** Whether a note that fits is written at that time, even if it was played already */
  isWritten(pass: number, beat: number, fits: (note: Note) => boolean, tempo: number): boolean {
    return this.near(pass, beat, fits, tempo).length > 0
  }

  private near(pass: number, beat: number, fits: (note: Note) => boolean, tempo: number) {
    const found: { pass: number; index: number; late: number }[] = []
    // The first note can be played early, in the pass before, and the last one late, in the pass after.
    for (const other of [pass - 1, pass, pass + 1]) {
      if (other < 1) continue
      this.notes.forEach((note, index) => {
        const late = ((beat - note.beat - (other - pass) * this.length) * 60) / tempo
        if (Math.abs(late) <= this.window && fits(note)) found.push({ pass: other, index, late })
      })
    }
    return found
  }

  addExtra(pass: number): void {
    this.at(pass).extra++
  }

  timing(pass: number): Timing {
    const { times, extra } = this.passes.get(pass) ?? newPass()
    const all = [...times.values()]
    const average = all.length > 0 ? all.reduce((a, b) => a + b, 0) / all.length : null
    return {
      hit: all.length, total: this.notes.length, extra, average,
      spread: average === null ? null : Math.sqrt(all.reduce((sum, ms) => sum + (ms - average) ** 2, 0) / all.length),
    }
  }

  /** The notes that were hit, how many milliseconds late, and how hard if that is known */
  playedNotes(pass: number): { note: Note; late: number; force?: number }[] {
    const { times, force } = this.passes.get(pass) ?? newPass()
    return [...times].map(([index, late]) => ({ note: this.notes[index]!, late, ...(force.has(index) && { force: force.get(index)! }) }))
  }

  byBar(pass: number, beatsPerBar: number): BarTiming[] {
    const bars = Array.from({ length: Math.ceil(this.length / beatsPerBar) }, (): BarTiming => ({ total: 0, late: [] }))
    const times = this.passes.get(pass)?.times
    this.notes.forEach((note, index) => {
      const bar = bars[Math.max(0, Math.floor(note.beat / beatsPerBar + 1e-6))]
      if (!bar) return
      bar.total++
      const late = times?.get(index)
      if (late !== undefined) bar.late.push(late)
    })
    return bars
  }

  private at(pass: number): Pass {
    let found = this.passes.get(pass)
    if (!found) this.passes.set(pass, found = newPass())
    return found
  }
}
