import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { SessionModule } from '../../core/session/activities'
import { describeGoal, goalStatus, TIMES, type Goal } from '../../core/session/goals'
import { dayKey } from '../../core/stats/stats'
import { Panel } from '../../ui/Panel'
import { errorText, repository } from '../../ui/services'
import { SCORES } from './keys'

interface Props {
  profileId: string
  module: SessionModule
  itemId: string
  unit: 'BPM' | '%'
  /** Offered when there is no goal yet */
  suggested: number
  limits: { min: number; max: number }
}

export function GoalPanel({ profileId, module, itemId, unit, suggested, limits }: Props) {
  const [loaded, setLoaded] = useState<{ goal: Goal | null; title: string }>()
  const [draft, setDraft] = useState({ tempo: String(suggested), score: 8, by: '' })
  const [error, setError] = useState('')
  const id = `${module}/${itemId}`

  const load = useCallback(async () => {
    const [goal, ratings] = await Promise.all([repository.goal(profileId, id), repository.ratings(profileId, module, itemId)])
    const now = Date.now()
    return { goal, title: goal ? describeGoal(goal, goalStatus(goal, ratings, now), unit, now) : 'Set a goal' }
  }, [profileId, id, module, itemId, unit])
  useEffect(() => {
    let current = true
    load().then((next) => {
      if (!current) return
      setLoaded(next)
      if (next.goal) setDraft({ tempo: String(next.goal.tempo), score: next.goal.score, by: next.goal.by ?? '' })
    }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [load])

  const save = (goal: Goal | null) => {
    setError('')
    repository.saveGoal(profileId, id, goal).then(load).then(setLoaded, (e: unknown) => setError(`Not saved: ${errorText(e)}`))
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save({ tempo: Number(draft.tempo), score: draft.score, by: draft.by || null, setAt: loaded?.goal?.setAt ?? Date.now() })
  }
  if (!loaded) return null
  return (
    <Panel id="goal" title={loaded.title} open={false}>
      <form onSubmit={submit}>
        <div className="row">
          <label>{unit === '%' ? 'Speed in percent' : 'Tempo in BPM'}{' '}
            <input type="number" className="amount" aria-label="Goal tempo" required min={limits.min} max={limits.max} value={draft.tempo}
              onChange={(e) => setDraft({ ...draft, tempo: e.target.value })} />
          </label>
          <label>with a score of{' '}
            <select aria-label="Goal score" value={draft.score} onChange={(e) => setDraft({ ...draft, score: Number(e.target.value) })}>
              {SCORES.map((s) => <option key={s}>{s}</option>)}
            </select> or more
          </label>
          <label>by{' '}
            <input type="date" aria-label="Goal date" min={dayKey(Date.now())} value={draft.by}
              onChange={(e) => setDraft({ ...draft, by: e.target.value })} /> (optional)
          </label>
        </div>
        <div className="row">
          <button type="submit" className="primary">Save goal</button>
          {loaded.goal && <button type="button" onClick={() => save(null)}>Remove goal</button>}
        </div>
        <p className="hint">You reach it by scoring this {TIMES} times. Until then, practice sessions pick it more often.</p>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </Panel>
  )
}
