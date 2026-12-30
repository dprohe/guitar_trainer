import { useCallback, useEffect, useState } from 'react'
import { markFor, type InstrumentId } from '../../core/instrument'
import type { Activity } from '../../core/session/activities'
import type { Step } from '../../core/session/plan'
import { totalSeconds, type SessionRecord } from '../../core/session/record'
import { DEFAULT_WEIGHTS, describeBlock, newBlock, type SessionTemplate } from '../../core/session/template'
import { dayKey } from '../../core/stats/stats'
import { DeleteButton } from '../../ui/DeleteButton'
import { useInstrument } from '../../ui/instrument'
import { errorText, repository } from '../../ui/services'
import { Calendar } from './Calendar'
import { loadActivities, minutes } from './load'
import { PlanPreview } from './PlanPreview'
import { RunSession } from './RunSession'
import { SessionResults } from './SessionResults'
import { TemplateEditor } from './TemplateEditor'

interface Props {
  profileId: string
  /** While a session runs, the rest of the app is put away */
  onRunning: (running: boolean) => void
}
type Place =
  | { at: 'list' }
  | { at: 'history' }
  | { at: 'calendar' }
  | { at: 'edit'; template: SessionTemplate; isNew: boolean }
  | { at: 'preview'; template: SessionTemplate }
  | { at: 'run'; name: string; steps: Step[] }
  | { at: 'finished'; id: string | undefined }

const load = async (profileId: string, instrument: InstrumentId) => {
  const [templates, history, activities] = await Promise.all([
    repository.templates(instrument), repository.sessions(profileId), loadActivities(profileId, instrument),
  ])
  return { templates, history, activities }
}

export function SessionsScreen({ profileId, onRunning }: Props) {
  const instrument = useInstrument()
  const [place, setPlace] = useState<Place>({ at: 'list' })
  const [data, setData] = useState<{ templates: SessionTemplate[]; history: SessionRecord[]; activities: Activity[] }>()
  const [error, setError] = useState('')

  const reload = useCallback(() => {
    load(profileId, instrument).then(setData, (e: unknown) => setError(errorText(e)))
  }, [profileId, instrument])
  useEffect(reload, [reload])
  const go = (next: Place) => {
    // Sessions and results are read again, since practicing changes both.
    if (next.at === 'list' || next.at === 'finished') { setData(undefined); reload() }
    onRunning(next.at === 'run')
    setPlace(next)
  }
  const list = () => go({ at: 'list' })

  if (error) return <p role="alert" className="error">{error}</p>
  if (place.at === 'run') {
    return <RunSession profileId={profileId} name={place.name} steps={place.steps} onEnd={(id) => go({ at: 'finished', id })} />
  }
  if (!data) return <p>Loading…</p>
  if (place.at === 'edit') return <TemplateEditor start={place.template} isNew={place.isNew} activities={data.activities} onDone={list} />
  if (place.at === 'preview') {
    return <PlanPreview template={place.template} activities={data.activities} onBack={list}
      onStart={(steps) => go({ at: 'run', name: place.template.name, steps })} />
  }
  if (place.at === 'finished') {
    const session = data.history.find((s) => s.id === place.id)
    return (
      <section>
        <h2>{session ? 'Session finished' : 'Session ended'}</h2>
        {session ? (
          <><p data-testid="practiced">{session.name}: {minutes(totalSeconds(session.steps))} of practice.</p><SessionResults session={session} /></>
        ) : <p>Nothing was practiced, so nothing was saved.</p>}
        <button className="primary" onClick={list}>Done</button>
      </section>
    )
  }
  return (
    <>
      <div className="row">
        <button aria-pressed={place.at === 'list'} onClick={() => setPlace({ at: 'list' })}>Sessions to play</button>
        <button aria-pressed={place.at === 'calendar'} onClick={() => setPlace({ at: 'calendar' })}>Calendar and goals</button>
        <button aria-pressed={place.at === 'history'} onClick={() => setPlace({ at: 'history' })}>History</button>
      </div>
      <section>
        {place.at === 'calendar' ? <Calendar profileId={profileId} activities={data.activities} /> : place.at === 'history' ? (
          <>
            {data.history.length === 0 && <p>No sessions yet.</p>}
            {data.history.map((s) => <Past key={s.id} session={s}
              onDelete={() => { repository.deleteSession(s.id).then(reload, (e: unknown) => setError(errorText(e))) }} />)}
          </>
        ) : (
          <>
            <h2>What would you like to do today?</h2>
            {data.templates.map((t) => (
              <div key={t.id} className="row spread">
                <span><strong>{t.name}</strong><div className="hint">{t.blocks.map((b) => describeBlock(b, instrument)).join(' · ')}</div></span>
                <span className="row">
                  <button className="primary" aria-label={`Plan ${t.name}`} onClick={() => go({ at: 'preview', template: t })}>Plan it</button>
                  <button aria-label={`Edit ${t.name}`} onClick={() => go({ at: 'edit', template: t, isNew: false })}>Edit</button>
                </span>
              </div>
            ))}
            <button onClick={() => go({ at: 'edit', isNew: true, template: {
              id: crypto.randomUUID(), name: '', blocks: [newBlock(crypto.randomUUID())], weights: DEFAULT_WEIGHTS, updatedAt: 0, ...markFor(instrument),
            } })}>New session</button>
          </>
        )}
      </section>
    </>
  )
}

function Past({ session, onDelete }: { session: SessionRecord; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{dayKey(session.startedAt)} · {session.name} · {minutes(totalSeconds(session.steps))}</summary>
      {open && <><SessionResults session={session} />
        <DeleteButton label="Delete from history" note="Scores and answers from it stay." onDelete={onDelete} /></>}
    </details>
  )
}
