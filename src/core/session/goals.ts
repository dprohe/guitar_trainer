import { dayKey } from '../stats/stats'
import type { Rated } from '../technique/history'

/** Something to be able to play by some day. Belongs to one profile. */
export interface Goal {
  /** BPM, or percent for songs and licks */
  tempo: number
  score: number
  /** YYYY-MM-DD; null if there is no hurry */
  by: string | null
  setAt: number
}

export interface GoalStatus {
  /** The fastest tempo that has gone well often enough; null if none has */
  now: number | null
  reached: boolean
  /** Whole days; negative once the day has passed */
  daysLeft: number | null
  /** How much it needs attention, from 0 to 1 */
  urgency: number
}

/** Once could be luck */
export const TIMES = 3
/** With this many days left, a date weighs half as much as on the day itself */
const SOON = 14

/** Safe where the clock changes between the two days. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

function mastered(ratings: readonly Rated[], score: number): number | null {
  const tempos = ratings.filter((r) => r.score >= score).map((r) => r.tempo).sort((a, b) => b - a)
  return tempos[TIMES - 1] ?? null
}

export function goalStatus(goal: Goal, ratings: readonly Rated[], at: number): GoalStatus {
  const now = mastered(ratings, goal.score)
  const reached = now !== null && now >= goal.tempo
  const today = dayKey(at)
  const daysLeft = goal.by === null ? null : daysBetween(today, goal.by)
  if (reached) return { now, reached, daysLeft, urgency: 0 }
  if (daysLeft === null) return { now, reached, daysLeft, urgency: 0.5 }

  // Compared with steady progress from the day the goal was set.
  const start = mastered(ratings.filter((r) => r.at <= goal.setAt), goal.score) ?? goal.tempo / 2
  const done = Math.max(0, (now ?? start) - start) / Math.max(1, goal.tempo - start)
  const total = daysBetween(dayKey(goal.setAt), goal.by!)
  const passed = total <= 0 ? 1 : Math.min(1, 1 - daysLeft / total)
  const near = SOON / (SOON + Math.max(0, daysLeft))
  return { now, reached, daysLeft, urgency: Math.min(1, 0.5 + 0.3 * near + 0.4 * Math.max(0, passed - done)) }
}

export function dayName(day: string, today: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year!, month! - 1, date).toLocaleDateString('en', {
    month: 'long', day: 'numeric', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  })
}

export const withUnit = (tempo: number, unit: 'BPM' | '%') => (unit === '%' ? `${tempo}%` : `${tempo} BPM`)

/** Such as "Goal: 100% by March 1, now at 80%" */
export function describeGoal(goal: Goal, status: GoalStatus, unit: 'BPM' | '%', at: number): string {
  const by = goal.by === null ? '' : ` by ${dayName(goal.by, dayKey(at))}`
  const progress = status.reached ? 'reached' : status.now === null ? 'just started' : `now at ${withUnit(status.now, unit)}`
  return `Goal: ${withUnit(goal.tempo, unit)}${by}, ${progress}`
}
