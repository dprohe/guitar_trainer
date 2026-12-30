import { useEffect, useRef, useState } from 'react'
import { describeMove, isClean, MoveFinder, moveResponse, type Moved } from '../../core/voice/move'
import { sungName } from '../../core/voice/voice'
import { errorText, repository } from '../../ui/services'
import { PitchLine, SPAN, type PitchPoint } from './PitchLine'
import type { SingProps } from './SingAnswer'
import { usePitch } from './usePitch'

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
  useEffect(() => { finder.clear(); points.current = [] }, [question, finder])
  const { ready, microphone } = usePitch((at, heard) => {
    const quiet = isQuiet()
    const midi = quiet ? heard : null
    if (!quiet) finder.clear()
    points.current = [...points.current.filter((p) => at - p.at < SPAN), { at, cents: midi === null ? null : 100 * (midi - from) }]
    const found = finder.add(at, midi)
    setView({ now: at, points: points.current, midi, quiet, progress: finder.progress, second: finder.first !== undefined, done: finder.done })
    if (!found) return
    setMoved(found)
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
