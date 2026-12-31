import { useCallback, useMemo, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import { canListen, judgePattern, stringHabits } from '../../core/listen/stringJudge'
import type { Habits } from '../../core/technique/drumHabits'
import { neckOf, type Pattern } from '../../core/technique/patterns'
import { stringGroups } from '../../core/technique/timingHistory'
import type { Timing } from '../../core/technique/timingJudge'
import { GUITAR } from '../../core/theory/fretboard'
import { keyName } from '../../ui/Keyboard'
import { HabitTable, inWords, LATEST } from '../technique/useDrumPads'
import { usePasses, type CheckedPass } from '../technique/usePasses'
import { useScoring } from '../technique/scoring'
import { StringPanel } from './StringPanel'
import { useListening, useStrings } from './useStrings'

/** Milliseconds until even a low note has been told from its sound */
export const THINKING = 250

/**
 * Listens to a guitar or bass while a pattern plays, and tells how close that was.
 * `onPass` hears how each time through went, at which tempo it was played, and its number.
 */
export function useStringInput(pattern: Pattern, playing: boolean, position: () => PassInfo | null, onPass: (score: Timing, tempo: number, pass: number) => void, onChecked?: (pass: CheckedPass) => void) {
  const possible = useMemo(() => !pattern.drums && !pattern.piano && !pattern.voice && canListen(pattern), [pattern])
  const instrument = neckOf(pattern) === GUITAR ? 'guitar' as const : 'bass' as const
  const { settings, change } = useListening(possible)
  const [scoring, setScoring] = useScoring('stringScoring', possible)
  const [last, setLast] = useState('')
  const [score, setScore] = useState<Timing>()
  const [found, setFound] = useState<Habits | null>(null)
  const newJudge = useCallback(() => judgePattern(pattern), [pattern])
  const judge = useMemo(() => ({ current: newJudge() }), [newJudge])
  const active = possible && settings.on

  usePasses(active && playing, judge, position, settings.delay + THINKING, () => { judge.current = newJudge() }, (pass, tempo) => {
    const result = judge.current.score(pass)
    if (result.hit === 0) return
    onChecked?.({ number: pass, tempo, bars: judge.current.byBar(pass, pattern.beatsPerBar),
      notes: judge.current.played(pass).map((p) => ({ beat: p.note.beat, late: p.late, groups: stringGroups(p.note.note) })) })
    setScore(result)
    setFound(stringHabits(Array.from({ length: Math.min(LATEST, pass) }, (_, i) => judge.current.played(pass - i)).flat()))
    if (scoring) onPass(result, tempo, pass)
  })
  const { ready, status } = useStrings(active, instrument, (note, at) => {
    const now = playing ? position() : null
    if (!now) return
    const waited = (performance.now() - at + settings.delay) / 1000
    const result = judge.current.hear(now.number, now.beat - now.lead - (waited * now.tempo) / 60, note, now.tempo)
    if (result !== null) setLast(`${keyName(Math.round(note.midi))}: ${result === 'extra' ? 'not written here' : inWords(result)}`)
  })

  return possible && (
    <StringPanel {...{ instrument, settings, change, status, ready, playing, last, score, scoring }} onScoring={setScoring}>
      {found && <HabitTable found={found} first="How" note="The app cannot hear how you pick, so this only holds if you play it as written." />}
    </StringPanel>
  )
}
