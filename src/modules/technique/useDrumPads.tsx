import { useMemo, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { DrumKind } from '../../core/events'
import { DRUM_KINDS } from '../../core/technique/drumKey'
import { habits, type Habits } from '../../core/technique/drumHabits'
import { DrumJudge, type PassScore } from '../../core/technique/drumJudge'
import type { Timing } from '../../core/technique/timingJudge'
import { drumGroups } from '../../core/technique/timingHistory'
import type { Pattern } from '../../core/technique/patterns'
import { Panel } from '../../ui/Panel'
import { ScoringChoice, useScoring } from './scoring'
import { useDrumInput, type OnStrike } from './useDrumInput'
import { usePasses, type CheckedPass } from './usePasses'

/** Within this many milliseconds a stroke counts as on time */
const ON_TIME = 20

export const inWords = (ms: number) => (Math.abs(ms) <= ON_TIME ? 'on time' : `${Math.abs(Math.round(ms))} ms ${ms < 0 ? 'early' : 'late'}`)
export const summary = ({ hit, total, extra, average, spread }: Timing) => [
  `${hit} of ${total} notes`, ...(extra > 0 ? [`${extra} extra`] : []),
  ...(average !== null ? [`on average ${Math.abs(average) < 1 ? 'exactly on time' : `${Math.abs(Math.round(average))} ms ${average < 0 ? 'early' : 'late'}`}`, `steady to ±${Math.round(spread!)} ms`] : []),
].join(' · ')
/** Habits are looked for in the latest times through, so that they change as the playing does. */
export const LATEST = 8
const FORCES = [['accent', 'accents'], ['normal', 'other notes'], ['ghost', 'ghost notes']] as const

export function HabitTable({ found, first, note }: { found: Habits; first: string; note: string }) {
  return (
    <div data-testid="habits">
      <h4>What stands out</h4>
      {found.findings.length > 0 ? <ul>{found.findings.map((f) => <li key={f}>{f}</li>)}</ul> : <p>Nothing yet: no clear differences.</p>}
      <table>
        <thead><tr><th>{first}</th><th>Timing</th><th>Steady to</th>{found.groups.some((g) => g.force !== null) && <th>Force</th>}</tr></thead>
        <tbody>{found.groups.map((g) => (
          <tr key={g.name}><td>{g.name}</td><td>{inWords(g.average)}</td><td>±{Math.round(g.spread)} ms</td>{g.force !== null && <td>{g.force}</td>}</tr>
        ))}</tbody>
      </table>
      <p className="hint">From the last {LATEST} times through at most. {note}</p>
    </div>
  )
}

/**
 * Lets a drum pattern be played on an electronic kit, with keys or by tapping, and tells how close that was.
 * `onPass` hears how each time through went, at which tempo it was played, and its number.
 */
export function useDrumPads(pattern: Pattern, playing: boolean, position: () => PassInfo | null, onPass: (score: PassScore, tempo: number, pass: number) => void, onChecked?: (pass: CheckedPass) => void) {
  const { drums } = pattern
  const [scoring, setScoring] = useScoring('drumScoring', !!drums)
  const [last, setLast] = useState<{ drum: DrumKind; text: string }>()
  const [score, setScore] = useState<PassScore>()
  const [found, setFound] = useState<Habits | null>(null)
  const judge = useMemo(() => ({ current: drums && new DrumJudge(drums, pattern.bars * pattern.beatsPerBar) }), [drums, pattern])
  const strike: OnStrike = (can, at, delay, force) => {
    const now = playing ? position() : null
    let text = ''
    if (now) {
      // The screen may have been busy since the stroke, and the stroke itself takes time to get here.
      const waited = (Math.max(0, performance.now() - at) + delay) / 1000
      const result = judge.current!.strike(now.number, now.beat - now.lead - (waited * now.tempo) / 60, can, now.tempo, force)
      text = result === null ? '' : result === 'extra' ? 'not written here' : inWords(result)
    }
    setLast({ drum: can[0]!, text })
  }
  const { controls, onKey, listening, delay: inputDelay } = useDrumInput(!!drums, (d) => !!drums?.hits.some((h) => h.drum === d), strike)

  usePasses(listening && playing && !!drums, pattern, position, inputDelay, () => {
    judge.current = new DrumJudge(drums!, pattern.bars * pattern.beatsPerBar)
  }, (pass, tempo) => {
    const result = judge.current!.score(pass)
    if (result.hit === 0) return
    onChecked?.({ number: pass, tempo, bars: judge.current!.byBar(pass, pattern.beatsPerBar),
      notes: judge.current!.played(pass).map((p) => ({ beat: p.hit.beat, late: p.late, groups: drumGroups(p.hit) })) })
    setScore(result)
    setFound(habits(Array.from({ length: Math.min(LATEST, pass) }, (_, i) => judge.current!.played(pass - i)).flat()))
    if (scoring) onPass(result, tempo, pass)
  })

  const forces = score ? FORCES.filter(([touch]) => score.force[touch] !== undefined) : []
  const panel = drums && (
    <Panel id="drum-pads" title={<>Check my timing{listening && <span className="hint"> on</span>}</>}>
      {controls}
      {listening && (
        <>
          <p data-testid="stroke">{last?.text ? <>{DRUM_KINDS.find((d) => d.id === last.drum)!.name}: <strong>{last.text}</strong></> : playing ? 'Play along.' : 'Press Play to have your timing checked.'}</p>
          {score && <p data-testid="pad-score">Last time through: <strong>{summary(score)}</strong></p>}
          {forces.length > 1 && <p data-testid="force">Force: {forces.map(([touch, name]) => `${name} ${score!.force[touch]}`).join(', ')}</p>}
          {found && <HabitTable found={found} first={found.groups[0]!.name.endsWith('hand') ? 'As written' : 'Drum'}
            note={found.groups[0]!.name.endsWith('hand') ? 'A kit cannot tell your hands apart, so this only holds if you use the written sticking.' : ''} />}
          <ScoringChoice on={scoring} onChange={setScoring} />
          <p className="hint">If you are always early or late, measure the delay under <strong>Electronic kit</strong> in Technique.</p>
        </>
      )}
    </Panel>
  )
  return { panel, onKey }
}
