import type { LoopPass, SoundEvent } from '../events'
import type { BarTiming } from './timingJudge'

/** A metronome that goes silent for some bars, to find out whether the beat is kept without it */
export interface DropOut {
  /** Bars that are heard before it goes silent */
  heard: number
  silent: number
  /** Up to that many bars, so that nobody knows when it stops or comes back */
  random: boolean
}
export const USUAL_DROP_OUT: DropOut = { heard: 3, silent: 1, random: false }
export const HEARD_BARS = [1, 2, 3, 4, 6, 8]
export const SILENT_BARS = [1, 2, 3, 4, 6, 8]

/** Decides which bars are silent, one after another, across the repeats of a pattern */
export class SilentBars {
  private left = 0
  private silent = true

  constructor(private readonly chance: () => number = Math.random) {}

  /** For the coming bars. It begins with bars that are heard, also after a count-in. */
  next(bars: number, dropOut: DropOut, begin: boolean): boolean[] {
    if (begin) [this.silent, this.left] = [false, dropOut.heard]
    return Array.from({ length: bars }, () => {
      if (this.left <= 0) {
        this.silent = !this.silent
        const most = this.silent ? dropOut.silent : dropOut.heard
        this.left = dropOut.random ? 1 + Math.floor(this.chance() * most) : most
      }
      this.left--
      return this.silent
    })
  }
}

/** Leaves out everything in the silent bars. The count-in is always heard. */
export function silence(pass: LoopPass, beatsPerBar: number, silent: readonly boolean[]): LoopPass {
  if (!silent.includes(true)) return pass
  const events = pass.events.flatMap((e): SoundEvent[] => {
    const beat = e.beat - pass.lead
    if (beat < 0) return [e]
    const bar = Math.floor(beat / beatsPerBar + 1e-6)
    if (silent[bar]) return []
    // A long note does not ring on into the silence.
    const next = silent.findIndex((s, i) => s && i > bar)
    return 'duration' in e && next > 0 ? [{ ...e, duration: Math.min(e.duration, next * beatsPerBar - beat) }] : [e]
  })
  return { ...pass, events }
}

/** So many notes are needed in both kinds of bars to compare them. */
const ENOUGH = 6
/** A smaller difference, in milliseconds, is chance. */
const SAME = 10

/** How the playing changed without the metronome, or null if there is too little to go by */
export function describeSilence(heard: readonly BarTiming[], silent: readonly BarTiming[]): string | null {
  const sum = (bars: readonly BarTiming[]) => ({ late: bars.flatMap((b) => b.late), total: bars.reduce((n, b) => n + b.total, 0) })
  const [a, b] = [sum(heard), sum(silent)]
  if (a.late.length < ENOUGH || b.total < ENOUGH) return null
  const hit = `In the silent bars you hit ${b.late.length} of ${b.total} notes`
  // Someone who has drifted far misses the notes, and the rest say little about the timing.
  if (b.late.length < Math.max(ENOUGH, b.total / 2)) return `${hit}. The beat got lost there: try fewer silent bars, or another tempo.`
  const mean = (all: readonly number[]) => all.reduce((x, y) => x + y, 0) / all.length
  const ms = Math.round(mean(b.late) - mean(a.late))
  return Math.abs(ms) < SAME ? `${hit}, and kept the beat as well as with the clicks.`
    : `${hit}, about ${Math.abs(ms)} ms ${ms > 0 ? 'later than with the clicks: you slow down' : 'earlier than with the clicks: you speed up'}.`
}
