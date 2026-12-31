import { useCallback, useEffect, useRef, useState } from 'react'
import { describeMove, isClean, MoveFinder, moveResponse, type Moved } from '../../core/voice/move'
import { sungName } from '../../core/voice/voice'
import { errorText, repository } from '../../ui/services'
import { PitchLine, SPAN, type PitchPoint } from './PitchLine'
import type { SingProps } from './SingAnswer'
import { HearYourself, useOwnTake } from './useOwnTake'
import { usePitch } from './usePitch'

/** Recordings want one, but there is no beat here. */
const TEMPO = 60
/** Milliseconds shown around a move */
const [BEFORE, AFTER] = [500, 700]

/** Listens for one note and then another, and shows how the voice got from one to the other. */
export function MoveAnswer({ question, sing, answered, isQuiet, onSung, onError }: SingProps) {
  const { target, tolerance } = sing
  const [from, limit] = [sing.from!, sing.move!]
  const goals = [0, 100 * (target - from)]
  const [finder] = useState(() => new MoveFinder())
  const points = useRef<PitchPoint[]>([])
  const [view, setView] = useState<{ now: number; points: PitchPoint[]; midi: number | null; quiet: boolean; progress: number; second: boolean; done: boolean }>()
  const [moved, setMoved] = useState<Moved>()
  const [live, setLive] = useState(true)
  useEffect(() => { void repository.localSetting('showPitch', true).then(setLive, console.error) }, [])
  const reportError = useCallback((e: unknown) => onError(errorText(e)), [onError])
  const recorded = useOwnTake(reportError)
  const { drop } = recorded
  const recording = useRef(false)
  useEffect(() => { finder.clear(); points.current = []; recording.current = false; drop() }, [question, finder, drop])
  const { ready, microphone } = usePitch((at, heard) => {
    const appQuiet = isQuiet()
    if (!appQuiet) recorded.stop()
    // The microphone would hear the recording.
    const quiet = appQuiet && !recorded.isPlaying()
    if (!appQuiet) recording.current = false
    else if (!recording.current && !answered) {
      recording.current = true
      recorded.begin(TEMPO)
    }
    const midi = quiet ? heard : null
    if (!quiet) finder.clear()
    points.current = [...points.current.filter((p) => at - p.at < SPAN), { at, cents: midi === null ? null : 100 * (midi - from) }]
    const found = finder.add(at, midi)
    setView({ now: at, points: points.current, midi, quiet, progress: finder.progress, second: finder.first !== undefined, done: finder.done })
    if (!found) return
    setMoved(found)
    // Only the first time is recorded, and it no longer belongs to what is shown after another.
    if (!answered) recorded.finish(found.left, TEMPO)
    else drop()
    if (!answered) onSung(moveResponse(found, from, target, limit))
  }, true)
  const clean = moved && isClean(moved.travel, moved.short, limit)
  return (
    <div className="sing">
      {microphone}
      {ready && view && (
        <>
          {(live || answered) && <PitchLine points={view.points} now={view.now} tolerance={tolerance} goals={goals} label="Your pitch around both notes" />}
          <p data-testid="sing-status">
            {!view.quiet ? 'Listen…' : answered && (view.midi === null || view.done) ? 'Sing them again if you like; it is not counted.'
              : !view.second ? (view.midi === null ? 'Now sing the first note.' : 'Hold it…') : view.progress > 0 ? 'Hold it…' : 'Now go to the second note.'}
            {answered && view.midi !== null && <strong> {sungName(view.midi)}</strong>}
          </p>
          {!answered && <progress aria-label="Held" max={1} value={view.progress} />}
        </>
      )}
      {answered && moved && (
        <>
          <h3>Your move</h3>
          <PitchLine points={moved.line.map((p) => ({ at: p.at, cents: p.midi === null ? null : 100 * (p.midi - from) })).filter((p) => p.at >= moved.left - BEFORE && p.at <= moved.reached + AFTER)}
            now={moved.reached + AFTER} span={moved.reached - moved.left + BEFORE + AFTER} tolerance={tolerance} goals={goals}
            marked={clean ? undefined : [moved.left, moved.reached]} label="How you moved from the first note to the second" />
          <div className="row"><HearYourself own={recorded} from={-1} /></div>
          <ul data-testid="sung">{describeMove(moved, from, target, limit).map((line) => <li key={line}>{line}</li>)}</ul>
        </>
      )}
      <label><input type="checkbox" checked={live} onChange={(e) => {
        setLive(e.target.checked)
        repository.saveLocalSetting('showPitch', e.target.checked).catch((error: unknown) => onError(errorText(error)))
      }} /> Show my pitch before I have answered</label>
    </div>
  )
}
