import { useCallback, useEffect, useRef, useState } from 'react'
import type { Capture } from '../../audio/recorder'
import { listeningGain } from '../../core/recording/take'
import { recorder } from '../../ui/services'

interface OwnTake { sound: AudioBuffer; gain: number; /** The moment that was marked, in seconds */ marked: number }
interface Playing { context: AudioContext; from: number; timer: ReturnType<typeof setInterval> }

/** Keeps the last thing that was sung, only until the next question, so that singers can hear themselves. */
export function useOwnTake(onError: (e: unknown) => void) {
  const capture = useRef<Capture | undefined>(undefined)
  const running = useRef<Playing | undefined>(undefined)
  /** Counts up when a recording is thrown away, so that one that is still being finished is not shown */
  const turn = useRef(0)
  const [take, setTake] = useState<OwnTake>()
  /** The moment that is heard, in seconds after the marked one */
  const [now, setNow] = useState<number>()

  const stop = useCallback(() => {
    if (!running.current) return
    clearInterval(running.current.timer)
    void running.current.context.close()
    running.current = undefined
    setNow(undefined)
  }, [])
  const drop = useCallback(() => {
    turn.current++
    stop()
    // The input would stay open otherwise.
    capture.current?.finish().catch(console.error)
    capture.current = undefined
    setTake(undefined)
  }, [stop])
  useEffect(() => drop, [drop])

  const begin = useCallback((tempo: number) => {
    drop()
    capture.current = recorder.begin(tempo)
  }, [drop])
  /** Ends the recording. `when` is the moment to remember, as told by performance.now(). */
  const finish = useCallback((when: number, tempo: number) => {
    const own = capture.current
    const mine = turn.current
    capture.current = undefined
    if (!own) return
    recorder.mark(tempo, when)
    own.finish().then(async ({ blob, marks, peaks }) => {
      const sound = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(await blob.arrayBuffer())
      if (turn.current === mine) setTake({ sound, gain: listeningGain(peaks), marked: marks.at(-1)!.at })
    }).catch(onError)
  }, [onError])

  /** Plays from this many seconds after the marked moment. */
  const play = (at: number) => {
    if (!take) return
    stop()
    const context = new AudioContext()
    const source = new AudioBufferSourceNode(context, { buffer: take.sound })
    source.connect(new GainNode(context, { gain: take.gain })).connect(context.destination)
    const from = Math.max(0, take.marked + at)
    const begun = context.currentTime
    source.start(0, from)
    source.onended = () => { if (running.current?.context === context) stop() }
    const look = () => setNow(from + context.currentTime - begun - take.marked)
    running.current = { context, from, timer: setInterval(look, 40) }
    look()
  }
  return { ready: take !== undefined, now, begin, finish, drop, play, stop, isPlaying: () => running.current !== undefined }
}
type Own = ReturnType<typeof useOwnTake>

export const HearYourself = ({ own, from }: { own: Own; from: number }) => own.ready && (
  <button onClick={() => (own.now === undefined ? own.play(from) : own.stop())}>{own.now === undefined ? 'Hear yourself' : 'Stop'}</button>
)
