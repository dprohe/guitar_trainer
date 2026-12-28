import { dayKey } from '../stats/stats'

export interface Rated {
  tempo: number
  score: number
  at: number
}

/** Score ranges, worst first. */
export const BANDS = [
  { name: '1–4', from: 1 }, { name: '5–7', from: 5 }, { name: '8–9', from: 8 }, { name: '10', from: 10 },
] as const

export interface RatingSummary {
  key: string
  count: number
  average: number
  /** Number of ratings in each of BANDS */
  bands: number[]
  slowest: number
  fastest: number
}

export function summarizeRatings(key: string, ratings: readonly Rated[]): RatingSummary {
  const tempos = ratings.map((r) => r.tempo)
  return {
    key, count: ratings.length,
    average: ratings.reduce((sum, r) => sum + r.score, 0) / ratings.length,
    bands: BANDS.map((b, i) => ratings.filter((r) => r.score >= b.from && r.score < (BANDS[i + 1]?.from ?? 11)).length),
    slowest: Math.min(...tempos), fastest: Math.max(...tempos),
  }
}

function group(ratings: readonly Rated[], keyOf: (r: Rated) => string): RatingSummary[] {
  const groups = new Map<string, Rated[]>()
  for (const r of ratings) groups.set(keyOf(r), [...(groups.get(keyOf(r)) ?? []), r])
  return [...groups].map(([key, list]) => summarizeRatings(key, list))
}

export const byTempo = (ratings: readonly Rated[]) =>
  group(ratings, (r) => String(r.tempo)).sort((a, b) => Number(b.key) - Number(a.key))

export const byDay = (ratings: readonly Rated[]) =>
  group(ratings, (r) => dayKey(r.at)).sort((a, b) => a.key.localeCompare(b.key))

/** The latest unbroken run of scores at one tempo, oldest first. */
export function scoresAtTempo(ratings: readonly Rated[], tempo: number): number[] {
  const sorted = [...ratings].sort((a, b) => a.at - b.at)
  return sorted.slice(sorted.findLastIndex((r) => r.tempo !== tempo) + 1).map((r) => r.score)
}
