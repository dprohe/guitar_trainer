import { useEffect, useState } from 'react'
import { isQuiz, moduleTitle, SESSION_MODULES, type Activity, type SessionModule } from '../../core/session/activities'
import { daySeconds, monthWeeks, practiceByDay, type DaySeconds } from '../../core/session/calendar'
import { dayName } from '../../core/session/goals'
import { dayKey } from '../../core/stats/stats'
import { errorText, repository } from '../../ui/services'
import { minutes } from './load'

const HEAT = [1, 15, 30, 60, 90]

/** Monday, Sunday or another day, as usual where the user lives */
function firstDayOfWeek(): number {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } }
    return (locale.getWeekInfo?.().firstDay ?? 7) % 7
  } catch {
    return 0
  }
}

async function load(profileId: string): Promise<Map<string, DaySeconds>> {
  const [sessions, plays, attempts, kinds] = await Promise.all([
    repository.sessions(profileId), repository.plays(profileId), repository.allAttempts(profileId), repository.mediaKinds(),
  ])
  return practiceByDay({
    sessions,
    plays: plays.flatMap((p) => {
      const module = (p.module ?? kinds.get(p.itemId)) as SessionModule | undefined
      return module ? [{ module, at: p.at, seconds: p.seconds }] : []
    }),
    answers: attempts.flatMap((a) => {
      const module = a.module as SessionModule
      return isQuiz(module) ? [{ module, at: a.at, responseMs: a.responseMs }] : []
    }),
  })
}

export function Calendar({ profileId, activities }: { profileId: string; activities: readonly Activity[] }) {
  const [today] = useState(() => dayKey(Date.now()))
  const [month, setMonth] = useState(() => ({ year: Number(today.slice(0, 4)), index: Number(today.slice(5, 7)) - 1 }))
  const [chosen, setChosen] = useState<string>()
  const [days, setDays] = useState<Map<string, DaySeconds>>()
  const [firstDay] = useState(firstDayOfWeek)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    load(profileId).then((d) => { if (current) setDays(d) }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [profileId])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!days) return <p>Loading…</p>

  const go = (by: number) => {
    const next = new Date(month.year, month.index + by, 1)
    setMonth({ year: next.getFullYear(), index: next.getMonth() })
    setChosen(undefined)
  }
  const goals = activities.filter((a) => a.goal)
    .sort((a, b) => Number(a.goal!.reached) - Number(b.goal!.reached) || (a.goal!.by ?? '9').localeCompare(b.goal!.by ?? '9'))
  const weeks = monthWeeks(month.year, month.index, firstDay)
  const shown = chosen ? [chosen] : weeks.flat().filter((d) => d !== null)
  const total = (module: SessionModule) => shown.reduce((sum, d) => sum + (days.get(d)?.[module] ?? 0), 0)
  const sums = SESSION_MODULES.map((m) => ({ ...m, seconds: total(m.id) }))
  const most = Math.max(1, ...sums.map((m) => m.seconds))
  const all = sums.reduce((sum, m) => sum + m.seconds, 0)
  const monthName = new Date(month.year, month.index, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' })
  return (
    <>
      <div className="row spread">
        <button aria-label="Earlier month" onClick={() => go(-1)}>‹</button>
        <h2 className="month">{monthName}</h2>
        <button aria-label="Later month" onClick={() => go(1)}>›</button>
      </div>
      <div className="calendar">
        {/* 2023 began on a Sunday */}
        {weeks[0]!.map((_, i) => <span key={i} className="hint">{new Date(2023, 0, 1 + firstDay + i).toLocaleDateString('en', { weekday: 'short' })}</span>)}
        {weeks.flat().map((day, i) => {
          if (!day) return <span key={i} />
          const seconds = daySeconds(days.get(day))
          const due = goals.filter((g) => g.goal!.by === day)
          const heat = HEAT.findLastIndex((m) => seconds >= m * 60)
          const name = [dayName(day, today), seconds > 0 ? minutes(seconds) : 'no practice', ...due.map((g) => `goal for ${g.title}`)].join(', ')
          return (
            <button key={day} className={`day ${heat < 0 ? '' : `heat-${heat}`}`} aria-label={name} title={name}
              aria-current={day === today ? 'date' : undefined} aria-pressed={day === chosen}
              onClick={() => setChosen(day === chosen ? undefined : day)}>
              <span>{Number(day.slice(8))}{due.length > 0 && ' ⚑'}</span>
              <strong>{seconds >= 60 ? Math.round(seconds / 60) : ''}</strong>
            </button>
          )
        })}
      </div>
      <p className="hint">Minutes of practice each day. ⚑ marks the date of a goal.</p>
      <h3>{chosen ? dayName(chosen, today) : monthName}: <span data-testid="practice-total">{all > 0 ? minutes(all) : 'no practice'}</span></h3>
      {all > 0 && (
        <div className="scroll"><table><tbody>
          {sums.map((m) => (
            <tr key={m.id}>
              <td>{moduleTitle(m.id)}</td>
              <td><div className="track"><div className="bar" style={{ width: `${(m.seconds / most) * 100}%` }} /></div></td>
              <td className="num">{m.seconds > 0 ? minutes(m.seconds) : '–'}</td>
            </tr>
          ))}
        </tbody></table></div>
      )}
      <h3>Goals</h3>
      {goals.length === 0 ? <p>No goals yet. Open a song, a lick or a technique pattern and choose <strong>Set a goal</strong>.</p> : (
        <ul className="goals">
          {goals.map((g) => (
            <li key={g.id}><strong>{g.title}</strong> <span className="hint">{moduleTitle(g.module)}</span>
              <div>{g.goal!.text}{!g.goal!.reached && (g.goal!.daysLeft ?? 0) < 0 && ' (the date has passed)'}</div></li>
          ))}
        </ul>
      )}
    </>
  )
}
