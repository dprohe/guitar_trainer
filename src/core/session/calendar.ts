import { dayKey } from '../stats/stats'
import { placeOf, PLAYED, SESSION_MODULES, type SessionModule } from './activities'
import { CLOSING, type SessionRecord } from './record'

export type DaySeconds = Partial<Record<SessionModule, number>>

export interface PracticeData {
  sessions: readonly SessionRecord[]
  /** Time spent playing, by the module it belongs to */
  plays: readonly { module: SessionModule; at: number; seconds: number }[]
  answers: readonly { module: SessionModule; at: number; responseMs: number }[]
}

/** After a longer silence between two answers, the user was doing something else */
const PAUSE = 3 * 60_000
/** The most that one answer counts for */
const LONGEST = 60_000

/** Seconds of practice by local day and module. Time inside a session is only counted there. */
export function practiceByDay({ sessions, plays, answers }: PracticeData): Map<string, DaySeconds> {
  const days = new Map<string, DaySeconds>()
  const add = (at: number, module: SessionModule, seconds: number) => {
    const day = days.get(dayKey(at)) ?? {}
    const place = placeOf(module)
    day[place] = (day[place] ?? 0) + seconds
    days.set(dayKey(at), day)
  }
  const steps = sessions.flatMap((s) => s.steps).sort((a, b) => a.startedAt - b.startedAt)
  for (const s of steps) add(s.startedAt, s.module, s.seconds)
  const outside = <T extends { module: SessionModule; at: number }>(list: readonly T[]) => {
    let from = 0
    return [...list].sort((a, b) => a.at - b.at).filter(({ at, module }) => {
      while (from < steps.length && steps[from]!.endedAt + CLOSING < at) from++
      // Something saved while an activity closes can already fall within the next one.
      return !steps.slice(from, from + 2).some((s) => s.module === module && at >= s.startedAt && at <= s.endedAt + CLOSING)
    })
  }
  for (const p of outside(plays)) add(p.at, p.module, p.seconds)
  const loose = outside(answers)
  for (const id of [...SESSION_MODULES.map((m) => m.id), ...PLAYED] as const) {
    let last = -Infinity
    for (const a of loose.filter((x) => x.module === id)) {
      const gap = a.at - last
      add(a.at, id, Math.min(LONGEST, gap < PAUSE ? gap : a.responseMs) / 1000)
      last = a.at
    }
  }
  return days
}

export const daySeconds = (day: DaySeconds | undefined) => Object.values(day ?? {}).reduce((a, b) => a + b, 0)

/** The days of a month in weeks, with null before the first and after the last. `firstDay` is 0 for Sunday. */
export function monthWeeks(year: number, month: number, firstDay: number): (string | null)[][] {
  const before = (new Date(year, month, 1).getDay() - firstDay + 7) % 7
  const length = new Date(year, month + 1, 0).getDate()
  const cells = Array.from({ length: Math.ceil((before + length) / 7) * 7 }, (_, i) => {
    const date = i - before + 1
    return date < 1 || date > length ? null : dayKey(new Date(year, month, date).getTime())
  })
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
}
