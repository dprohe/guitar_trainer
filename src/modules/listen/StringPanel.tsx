import type { ReactNode } from 'react'
import type { StringListening } from '../../core/listen/stringJudge'
import type { Timing } from '../../core/technique/timingJudge'
import type { StringedId } from '../../core/theory/fretboard'
import { Panel } from '../../ui/Panel'
import { ScoringChoice } from '../technique/scoring'
import { summary } from '../technique/useDrumPads'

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
          <ScoringChoice on={scoring} onChange={onScoring} />
          <p className="hint">With a microphone, use headphones. Measure the delay under <strong>Listening</strong> in Technique first, or you will always seem late.</p>
        </>
      )}
    </Panel>
  )
}
