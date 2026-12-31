import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { Habits } from '../../core/technique/drumHabits'
import type { Pattern } from '../../core/technique/patterns'
import { handsOf, type Hand } from '../../core/technique/piano'
import { PianoJudge, pianoHabits } from '../../core/technique/pianoJudge'
import { pianoGroups } from '../../core/technique/timingHistory'
import type { Timing } from '../../core/technique/timingJudge'
import { keyName } from '../../ui/Keyboard'
import { Panel } from '../../ui/Panel'
import { repository } from '../../ui/services'
import { KitStatus } from './KitStatus'
import { HabitTable, inWords, LATEST, summary } from './useDrumPads'
import { usePasses, type CheckedPass } from './usePasses'
import { useKeyboardSettings, useKeyPresses } from './usePianoKeyboard'

/**
 * Lets a piano pattern be played on a connected keyboard, and tells how close that was.
 * `onPass` hears how each time through went, at which tempo it was played, and its number.
 */
export function usePianoInput(pattern: Pattern, playing: boolean, position: () => PassInfo | null, onPass: (score: Timing, tempo: number, pass: number) => void, onChecked?: (pass: CheckedPass) => void) {
  const { piano } = pattern
  const { settings, change } = useKeyboardSettings(!!piano)
  const [hands, setHands] = useState<Hand | 'both'>('both')
  const [scoring, setScoring] = useState(false)
  const [pressed, setPressed] = useState<ReadonlyMap<number, boolean>>(new Map())
  const [last, setLast] = useState('')
  const [score, setScore] = useState<Timing>()
  const [found, setFound] = useState<Habits | null>(null)
  const newJudge = useCallback(() => (piano ? new PianoJudge(piano, pattern.bars * pattern.beatsPerBar, hands) : undefined), [piano, pattern, hands])
  const judge = useMemo(() => ({ current: newJudge() }), [newJudge])
  const active = !!piano && settings.on
  useEffect(() => { if (piano) void repository.localSetting('pianoScoring', false).then(setScoring, console.error) }, [piano])

  // Changing hands while it plays starts the count again.
  usePasses(active && playing, judge, position, settings.delay, () => { judge.current = newJudge() }, (pass, tempo) => {
    const result = judge.current!.score(pass)
    if (result.hit === 0) return
    onChecked?.({ number: pass, tempo, bars: judge.current!.byBar(pass, pattern.beatsPerBar),
      notes: judge.current!.played(pass).map((p) => ({ beat: p.note.beat, late: p.late, groups: pianoGroups(p.note) })) })
    setScore(result)
    setFound(pianoHabits(Array.from({ length: Math.min(LATEST, pass) }, (_, i) => judge.current!.played(pass - i)).flat()))
    if (scoring) onPass(result, tempo, pass)
  })

  useKeyPresses({ ...settings, on: active }, ({ note, velocity, at }) => {
    const now = playing ? position() : null
    let result: number | 'extra' | null = null
    if (now) {
      // The screen may have been busy since the key went down, and the message itself takes time to get here.
      const waited = (Math.max(0, performance.now() - at) + settings.delay) / 1000
      result = judge.current!.press(now.number, now.beat - now.lead - (waited * now.tempo) / 60, note, now.tempo, velocity)
      if (result !== null) setLast(`${keyName(note)}: ${result === 'extra' ? 'not written here' : inWords(result)}`)
    }
    setPressed((p) => new Map(p).set(note, result === 'extra'))
  }, (note) => setPressed((p) => { const next = new Map(p); next.delete(note); return next }))

  const panel = piano && (
    <Panel id="piano-input" title={<>Check my playing{settings.on && <span className="hint"> on</span>}</>}>
      <KitStatus kit={settings} change={change} what="keyboard" />
      {settings.on && (
        <>
          {handsOf(piano).length === 2 && <label>I play{' '}
            <select value={hands} onChange={(e) => setHands(e.target.value as Hand | 'both')}>
              <option value="both">Both hands</option><option value="R">The right hand</option><option value="L">The left hand</option>
            </select>
          </label>}
          <p data-testid="stroke">{last ? <strong>{last}</strong> : playing ? 'Play along.' : 'Press Play to have your notes and timing checked.'}</p>
          {score && <p data-testid="pad-score">Last time through: <strong>{summary(score)}</strong></p>}
          {found && <HabitTable found={found} first="Hand" note="The keys cannot tell your fingers apart, so what it says about fingers only holds if you use the written ones." />}
          <label><input type="checkbox" checked={scoring} onChange={(e) => {
            setScoring(e.target.checked)
            repository.saveLocalSetting('pianoScoring', e.target.checked).catch(console.error)
          }} /> Score me automatically</label>
          <p className="hint">{scoring ? 'Each time through gets a score from your notes and timing. A score you give yourself comes first. ' : 'This is only shown, not saved, unless you let the app score you. '}
            To hear only yourself, switch off the hands under <strong>Sound and metronome</strong>. If you are always early or late, measure the delay under <strong>Keyboard</strong> in Technique.</p>
        </>
      )}
    </Panel>
  )
  return { panel, pressed: active ? pressed : NONE }
}
const NONE: ReadonlyMap<number, boolean> = new Map()
