import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { DrumKind } from '../../core/events'
import { DRUM_KINDS, inKit } from '../../core/technique/drumKey'
import { habits, type Habits } from '../../core/technique/drumHabits'
import { DrumJudge, type PassScore } from '../../core/technique/drumJudge'
import type { Timing } from '../../core/technique/timingJudge'
import { drumGroups } from '../../core/technique/timingHistory'
import { drumsOf, targetOf } from '../../core/technique/midiKit'
import type { Pattern } from '../../core/technique/patterns'
import { useKeyboard } from '../../ui/device'
import { useDrumKey } from '../../ui/drumKey'
import { midi } from '../../ui/midi'
import { Panel } from '../../ui/Panel'
import { audio, repository } from '../../ui/services'
import { DRUM_OF, PAD_KEYS } from './drumPadKeys'
import { KitStatus } from './KitStatus'
import { usePasses, type CheckedPass } from './usePasses'
import { useKit } from './useKit'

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
  const { key } = useDrumKey()
  const keyboard = useKeyboard()
  const { drums } = pattern
  const { kit, change } = useKit(!!drums)
  const [on, setOn] = useState(false)
  const [padDelay, setPadDelay] = useState(0)
  const [scoring, setScoring] = useState(false)
  const [last, setLast] = useState<{ drum: DrumKind; text: string; count: number }>()
  const [score, setScore] = useState<PassScore>()
  const [found, setFound] = useState<Habits | null>(null)
  const judge = useMemo(() => ({ current: drums && new DrumJudge(drums, pattern.bars * pattern.beatsPerBar) }), [drums, pattern])
  const listening = on || kit.on

  useEffect(() => {
    if (!drums) return
    Promise.all([repository.localSetting('drumPads', false), repository.localSetting('padDelay', 0), repository.localSetting('drumScoring', false)])
      .then(([pads, delay, auto]) => { setOn(pads); setPadDelay(delay); setScoring(auto) }, console.error)
  }, [drums])
  const sounds = on || (kit.on && kit.sound)
  useEffect(() => {
    if (sounds) void audio().prepareDrums(DRUM_KINDS.filter((d) => inKit(key, d.id)).map((d) => d.id))
  }, [sounds, key])

  usePasses(listening && playing && !!drums, pattern, position, Math.max(kit.on ? kit.delay : 0, on ? padDelay : 0), () => {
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

  const strike = useCallback((can: readonly DrumKind[], at: number, delay: number, force?: number) => {
    const now = playing ? position() : null
    let text = ''
    if (now) {
      // The screen may have been busy since the stroke, and the stroke itself takes time to get here.
      const waited = (Math.max(0, performance.now() - at) + delay) / 1000
      const result = judge.current!.strike(now.number, now.beat - now.lead - (waited * now.tempo) / 60, can, now.tempo, force)
      text = result === null ? '' : result === 'extra' ? 'not written here' : inWords(result)
    }
    setLast((l) => ({ drum: can[0]!, text, count: (l?.count ?? 0) + 1 }))
  }, [playing, position, judge])

  useEffect(() => {
    if (!drums || !kit.on) return
    return midi.onStroke((s) => {
      const can = drumsOf(targetOf(kit, s.note))
      if (can.length === 0) return
      if (kit.sound) audio().hit(can[0]!, s.velocity / 100)
      strike(can, s.at, kit.delay, s.velocity)
    })
  }, [drums, kit, strike])

  const tap = (drum: DrumKind, at: number) => {
    audio().hit(drum)
    strike([drum], at, padDelay)
  }
  /** Returns whether the key was a drum */
  const onKey = (e: KeyboardEvent) => {
    const drum = on ? DRUM_OF.get(e.code) : undefined
    if (!drum || !inKit(key, drum)) return false
    tap(drum, e.timeStamp)
    return true
  }

  const pads = DRUM_KINDS.filter((d) => drums?.hits.some((h) => h.drum === d.id))
  const forces = score ? FORCES.filter(([touch]) => score.force[touch] !== undefined) : []
  const panel = drums && (
    <Panel id="drum-pads" title={<>Check my timing{listening && <span className="hint"> on</span>}</>}>
      <KitStatus kit={kit} change={change} />
      <label><input type="checkbox" checked={on} onChange={(e) => {
        setOn(e.target.checked)
        repository.saveLocalSetting('drumPads', e.target.checked).catch(console.error)
      }} /> {keyboard ? 'Play the drums with keys, or by clicking the pads' : 'Play the drums by tapping the pads'}</label>
      {on && (
        <div className="pads">
          {pads.map((d) => (
            <button key={d.id} className={last?.drum === d.id ? `struck${last.count % 2}` : ''}
              onPointerDown={(e) => { e.preventDefault(); tap(d.id, e.timeStamp) }}
              // Only for a screen reader or the Enter key; a finger or mouse has already played it.
              onClick={(e) => { if (e.detail === 0) tap(d.id, e.timeStamp) }}>
              {d.name}{keyboard && <kbd>{PAD_KEYS[d.id]?.join(' or ')}</kbd>}
            </button>
          ))}
        </div>
      )}
      {listening && (
        <>
          <p data-testid="stroke">{last?.text ? <>{DRUM_KINDS.find((d) => d.id === last.drum)!.name}: <strong>{last.text}</strong></> : playing ? 'Play along.' : 'Press Play to have your timing checked.'}</p>
          {score && <p data-testid="pad-score">Last time through: <strong>{summary(score)}</strong></p>}
          {forces.length > 1 && <p data-testid="force">Force: {forces.map(([touch, name]) => `${name} ${score!.force[touch]}`).join(', ')}</p>}
          {found && <HabitTable found={found} first={found.groups[0]!.name.endsWith('hand') ? 'As written' : 'Drum'}
            note={found.groups[0]!.name.endsWith('hand') ? 'A kit cannot tell your hands apart, so this only holds if you use the written sticking.' : ''} />}
          <label><input type="checkbox" checked={scoring} onChange={(e) => {
            setScoring(e.target.checked)
            repository.saveLocalSetting('drumScoring', e.target.checked).catch(console.error)
          }} /> Score me automatically</label>
          <p className="hint">{scoring ? 'Each time through gets a score from your notes and timing. A score you give yourself comes first. ' : 'This is only shown, not saved, unless you let the app score you. '}
            If you are always early or late, measure the delay under <strong>Electronic kit</strong> in Technique.</p>
        </>
      )}
    </Panel>
  )
  return { panel, onKey }
}
