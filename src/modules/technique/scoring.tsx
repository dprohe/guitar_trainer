import { useEffect, useState } from 'react'
import { repository } from '../../ui/services'

/** Whether the app gives scores from what it hears, on this device */
export function useScoring(key: 'stringScoring' | 'drumScoring' | 'pianoScoring', wanted: boolean) {
  const [scoring, setScoring] = useState(false)
  useEffect(() => { if (wanted) void repository.localSetting(key, false).then(setScoring, console.error) }, [key, wanted])
  const change = (on: boolean) => {
    setScoring(on)
    repository.saveLocalSetting(key, on).catch(console.error)
  }
  return [scoring, change] as const
}

export function ScoringChoice({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <>
      <label><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> Score me automatically</label>
      <p className="hint">{on ? 'Each time through gets a score from your notes and timing. A score you give yourself comes first.' : 'No score is saved from this unless you tick the box.'}</p>
    </>
  )
}
