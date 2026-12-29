import { useEffect, useState } from 'react'
import type { AudioInput } from '../../audio/recorder'
import { recorder } from '../../ui/services'

interface Props {
  label: string
  inputs: readonly AudioInput[]
  input: AudioInput | undefined
  disabled?: boolean
  onChange: (input: AudioInput) => void
}

/** Shows nothing if there is nothing to choose. */
export function InputPicker({ label, inputs, input, disabled = false, onChange }: Props) {
  const selected = inputs.find((i) => i.id === input?.id) ?? inputs.find((i) => i.label === input?.label)
  if (inputs.length < 2) return null
  return (
    <label>{label}{' '}
      <select value={selected?.id ?? ''} disabled={disabled} onChange={(e) => {
        const next = inputs.find((i) => i.id === e.target.value)
        if (next) onChange(next)
      }}>
        {!selected && <option value="">Choose an input</option>}
        {inputs.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
      </select>
    </label>
  )
}

export function Level() {
  const [level, setLevel] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setLevel(recorder.level()), 100)
    return () => clearInterval(timer)
  }, [])
  // Quiet sounds would hardly show on an even scale.
  const shown = Math.max(0, 1 + Math.log10(Math.max(level, 1e-3)) / 2.5)
  return (
    <span className="row level-row">Level
      <span className="level" role="meter" aria-label="Input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
        <span style={{ width: `${shown * 100}%` }} /></span>
      {level > 0.98 && <span className="error">Too loud</span>}
    </span>
  )
}
