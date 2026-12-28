export const MIN_TEMPO = 30
export const MAX_TEMPO = 300

export interface TempoRule {
  /** Score that counts towards this change */
  score: number
  /** How many such scores in a row trigger it */
  streak: number
  /** BPM to change by */
  step: number
}

export interface AutoTempo {
  enabled: boolean
  /** Speeds up after enough scores at or above `score` */
  up: TempoRule
  /** Slows down after enough scores at or below `score` */
  down: TempoRule
}

// Slower to back off than to speed up: a few poor passes after an increase are normal.
export const DEFAULT_AUTO: AutoTempo = {
  enabled: true,
  up: { score: 9, streak: 5, step: 5 },
  down: { score: 4, streak: 10, step: 5 },
}

export const clampTempo = (tempo: number) => Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(tempo)))

export interface Settled {
  /** The rating that is now final, with the tempo it was given for */
  rating?: { score: number; tempo: number }
  change?: 'up' | 'down'
}

function trailing(scores: readonly number[], matches: (s: number) => boolean): number {
  let count = 0
  while (count < scores.length && matches(scores[scores.length - 1 - count]!)) count++
  return count
}

/** Holds the latest rating until the current pass ends, then decides on the tempo. */
export class TempoCoach {
  /** Can still be replaced by pressing another key */
  pending: number | null = null
  private scores: number[]

  /** `scores` are those already given at this tempo, oldest first. */
  constructor(public tempo: number, public auto: AutoTempo, scores: readonly number[] = []) {
    this.scores = [...scores]
  }

  get upStreak(): number {
    return trailing(this.scores, (s) => s >= this.auto.up.score)
  }

  get downStreak(): number {
    return trailing(this.scores, (s) => s <= this.auto.down.score)
  }

  rate(score: number): void {
    this.pending = score
  }

  /** Call between passes. */
  settle(): Settled {
    const score = this.pending
    if (score === null) return {}
    this.pending = null
    this.scores.push(score)
    const rating = { score, tempo: this.tempo }
    if (!this.auto.enabled) return { rating }
    const { up, down } = this.auto
    const change = this.upStreak >= up.streak ? 'up' : this.downStreak >= down.streak ? 'down' : undefined
    if (!change) return { rating }
    const next = clampTempo(this.tempo + (change === 'up' ? up.step : -down.step))
    if (next === this.tempo) return { rating }
    this.tempo = next
    this.scores = []
    return { rating, change }
  }

  /** A change made by hand. A rating still being held is returned so that it can be saved. */
  setTempo(tempo: number): Settled {
    const score = this.pending
    const settled: Settled = score === null ? {} : { rating: { score, tempo: this.tempo } }
    this.pending = null
    this.tempo = clampTempo(tempo)
    this.scores = []
    return settled
  }
}
