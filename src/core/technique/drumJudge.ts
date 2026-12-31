import type { DrumKind } from '../events'
import type { DrumPart, Hit } from './drums'
import { TimingJudge, WINDOW, type BarTiming, type Timing } from './timingJudge'

export { rate } from './timingJudge'

export interface PassScore extends Timing {
  /** Average force of the strokes, from 1 to 127, if it is known */
  force: Partial<Record<Hit['touch'], number>>
}

/** A note that was hit, how many milliseconds late, and how hard if that is known */
export interface PlayedNote { hit: Hit; late: number; force?: number }

/** Compares what is played with a part that repeats. It does not matter whether strokes come from keys, a screen or a drum kit. */
export class DrumJudge {
  private readonly judge: TimingJudge<Hit>

  constructor(private readonly part: DrumPart, length: number) {
    this.judge = new TimingJudge(part.hits, length)
  }

  /**
   * `beat` is counted from the first beat of the pattern, and is negative during a count-in. Returns how many milliseconds
   * late the stroke was, 'extra' if nothing was written there, or null during a count-in.
   */
  strike(pass: number, beat: number, drums: DrumKind | readonly DrumKind[], tempo: number, force?: number): number | 'extra' | null {
    const can = typeof drums === 'string' ? [drums] : drums
    const late = this.judge.strike(pass, beat, (hit) => can.includes(hit.drum), tempo, force)
    if (late !== null) return late
    if (beat < 0) return null
    // Many drummers tap the pedal to keep time, also where it is not written.
    if (can.includes('pedal') && !this.part.hits.some((h) => h.drum === 'pedal')) return null
    const isGrace = this.part.hits.some((h) => can.includes(h.drum) && h.grace && Math.abs(beat - h.beat) * (60 / tempo) <= WINDOW)
    if (isGrace) return null
    this.judge.addExtra(pass)
    return 'extra'
  }

  score(pass: number): PassScore {
    const played = this.judge.playedNotes(pass)
    const force: PassScore['force'] = {}
    for (const touch of ['accent', 'normal', 'ghost'] as const) {
      const some = played.flatMap((p) => (p.note.touch === touch && p.force !== undefined ? [p.force] : []))
      if (some.length > 0) force[touch] = Math.round(some.reduce((a, b) => a + b, 0) / some.length)
    }
    return { ...this.judge.timing(pass), force }
  }

  byBar(pass: number, beatsPerBar: number): BarTiming[] {
    return this.judge.byBar(pass, beatsPerBar)
  }

  played(pass: number): PlayedNote[] {
    return this.judge.playedNotes(pass).map(({ note, ...rest }) => ({ hit: note, ...rest }))
  }
}
