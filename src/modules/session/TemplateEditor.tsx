import { useState } from 'react'
import { moduleTitle, modulesFor, partsOf, placeOf, type Activity, type SessionModule } from '../../core/session/activities'
import {
  choosingOf, DEFAULT_WEIGHTS, MAX_AMOUNT, MAX_WEIGHT, modulesOf, newBlock, skippedParts, type Block, type Choosing, type SessionTemplate,
  type Weights,
} from '../../core/session/template'
import { useInstrument } from '../../ui/instrument'
import { useBack } from '../../ui/back'
import { DeleteButton } from '../../ui/DeleteButton'
import { Panel } from '../../ui/Panel'
import { errorText, repository } from '../../ui/services'
import { Toggles } from '../../ui/Toggles'

const WEIGHTS: readonly { key: keyof Weights; label: string }[] = [
  { key: 'recency', label: 'Not practiced lately' }, { key: 'weak', label: 'Not going well yet' }, { key: 'strong', label: 'Going well' },
  { key: 'goal', label: 'Part of a goal' },
]
const CHOOSING: readonly { id: Choosing; label: string; hint: string }[] = [
  { id: 'auto', label: 'Automatically', hint: 'Prefers your goals, things you have not practiced lately, and things that are not going well yet.' },
  { id: 'custom', label: 'My own way', hint: 'Prefers things that are…' },
  { id: 'equal', label: 'Completely at random', hint: 'Everything has the same chance.' },
]

interface Props {
  start: SessionTemplate
  isNew: boolean
  activities: Activity[]
  onDone: () => void
}

