import { useEffect, useRef, useState } from 'react'
import { responseFor } from '../../core/quiz/singing'
import type { Question } from '../../core/quiz/types'
import { centsOff, describeHeld, HoldFinder, sungName, type Held } from '../../core/voice/voice'
import { errorText, repository } from '../../ui/services'
import { PitchLine, SPAN, type PitchPoint } from './PitchLine'
import { usePitch } from './usePitch'

interface Props {
  question: Question
  sing: NonNullable<Question['sing']>
  answered: boolean
  /** Whether the app itself makes no sound, so that it does not hear its own note */
  isQuiet: () => boolean
  onSung: (response: string[]) => void
  onError: (text: string) => void
}

/** Listens until a note is held, and shows how close it is. After the answer it goes on, to try again without counting. */
export function SingAnswer({ question, sing, answered, isQuiet, onSung, onError }: Props) {
  const { target, tolerance, anyOctave } = sing
  const [finder] = useState(() => new HoldFinder())
  const points = useRef<PitchPoint[]>([])
  const [view, setView] = useState<{ now: number; points: PitchPoint[]; midi: number | null; quiet: boolean; progress: number }>()
  const [held, setHeld] = useState<Held>()
  const [live, setLive] = useState(true)
  useEffect(() => { void repository.localSetting('showPitch', true).then(setLive, console.error) }, [])
  useEffect(() => { finder.clear(); points.current = [] }, [question, finder])
  const { ready, microphone } = usePitch((at, heard) => {
    const quiet = isQuiet()
    const midi = quiet ? heard : null
    if (!quiet) finder.clear()
    points.current = [...points.current.filter((p) => at - p.at < SPAN), { at, cents: midi === null ? null : centsOff(midi, target, anyOctave) }]
    const found = finder.add(at, midi)
    setView({ now: at, points: points.current, midi, quiet, progress: finder.progress })
    if (!found) return
    setHeld(found)
    if (!answered) onSung([responseFor(found.midi, sing)])
  })
  const shown = live || answered
  const cents = view?.midi == null ? null : centsOff(view.midi, target, anyOctave)
  return (
    <div className="sing">
      {microphone}
      {ready && view && (
        <>
          {shown && <PitchLine points={view.points} now={view.now} tolerance={tolerance} />}
          <p data-testid="sing-status">
            {!view.quiet ? 'Listen…' : view.midi === null ? (answered ? 'Sing it again if you like; it is not counted.' : 'Now sing.')
              : shown ? <><strong>{answered ? `${sungName(view.midi)}: ` : ''}{Math.round(cents!) > 0 ? '+' : ''}{Math.round(cents!)} cents</strong></> : 'I hear you. Hold it…'}
          </p>
          {!answered && <progress aria-label="Held" max={1} value={view.progress} />}
        </>
      )}
      {answered && held && <ul data-testid="sung">{describeHeld(held, target, anyOctave).map((line) => <li key={line}>{line}</li>)}</ul>}
      <label><input type="checkbox" checked={live} onChange={(e) => {
        setLive(e.target.checked)
        repository.saveLocalSetting('showPitch', e.target.checked).catch((error: unknown) => onError(errorText(error)))
      }} /> Show my pitch before I have answered</label>
    </div>
  )
}
