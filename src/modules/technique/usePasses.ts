import { useEffect, useRef } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { TimedNote } from '../../core/technique/timingHistory'
import type { BarTiming } from '../../core/technique/timingJudge'

/** A time through that was checked. Beats are counted from its start. */
export interface CheckedPass { number: number; tempo: number; bars: BarTiming[]; notes: (TimedNote & { beat: number })[] }

/** Seconds that the last note may come late before a time through is judged */
const PATIENCE = 0.15

/**
 * Tells when each time through can be judged, with its number and the tempo it was played at. `delay` is how many
 * milliseconds strokes take to arrive. `onStart` is called for each new start, which counts from the first repeat again.
 */
export function usePasses(active: boolean, part: unknown, position: () => PassInfo | null, delay: number, onStart: () => void, onPass: (pass: number, tempo: number) => void) {
  const latest = useRef({ delay, onStart, onPass })
  useEffect(() => { latest.current = { delay, onStart, onPass } })
  useEffect(() => {
    if (!active) return
    latest.current.onStart()
    const tempos = new Map<number, number>()
    let shown = 0
    const timer = setInterval(() => {
      const now = position()
      if (!now) return
      tempos.set(now.number, now.tempo)
      if (now.number - 1 <= shown || (now.beat * 60) / now.tempo < PATIENCE + Math.max(0, latest.current.delay) / 1000) return
      shown = now.number - 1
      latest.current.onPass(shown, tempos.get(shown) ?? 0)
    }, 50)
    return () => clearInterval(timer)
  }, [active, part, position])
}
