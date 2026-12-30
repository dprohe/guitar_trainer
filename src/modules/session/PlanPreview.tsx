import { useBack } from '../../ui/back'
import { useState } from 'react'
import { instrumentOf } from '../../core/instrument'
import { moduleTitle, type Activity } from '../../core/session/activities'
import { buildPlan, shuffleSteps, swapStep, type Step } from '../../core/session/plan'
import { totalSeconds } from '../../core/session/record'
import { describeBlock, type SessionTemplate } from '../../core/session/template'
import { minutes } from './load'

interface Props {
  template: SessionTemplate
  activities: Activity[]
  onStart: (steps: Step[]) => void
  onBack: () => void
}

export function PlanPreview({ template: initial, activities, onStart, onBack }: Props) {
  const [template, setTemplate] = useState(initial)
  const [plan, setPlan] = useState(() => buildPlan(initial, activities, Date.now(), Math.random))
  const [message, setMessage] = useState('')
  useBack(onBack)
  const { steps, problems } = plan
  const change = (next: Step[]) => { setPlan({ steps: next, problems }); setMessage('') }

  const swap = (index: number) => {
    const next = swapStep(steps, index, template, activities, Date.now(), Math.random)
    if (next) change(next)
    else setMessage('There is nothing else to choose from for that part.')
  }
  const includeNew = (blockId: string) => {
    // Only for today; the saved session stays as it is.
    const next = { ...template, blocks: template.blocks.map((b) => (b.id === blockId ? { ...b, includeNew: true } : b)) }
    setTemplate(next)
    const block = next.blocks.find((b) => b.id === blockId)!
    const filled = buildPlan({ ...next, blocks: [block] }, activities.filter((a) => !steps.some((s) => s.activity.id === a.id)), Date.now(), Math.random)
    const order = next.blocks.map((b) => b.id)
    setPlan({
      steps: [...steps, ...filled.steps].sort((a, b) => order.indexOf(a.blockId) - order.indexOf(b.blockId)),
      problems: problems.filter((p) => p.blockId !== blockId),
    })
  }

  return (
    <section>
      <div className="row spread">
        <h2>{template.name}</h2>
        <span data-testid="total">About {minutes(totalSeconds(steps))}</span>
      </div>
      {problems.map((p) => {
        const block = template.blocks.find((b) => b.id === p.blockId)!
        return (
          <p key={p.blockId} role="alert">
            <strong>{describeBlock(block, instrumentOf(template))}</strong> has nothing to choose from yet.{' '}
            {p.newWouldHelp
              ? <button onClick={() => includeNew(p.blockId)}>Include new things</button>
              : block.source.type === 'activity' ? 'It is no longer there.' : 'Add something there first.'}
          </p>
        )
      })}
      {steps.length > 0 && (
        <div className="scroll"><table>
          <thead><tr><th>Activity</th><th>Why</th><th className="num">Time</th><th></th></tr></thead>
          <tbody>
            {steps.map((s, i) => (
              <tr key={s.id} data-testid="step">
                <td>{s.activity.title}<div className="hint">{moduleTitle(s.activity.module)}</div></td>
                <td>{s.reason}</td>
                <td className="num">{s.plays === null ? minutes(s.seconds) : `${s.plays === 1 ? '1 play' : `${s.plays} plays`}, about ${minutes(s.seconds)}`}</td>
                <td><span className="row end">
                  <button aria-label={`Lock ${s.activity.title}`} aria-pressed={s.locked} onClick={() => change(steps.with(i, { ...s, locked: !s.locked }))}>
                    {s.locked ? 'Locked' : 'Lock'}</button>
                  <button aria-label={`Swap ${s.activity.title}`} disabled={s.locked} onClick={() => swap(i)}>Swap</button>
                  <button aria-label={`Remove ${s.activity.title}`} onClick={() => change(steps.filter((x) => x !== s))}>Remove</button>
                </span></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      <div className="row">
        <button className="primary" disabled={steps.length === 0} onClick={() => onStart(steps)}>Start session</button>
        <button disabled={steps.every((s) => s.locked)}
          onClick={() => change(shuffleSteps(steps, template, activities, Date.now(), Math.random))}>Shuffle the unlocked ones</button>
        <button onClick={onBack}>Back</button>
        <span role="status">{message}</span>
      </div>
    </section>
  )
}