export function TemplateEditor({ start, isNew, activities, onDone }: Props) {
  const [template, setTemplate] = useState(start)
  const [error, setError] = useState('')
  useBack(onDone)
  const { blocks } = template
  const weights = { ...DEFAULT_WEIGHTS, ...template.weights }
  const choosing = choosingOf(template)
  const change = (part: Partial<SessionTemplate>) => { setTemplate({ ...template, ...part }); setError('') }
  const setBlock = (index: number, block: Block) => change({ blocks: blocks.with(index, block) })
  const move = (index: number, by: number) => {
    const next = [...blocks]
    next.splice(index + by, 0, ...next.splice(index, 1))
    change({ blocks: next })
  }
  const run = (action: Promise<void>) => { action.then(onDone, (e: unknown) => setError(errorText(e))) }

  return (
    <section>
      <h2>{isNew ? 'New session' : 'Edit session'}</h2>
      <label>Name <input value={template.name} maxLength={80} onChange={(e) => change({ name: e.target.value })} /></label>
      {blocks.map((block, i) => (
        <BlockEditor key={block.id} number={i + 1} block={block} activities={activities} onChange={(b) => setBlock(i, b)}>
          <button aria-label={`Move block ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button aria-label={`Move block ${i + 1} down`} disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button aria-label={`Remove block ${i + 1}`} onClick={() => change({ blocks: blocks.filter((b) => b !== block) })}>Remove</button>
        </BlockEditor>
      ))}
      <button onClick={() => change({ blocks: [...blocks, newBlock(crypto.randomUUID())] })}>Add a block</button>
      <Panel id="choosing" title="Advanced: how activities are chosen" open={false}>
      <label className="line">Choose{' '}
        <select aria-label="How to choose" value={choosing} onChange={(e) => change({ choosing: e.target.value as Choosing })}>
          {CHOOSING.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      <p className="hint">{CHOOSING.find((c) => c.id === choosing)!.hint}</p>
      {choosing === 'custom' && <div className="fields">
        {WEIGHTS.map(({ key, label }) => (
          <label key={key}>{label}: {weights[key]} of {MAX_WEIGHT}
            <input type="range" aria-label={label} min={0} max={MAX_WEIGHT} value={weights[key]}
              onChange={(e) => change({ choosing, weights: { ...weights, [key]: Number(e.target.value) } })} />
          </label>
        ))}
      </div>}
      </Panel>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button className="primary" onClick={() => run(repository.saveTemplate(template))}>Save</button>
        <button onClick={onDone}>Cancel</button>
        {!isNew && <DeleteButton label="Delete session" note="Its history stays." onDelete={() => run(repository.deleteTemplate(start))} />}
      </div>
    </section>
  )
}

function BlockEditor({ number, block, activities, onChange, children }: {
  number: number; block: Block; activities: Activity[]; onChange: (block: Block) => void; children: React.ReactNode
}) {
  const { source } = block
  const instrument = useInstrument()
  const change = (part: Partial<Block>) => onChange({ ...block, ...part })
  const kind = source.type === 'activity' ? 'activity' : source.modules.length === 0 ? 'any' : 'modules'
  const choose = (activity: Activity) => change({
    source: { type: 'activity', id: activity.id, title: activity.title },
    unit: activity.module === 'song' ? block.unit : 'minutes',
  })
  const setKind = (next: string) => {
    if (next === 'any') change({ source: { type: 'modules', modules: [] } })
    else if (next === 'modules') change({ source: { type: 'modules', modules: ['technique'] } })
    else choose(activities[0]!)
  }
  const toggle = (id: SessionModule) => {
    if (source.type !== 'modules') return
    const modules = source.modules.includes(id) ? source.modules.filter((m) => m !== id) : [...source.modules, id]
    // An empty list would mean anything, so the last one stays.
    if (modules.length > 0) change({ source: { type: 'modules', modules } })
  }
  const withParts = modulesOf(block, instrument).filter((m) => partsOf(m, instrument).length > 0)
  const skipped = skippedParts(block, instrument)
  const setParts = (module: SessionModule, on: readonly string[]) => {
    const ids = partsOf(module, instrument).map((p) => p.id)
    change({ skip: [...(block.skip ?? []).filter((id) => !ids.includes(id)), ...ids.filter((id) => !on.includes(id))] })
  }
  const isSong = source.type === 'activity' && source.id.startsWith('song/')
  const mayHaveSongs = source.type === 'modules' && (source.modules.length === 0 || source.modules.includes('song'))
  const onlySongs = source.type === 'modules' && source.modules.length === 1 && source.modules[0] === 'song'
  return (
    <fieldset aria-label={`Block ${number}`}>
      <legend>Block {number}</legend>
      <div className="row spread">
        <span className="row">
          <label>Practice{' '}
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="any">anything</option><option value="modules">something from…</option><option value="activity">exactly…</option>
            </select>
          </label>
          <label>for{' '}
            <input type="number" className="amount" aria-label="Amount" min={1} max={MAX_AMOUNT} value={block.amount || ''}
              onChange={(e) => change({ amount: Number(e.target.value) })} />
          </label>
          {source.type === 'activity' && !isSong ? 'minutes' : (
            <select aria-label="Unit" value={block.unit} onChange={(e) => change({ unit: e.target.value as Block['unit'] })}>
              <option value="minutes">minutes</option><option value="activities">{isSong ? 'plays' : 'activities'}</option>
            </select>
          )}
        </span>
        <span className="row">{children}</span>
      </div>
      {source.type === 'activity' && (
        <select aria-label="Activity" className="wide" value={source.id}
          onChange={(e) => choose(activities.find((a) => a.id === e.target.value)!)}>
          {!activities.some((a) => a.id === source.id) && <option value={source.id}>{source.title} (no longer there)</option>}
          {modulesFor(instrument).map((m) => (
            <optgroup key={m.id} label={moduleTitle(m.id)}>
              {activities.filter((a) => placeOf(a.module) === m.id && (a.known || !/^(bass\|)?scale\|/.test(a.itemId)))
                .map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </optgroup>
          ))}
        </select>
      )}
      {kind === 'modules' && source.type === 'modules' && (
        <div className="row">
          {modulesFor(instrument).map((m) => (
            <label key={m.id}><input type="checkbox" checked={source.modules.includes(m.id)} onChange={() => toggle(m.id)} /> {m.title}</label>
          ))}
        </div>
      )}
      {source.type === 'modules' && (
        <div className="row">
          {!onlySongs && (
            <label>Time for each{' '}
              <select value={block.minutesEach ?? ''} onChange={(e) => change({ minutesEach: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Usual (quizzes 3 min, others 5)</option>
                {[2, 3, 5, 7, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            </label>
          )}
          {mayHaveSongs && (
            <label>Play each song{' '}
              <select value={block.songPlays} onChange={(e) => change({ songPlays: Number(e.target.value) })}>
                <option value={1}>once</option><option value={2}>twice</option><option value={3}>3 times</option>
              </select>
            </label>
          )}
          <label><input type="checkbox" checked={block.includeNew} onChange={(e) => change({ includeNew: e.target.checked })} /> Include new things</label>
        </div>
      )}
      {withParts.length > 0 && (
        <Panel id="parts" open={false} title={<>What may come up{' '}
          <span className="hint">{skipped.length === 0 ? 'everything' : skipped.length > 2 ? `${skipped.length} kinds switched off` : `all but ${skipped.map((p) => p.title).join(' and ')}`}</span></>}>
          {withParts.map((m) => (
            <Toggles key={m} title={moduleTitle(m)} options={partsOf(m, instrument).map((p) => ({ id: p.id, label: p.title }))}
              value={partsOf(m, instrument).map((p) => p.id).filter((id) => !block.skip?.includes(id))} onChange={(on) => setParts(m, on)} />
          ))}
        </Panel>
      )}
    </fieldset>
  )
}
