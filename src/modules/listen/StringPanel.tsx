import { useEffect, useState, type ReactNode } from 'react'
import type { StringListening } from '../../core/listen/stringJudge'
import type { Timing } from '../../core/technique/timingJudge'
import type { StringedId } from '../../core/theory/fretboard'
import { Panel } from '../../ui/Panel'
import { repository } from '../../ui/services'
import { summary } from '../technique/useDrumPads'

/** Whether the app gives scores from what it hears, on this device */
export function useStringScoring(wanted: boolean) {
  const [scoring, setScoring] = useState(false)
  useEffect(() => { if (wanted) void repository.localSetting('stringScoring', false).then(setScoring, console.error) }, [wanted])
  const change = (on: boolean) => {
    setScoring(on)
    repository.saveLocalSetting('stringScoring', on).catch(console.error)
  }
  return [scoring, change] as const
}

interface Props {
  instrument: StringedId
  settings: StringListening
  change: (part: Partial<StringListening>) => void
  status: ReactNode
  ready: boolean
  playing: boolean
  /** About the latest note */
  last: string
  score: Timing | undefined
  scoring: boolean
  onScoring: (on: boolean) => void
  /** What else there is to say about the playing */
  children?: ReactNode
}

/** Shows how well a guitar or bass plays along */
export function StringPanel({ instrument, settings, change, status, ready, playing, last, score, scoring, onScoring, children }: Props) {
  return (
    <Panel id="string-input" title={<>Check my playing{settings.on && <span className="hint"> on</span>}</>}>
      <label><input type="checkbox" checked={settings.on} onChange={(e) => change({ on: e.target.checked })} /> Listen to my {instrument}</label>
      {status}
      {ready && (
        <>
          <p data-testid="stroke">{last ? <strong>{last}</strong> : playing ? 'Play along.' : 'Press Play to have your notes and timing checked.'}</p>
          {score && <p data-testid="pad-score">Last time through: <strong>{summary(score)}</strong></p>}
          {children}
          <label><input type="checkbox" checked={scoring} onChange={(e) => onScoring(e.target.checked)} /> Score me automatically</label>
          <p className="hint">{scoring ? 'Each time through gets a score from your notes and timing. A score you give yourself comes first. ' : 'This is only shown, not saved, unless you let the app score you. '}
            With a microphone, use headphones. Measure the delay under <strong>Listening</strong> in Technique first, or you will always seem late.</p>
        </>
      )}
    </Panel>
  )
}
