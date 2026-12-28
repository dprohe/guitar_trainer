import { useEffect, useState } from 'react'
import { BANDS, byDay, byTempo, type RatingSummary } from '../../core/technique/history'
import type { Rating } from '../../data/db'
import { errorText, repository } from '../../ui/services'
import { TrendChart } from '../../ui/TrendChart'

export function PatternProgress({ profileId, patternId }: { profileId: string; patternId: string }) {
  const [ratings, setRatings] = useState<Rating[]>()
  const [tempo, setTempo] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    repository.ratings(profileId, 'technique', patternId).then(
      (r) => { if (current) setRatings(r) }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [profileId, patternId])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!ratings) return <p>Loading…</p>
  if (ratings.length === 0) return <p>No ratings yet. Rate a repeat while you practice and it will appear here.</p>

  const tempos = byTempo(ratings)
  const days = byDay(tempo ? ratings.filter((r) => r.tempo === tempo) : ratings)
  const top = Math.ceil(Math.max(...tempos.map((t) => t.fastest)) / 50) * 50
  return (
    <>
      <h3>Fastest tempo rated each day</h3>
      <TrendChart name="Fastest tempo rated each day" max={top} format={(v) => String(Math.round(v))}
        points={byDay(ratings).map((d) => ({
          day: d.key, value: d.fastest, detail: `${d.fastest} BPM, average score ${d.average.toFixed(1)}`,
        }))} />
      <h3>Scores by tempo</h3>
      <Legend />
      <ScoreTable heading="Tempo" rows={tempos} label={(r) => `${r.key} BPM`} />
      <h3>Scores over time</h3>
      <div className="row">
        <label>Tempo{' '}
          <select value={tempo} onChange={(e) => setTempo(Number(e.target.value))}>
            <option value={0}>All</option>
            {tempos.map((t) => <option key={t.key} value={t.key}>{t.key} BPM</option>)}
          </select>
        </label>
        <Legend />
      </div>
      <ScoreTable heading="Day" rows={[...days].reverse()} label={(r) => r.key} />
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
