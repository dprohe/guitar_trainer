import { useEffect, useState } from 'react'
import { catalogue } from '../../core/quiz/ear'
import type { EarExercise } from '../../core/quiz/types'
import { confusions, groupBy, summarize, trend, type Summary } from '../../core/stats/stats'
import type { Attempt } from '../../data/db'
import { errorText, repository } from '../../ui/services'
import { TrendChart } from '../../ui/TrendChart'
import { dimensionLabel } from './labels'

interface Props {
  profileId: string
  exercise: EarExercise
  custom: string[]
}

const percent = (x: number) => `${Math.round(x * 100)}%`
const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`)
const DAY = 24 * 60 * 60 * 1000

export function Progress({ profileId, exercise, custom }: Props) {
  const [loaded, setLoaded] = useState<{ attempts: Attempt[]; at: number }>()
  const [error, setError] = useState('')
  const [days, setDays] = useState(0)
  const [group, setGroup] = useState('')

  useEffect(() => {
    let current = true
    repository.attempts(profileId, 'ear', exercise).then(
      (attempts) => { if (current) setLoaded({ attempts, at: Date.now() }) },
      (e: unknown) => setError(errorText(e)),
    )
    return () => { current = false }
  }, [profileId, exercise])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!loaded) return <p>Loading…</p>
  if (loaded.attempts.length === 0) return <p>No answers yet. Practice a little and your results will appear here.</p>

  const dimension = exercise === 'pitch' ? 'octave' : 'style'
  const recent = loaded.attempts.filter((a) => days === 0 || a.at >= loaded.at - days * DAY)
  const shown = recent.filter((a) => group === '' || a.dimensions[dimension] === group)
  const labels = new Map(catalogue(exercise, custom).map((o) => [o.id, o.label]))
  const label = (id: string) => labels.get(id) ?? id
  const overall = summarize('all', shown)
  const weakestFirst = (a: Summary, b: Summary) => a.accuracy - b.accuracy || (b.medianMs ?? 0) - (a.medianMs ?? 0)
  const groups = [...new Set(loaded.attempts.map((a) => a.dimensions[dimension] ?? ''))].filter(Boolean).sort()

  return (
    <section>
      <div className="row">
        <label>Period{' '}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={0}>All time</option>
          </select>
        </label>
        <label>{dimension === 'octave' ? 'Octave' : 'Playback'}{' '}
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">All</option>
            {groups.map((g) => <option key={g} value={g}>{dimensionLabel(dimension, g)}</option>)}
          </select>
        </label>
      </div>
      {shown.length === 0 ? <p>No answers match these filters.</p> : (
        <>
          <p data-testid="overall">
            {overall.count} {overall.count === 1 ? 'answer' : 'answers'}, {percent(overall.accuracy)} correct,
            typical time {seconds(overall.medianMs)}
          </p>
          <h3>Accuracy by day</h3>
          <TrendChart points={trend(shown)} />
          <h3>By item, weakest first</h3>
          <SummaryTable heading="Item" rows={groupBy(shown, (a) => a.itemId).sort(weakestFirst)} label={label} />
          <h3>{dimension === 'octave' ? 'By octave' : 'By playback'}</h3>
          <SummaryTable heading={dimension === 'octave' ? 'Octave' : 'Playback'}
            rows={groupBy(shown, (a) => a.dimensions[dimension]).sort(weakestFirst)}
            label={(v) => dimensionLabel(dimension, v)} />
          <h3>By day</h3>
          <SummaryTable heading="Day" rows={trend(shown).reverse()} label={(d) => d} />
          <h3>Confused with</h3>
          <ConfusionTable attempts={shown} label={label} />
        </>
      )}
      <p className="hint">Typical time is the median for correct answers, measured from the last note.</p>
    </section>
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
      <thead><tr><th>Played</th><th>You answered</th><th className="num">Times</th></tr></thead>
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
