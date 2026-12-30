import { Fragment, useEffect, useState } from 'react'
import { WRONG_ROOT } from '../../core/quiz/common'
import type { ExerciseDefinition } from '../../core/quiz/types'
import { confusions, dayKey, groupBy, summarize, trend, type Summary } from '../../core/stats/stats'
import { voiceHabits } from '../../core/voice/voice'
import type { Attempt } from '../../data/db'
import { DeleteButton } from '../../ui/DeleteButton'
import { errorText, repository } from '../../ui/services'
import { TrendChart } from '../../ui/TrendChart'
import { MissMap } from './MissMap'

interface Props {
  profileId: string
  exercise: ExerciseDefinition
  custom: string[]
  onDeleted: () => void
}

const percent = (x: number) => `${Math.round(x * 100)}%`
const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`)
const DAY = 24 * 60 * 60 * 1000

export function Progress({ profileId, exercise, custom, onDeleted }: Props) {
  const [loaded, setLoaded] = useState<{ attempts: Attempt[]; at: number }>()
  const [error, setError] = useState('')
  const [days, setDays] = useState(0)
  const [filters, setFilters] = useState<Record<string, string>>({})

  useEffect(() => {
    let current = true
    repository.attempts(profileId, exercise.module, exercise.id).then(
      (attempts) => { if (current) setLoaded({ attempts, at: Date.now() }) },
      (e: unknown) => setError(errorText(e)),
    )
    return () => { current = false }
  }, [profileId, exercise])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!loaded) return <p>Loading…</p>
  if (loaded.attempts.length === 0) return <p>No answers yet. Practice a little and your results will appear here.</p>

  const recent = loaded.attempts.filter((a) => days === 0 || (days === 1 ? dayKey(a.at) === dayKey(loaded.at) : a.at >= loaded.at - days * DAY))
  const shown = recent.filter((a) =>
    exercise.dimensions.every((d) => !filters[d.id] || a.dimensions[d.id] === filters[d.id]))
  const remove = () => {
    const ids = new Set(shown.map((a) => a.id))
    repository.deleteAttempts([...ids]).then(() => {
      setLoaded({ ...loaded, attempts: loaded.attempts.filter((a) => !ids.has(a.id)) })
      setDays(0)
      setFilters({})
      onDeleted()
    }, (e: unknown) => setError(errorText(e)))
  }
  const labels = new Map([[WRONG_ROOT, 'Another root'], ...exercise.catalogue(custom).map((o) => [o.id, o.label] as const)])
  const label = (id: string) => labels.get(id) ?? id
  const overall = summarize('all', shown)
  const weakestFirst = (a: Summary, b: Summary) => a.accuracy - b.accuracy || (b.medianMs ?? 0) - (a.medianMs ?? 0)
  const valuesOf = (id: string) => [...new Set(loaded.attempts.map((a) => a.dimensions[id] ?? ''))]
    .filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

  return (
    <section>
      <div className="row">
        <label>Period{' '}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={1}>Today</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={0}>All time</option>
          </select>
        </label>
        {exercise.dimensions.map((d) => (
          <label key={d.id}>{d.title}{' '}
            <select value={filters[d.id] ?? ''} onChange={(e) => setFilters({ ...filters, [d.id]: e.target.value })}>
              <option value="">All</option>
              {valuesOf(d.id).map((v) => <option key={v} value={v}>{d.label(v)}</option>)}
            </select>
          </label>
        ))}
      </div>
      {shown.length === 0 ? <p>No answers match these filters.</p> : (
        <>
          <p data-testid="overall">
            {overall.count} {overall.count === 1 ? 'answer' : 'answers'}, {percent(overall.accuracy)} correct,
            typical time {seconds(overall.medianMs)}
          </p>
          {exercise.module === 'singing' && <VoiceHabits attempts={shown} />}
          <h3>Accuracy by day</h3>
          <TrendChart name="Accuracy by day" max={1} format={percent} points={trend(shown).map((d) => ({
            day: d.key, value: d.accuracy, detail: `${percent(d.accuracy)} of ${d.count}`,
          }))} />
          <MissMap attempts={shown} neck={exercise.neck} />
          <h3>By item, weakest first</h3>
          <SummaryTable heading="Item" rows={groupBy(shown, (a) => a.itemId).sort(weakestFirst)} label={label} />
          {exercise.dimensions.map((d) => {
            const rows = groupBy(shown, (a) => a.dimensions[d.id]).sort(weakestFirst)
            return rows.length > 0 && (
              <Fragment key={d.id}>
                <h3>By {d.title.toLowerCase()}, weakest first</h3>
                <SummaryTable heading={d.title} rows={rows} label={d.label} />
              </Fragment>
            )
          })}
          <h3>By day</h3>
          <SummaryTable heading="Day" rows={trend(shown).reverse()} label={(d) => d} />
          {exercise.showConfusions && (
            <>
              <h3>Confused with</h3>
              <ConfusionTable attempts={shown} label={label} />
            </>
          )}
        </>
      )}
      <p className="hint">Typical time is the median for correct answers, measured from when the question has been
        fully heard or shown.</p>
      {shown.length > 0 && (
        <details>
          <summary>Delete answers</summary>
          <p className="hint">For answers that should not count, for example because someone else was playing. This deletes the
            answers shown above, so choose the period and the rest at the top first.</p>
          <DeleteButton key={`${days}/${JSON.stringify(filters)}`} onDelete={remove}
            label={shown.length === 1 ? 'Delete this answer' : `Delete these ${shown.length} answers`} />
        </details>
      )}
    </section>
  )
}

function VoiceHabits({ attempts }: { attempts: readonly Attempt[] }) {
  const found = voiceHabits(attempts.map((a) => ({ part: a.itemId, cents: Number(a.answerId) })))
  return (
    <div data-testid="voice-habits">
      <h3>What stands out</h3>
      {found.length > 0 ? <ul>{found.map((f) => <li key={f}>{f}</li>)}</ul> : <p>Nothing yet: no part of your range is flat or sharp again and again.</p>}
    </div>
  )
}

function SummaryTable({ heading, rows, label }: {
  heading: string; rows: Summary[]; label: (key: string) => string
}) {
  return (
    <div className="scroll"><table>
      <thead><tr><th>{heading}</th><th>Accuracy</th><th className="num">Typical time</th><th className="num">Answers</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td>{label(r.key)}</td>
            <td title={`${label(r.key)}: ${percent(r.accuracy)} of ${r.count}`}>
              <div className="bar-cell">
                <div className="track"><div className="bar" style={{ width: percent(r.accuracy) }} /></div>
                <span>{percent(r.accuracy)}</span>
              </div>
            </td>
            <td className="num">{seconds(r.medianMs)}</td>
            <td className="num">{r.count}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  )
}

function ConfusionTable({ attempts, label }: { attempts: Attempt[]; label: (id: string) => string }) {
  const rows = confusions(attempts).slice(0, 10)
  if (rows.length === 0) return <p>No wrong answers here.</p>
  return (
    <div className="scroll"><table>
      <thead><tr><th>Asked</th><th>You answered</th><th className="num">Times</th></tr></thead>
      <tbody>
        {rows.map((c) => (
          <tr key={`${c.itemId}/${c.answerId}`}>
            <td>{label(c.itemId)}</td><td>{label(c.answerId)}</td><td className="num">{c.count}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  )
}
