import type { AutoTempo, TempoRule } from '../../core/technique/coach'
import { Panel } from '../../ui/Panel'
import { SCORES } from './keys'

interface Props {
  value: AutoTempo
  onChange: (value: AutoTempo) => void
  /** What the tempo is measured in */
  unit?: string
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

export function AutoTempoSettings({ value, onChange, unit = 'BPM' }: Props) {
  const select = (rule: 'up' | 'down', field: keyof TempoRule, label: string, options: number[]) => (
    <select aria-label={label} value={value[rule][field]}
      onChange={(e) => onChange({ ...value, [rule]: { ...value[rule], [field]: Number(e.target.value) } })}>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  )
  // The two score ranges must not meet, or one score would count both ways.
  const above = SCORES.filter((s) => s > value.down.score)
  const below = SCORES.filter((s) => s < value.up.score)
  return (
    <Panel id="auto" title={`Automatic ${unit === '%' ? 'speed' : 'tempo'}: ${value.enabled ? 'on' : 'off'}`}>
        <label><input type="checkbox" checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })} /> Change the tempo automatically</label>
      {value.enabled ? (
        <>
          <p className="line">Speed up by {select('up', 'step', 'Speed up by', range(20))} {unit}{' '}
            after {select('up', 'streak', 'High scores in a row', range(20))} scores in a row
            of {select('up', 'score', 'High score', above)} or more.</p>
          <p className="line">Slow down by {select('down', 'step', 'Slow down by', range(20))} {unit}{' '}
            after {select('down', 'streak', 'Low scores in a row', range(20))} scores in a row
            of {select('down', 'score', 'Low score', below)} or less.</p>
        </>
      ) : <p className="hint">The tempo only changes when you change it.</p>}
    </Panel>
  )
}
