import { useEffect, useRef } from 'react'

/** How a practice session steers the activity it has opened. */
export interface SessionControl {
  paused: boolean
  /** Time is up: stop at the end of this question or repeat */
  due: boolean
  /** Stop right away */
  cut: boolean
  /** Stop after this many plays, whatever the time; null if the time decides */
  plays: number | null
  /** Call when the user starts playing */
  onPlay: () => void
  /** Call when the activity has stopped because it was due. Extra calls do no harm. */
  onDone: () => void
}

/** For activities that are played and stopped. Returns the latest session for use in callbacks. */
export function useSession(session: SessionControl | undefined, playing: boolean, stop: () => void) {
  const live = useRef(session)
  useEffect(() => { live.current = session }, [session])
  useEffect(() => {
    if (!session) return
    if (playing && (session.paused || session.cut)) stop()
    else if (!playing && (session.due || session.cut)) session.onDone()
  }, [session, playing, stop])
  return live
}
