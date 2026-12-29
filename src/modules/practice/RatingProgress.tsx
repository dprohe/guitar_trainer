import { useEffect, useState } from 'react'
import { BANDS, byDay, byTempo, type RatingSummary } from '../../core/technique/history'
import { dayKey } from '../../core/stats/stats'
import type { Rating } from '../../data/db'
import { DeleteButton } from '../../ui/DeleteButton'
import { errorText, repository } from '../../ui/services'
import { TrendChart } from '../../ui/TrendChart'

/** How many single scores can be corrected; older ones hardly count any more */
const SHOWN = 30

export function RatingProgress({ profileId, module, itemId, unit, onDeleted }: {
  profileId: string; module: string; itemId: string; unit: 'BPM' | '%'; onDeleted: () => void
}) {
  const withUnit = (value: number | string) => (unit === '%' ? `${value}%` : `${value} ${unit}`)
  const [ratings, setRatings] = useState<Rating[]>()
  const [tempo, setTempo] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    repository.ratings(profileId, module, itemId).then(
      (r) => { if (current) setRatings(r) }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [profileId, module, itemId])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!ratings) return <p>Loading…</p>
  if (ratings.length === 0) return <p>No ratings yet. Rate a repeat while you practice and it will appear here.</p>

  const tempos = byTempo(ratings)
  const days = byDay(tempo ? ratings.filter((r) => r.tempo === tempo) : ratings)
  const single = (tempo ? ratings.filter((r) => r.tempo === tempo) : ratings).toReversed().slice(0, SHOWN)
  const remove = (id: string) => repository.deleteRating(id).then(() => {
    setRatings(ratings.filter((r) => r.id !== id))
    onDeleted()
  }, (e: unknown) => setError(errorText(e)))
  const top = Math.ceil(Math.max(...tempos.map((t) => t.fastest)) / 50) * 50
  return (
    <>
      <h3>Fastest speed rated each day</h3>
      <TrendChart name="Fastest speed rated each day" max={top} format={(v) => String(Math.round(v))}
        points={byDay(ratings).map((d) => ({
          day: d.key, value: d.fastest, detail: `${withUnit(d.fastest)}, average score ${d.average.toFixed(1)}`,
        }))} />
      <h3>Scores by speed</h3>
      <Legend />
      <ScoreTable heading="Speed" rows={tempos} label={(r) => withUnit(r.key)} />
      <h3>Scores over time</h3>
      <div className="row">
        <label>Speed{' '}
          <select value={tempo} onChange={(e) => setTempo(Number(e.target.value))}>
            <option value={0}>All</option>
            {tempos.map((t) => <option key={t.key} value={t.key}>{withUnit(t.key)}</option>)}
          </select>
        </label>
        <Legend />
      </div>
      <ScoreTable heading="Day" rows={[...days].reverse()} label={(r) => r.key} />
      <details>
        <summary>Correct a mistake</summary>
        <p className="hint">Delete a score that you gave by accident. The latest {SHOWN} at most are listed{tempo ? `, at ${withUnit(tempo)}` : ''}.</p>
        <div className="scroll"><table>
          <thead><tr><th>Time</th><th className="num">Speed</th><th className="num">Score</th><th /></tr></thead>
          <tbody>
            {single.map((r) => {
              const when = `${dayKey(r.at)} ${new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              return (
                <tr key={r.id} data-testid="single-score">
                  <td>{when}</td><td className="num">{withUnit(r.tempo)}</td><td className="num">{r.score}</td>
                  <td><DeleteButton name={`Delete score ${r.score} from ${when}`} onDelete={() => void remove(r.id)} /></td>
                </tr>
              )
            })}
          </tbody>
        </table></div>
      </details>
    </>
  )
}

function Legend() {
  return (
    <div className="row legend"><span>Scores:</span>
      {BANDS.map((b, i) => <span key={b.name}><i className={`swatch band-${i}`} /> {b.name}</span>)}
    </div>
  )
}

function ScoreTable({ heading, rows, label }: {
  heading: string; rows: RatingSummary[]; label: (r: RatingSummary) => string
}) {
  return (
    <div className="scroll"><table>
      <thead><tr><th>{heading}</th><th>Spread of scores</th><th className="num">Perfect</th>
        <th className="num">Average</th><th className="num">Ratings</th></tr></thead>
      <tbody>
        {rows.map((r) => {
          const text = BANDS.map((b, i) => `${b.name}: ${r.bands[i]}`).join(', ')
          return (
            <tr key={r.key}>
              <td>{label(r)}</td>
              <td>
                <div className="bands" role="img" title={text} aria-label={text}>
                  {r.bands.map((n, i) => n > 0 && <span key={i} className={`band-${i}`} style={{ flexGrow: n }} />)}
                </div>
              </td>
              <td className="num">{Math.round((r.bands.at(-1)! / r.count) * 100)}%</td>
              <td className="num">{r.average.toFixed(1)}</td>
              <td className="num">{r.count}</td>
            </tr>
          )
        })}
      </tbody>
    </table></div>
  )
}
