import type { TempoCoach } from '../../core/technique/coach'
import { useKeyboard, useNarrow } from '../../ui/device'
import { keyName, SCORES, type KeyBindings } from './keys'

interface ScoresProps {
  keys: KeyBindings
  disabled: boolean
  /** A score that is still being held and can be changed */
  pending: number | null
  onRate: (score: number) => void
}

export function Scores({ keys, disabled, pending, onRate }: ScoresProps) {
  const keyboard = useKeyboard()
  return (
    <div className="scores">
      {SCORES.map((s) => (
        <button key={s} disabled={disabled} aria-pressed={pending === s} aria-label={`Score ${s}`} onClick={() => onRate(s)}>
          {s}{keyboard && <kbd>{Object.keys(keys).filter((c) => keys[c] === s).slice(0, 1).map(keyName)}</kbd>}
        </button>
      ))}
    </div>
  )
}

interface Props extends ScoresProps {
  recent: readonly { score: number }[]
  coach: TempoCoach
}

export function RatingRow({ recent, coach, ...scores }: Props) {
  const { auto, upStreak, downStreak } = coach
  // Small screens have the scores next to the play button.
  const narrow = useNarrow()
  return (
    <>
      <h3>How did it go?</h3>
      {!narrow && <Scores {...scores} />}
      <p className="hint">
        1 is poor, 10 is perfect. {scores.pending !== null
          ? 'Saved when this time through ends. Choose another score to change it.'
          : 'Rate any time through you like; the others are not counted.'}
      </p>
      {recent.length > 0 && (
        <p data-testid="recent">This session: {recent.map((r) => r.score).join(', ')}
          {auto.enabled && upStreak > 0 && ` · ${upStreak} of ${auto.up.streak} towards speeding up`}
          {auto.enabled && downStreak > 0 && ` · ${downStreak} of ${auto.down.streak} towards slowing down`}
        </p>
      )}
    </>
  )
}
