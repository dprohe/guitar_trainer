import { useEffect, useState } from 'react'
import { comparisonsIn, dayText, describeTiming, timingByDay, type SavedTiming } from '../../core/technique/timingHistory'
import { useInstrument } from '../../ui/instrument'
import { errorText, repository } from '../../ui/services'
import { TrendChart } from '../../ui/TrendChart'

/** How the timing of the hands, strokes or drums has changed over the days, for one exercise or, without `itemId`, for all of them */
export function TimingHistory({ profileId, itemId }: { profileId: string; itemId?: string }) {
  const instrument = useInstrument()
  const [saved, setSaved] = useState<{ at: number; timing: SavedTiming }[]>()
  const [chosen, setChosen] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    repository.plays(profileId).then((plays) => {
      if (current) setSaved(plays.flatMap((p) => (p.timing?.instrument === instrument && (!itemId || p.itemId === itemId) ? [{ at: p.at, timing: p.timing }] : [])))
    }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [profileId, itemId, instrument])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!saved) return <p>Loading…</p>
  const comparisons = comparisonsIn(saved)
  const comparison = comparisons.find((c) => c.id === chosen) ?? comparisons[0]
  if (!comparison) {
    return itemId ? null : <p>Nothing yet. Switch on {instrument === 'drums' ? <strong>Check my timing</strong> : <strong>Check my playing</strong>} in an exercise and play it for a while.
      Your timing is saved when you leave the exercise, if you played for at least 20 seconds, and appears here.</p>
  }
  const days = timingByDay(saved, comparison)
  const top = Math.max(20, Math.ceil(Math.max(...days.map((d) => Math.abs(d.value))) / 20) * 20)
  return (
    <div data-testid="timing-history">
      <div className="row"><label>Show{' '}
        <select value={comparison.id} onChange={(e) => setChosen(e.target.value)}>
          {comparisons.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </label></div>
      <p><strong>{describeTiming(comparison, days)}</strong></p>
      <TrendChart name={comparison.title} max={top} min={comparison.of ? -top : 0} format={(v) => `${Math.round(v)} ms`}
        points={days.map((d) => ({ day: d.day, value: d.value, detail: `${dayText(comparison, d.value)}, from ${d.notes} notes` }))} />
      <p className="hint">{comparison.of ? 'In the middle both come together. Above it the first comes later, below it earlier.' : 'Lower is more even.'}
        {!itemId && ' All your exercises count here. For a fairer comparison, look at the Progress of a single one.'}</p>
    </div>
  )
}
