import type { ReactNode } from 'react'
import type { TempoCoach } from '../../core/technique/coach'
import { useKeepAwake, useNarrow } from '../../ui/device'
import { Shortcut } from '../../ui/Shortcut'
import type { KeyBindings } from './keys'
import { Scores } from './RatingRow'
import { TempoButtons } from './TempoButtons'

interface Props {
  playing: boolean
  /** "Pause" where playing goes on from the same place */
  stopName: 'Pause' | 'Stop'
  disabled?: boolean
  onToggle: () => void
  onRestart?: () => void
  tempo: { value: number; unit: 'BPM' | '%'; min: number; max: number; onChange: (value: number) => void }
  /** Position, tempo or messages */
  info: ReactNode
  record: { on: boolean; busy: boolean; onToggle: () => void }
  rating: { keys: KeyBindings; disabled: boolean; pending: number | null; coach: TempoCoach; onRate: (score: number) => void }
}

/** Play and tempo. On a small screen these stay within reach at the bottom, together with the scores. */
export function PlayerControls({ playing, stopName, disabled = false, onToggle, onRestart, tempo, info, record, rating }: Props) {
  const narrow = useNarrow()
  useKeepAwake(playing)
  const main = (
    <>
      <button className="primary play" disabled={disabled} onClick={onToggle}>
        {playing ? stopName : 'Play'}<Shortcut k="Space" />
      </button>
      {onRestart && (
        <button disabled={disabled} aria-label="From the start" title="From the start" onClick={onRestart}>
          {narrow ? '⏮\uFE0E' : 'From the start'}
        </button>
      )}
      <button className="record" aria-pressed={record.on} disabled={record.busy || playing} aria-label="Record"
        title={record.on ? 'Your playing is recorded from the next Play' : 'Record your playing'} onClick={record.onToggle}>
        <span className="record-dot" aria-hidden="true" />{narrow ? '' : record.on && playing ? 'Recording' : 'Record'}
      </button>
      <TempoButtons value={tempo.value} unit={tempo.unit} onChange={tempo.onChange} scores={rating.keys} />
    </>
  )
  if (narrow) {
    return (
      <div className="dock" role="group" aria-label="Playing controls">
        <div className="dock-info">{info}</div>
        <div className="dock-row">{main}</div>
        <Scores {...rating} />
      </div>
    )
  }
  return (
    <div className="row">
      {main}
      <input type="range" aria-label={tempo.unit === '%' ? 'Speed' : 'Tempo'} min={tempo.min} max={tempo.max} value={tempo.value}
        onChange={(e) => tempo.onChange(Number(e.target.value))} />
      {info}
    </div>
  )
}
