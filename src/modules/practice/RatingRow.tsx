import type { TempoCoach } from '../../core/technique/coach'
import { keyName, SCORES, type KeyBindings } from './keys'

interface Props {
  keys: KeyBindings
  disabled: boolean
  /** A score that is still being held and can be changed */
  pending: number | null
  recent: readonly { score: number }[]
  coach: TempoCoach
  onRate: (score: number) => void
}

export function RatingRow({ keys, disabled, pending, recent, coach, onRate }: Props) {
  const { auto, upStreak, downStreak } = coach
  return (
    <>
      <h3>How did it go?</h3>
      <div className="scores">
        {SCORES.map((s) => (
          <button key={s} disabled={disabled} aria-pressed={pending === s} aria-label={`Score ${s}`} onClick={() => onRate(s)}>
            {s}<kbd>{Object.keys(keys).filter((c) => keys[c] === s).slice(0, 1).map(keyName)}</kbd>
          </button>
        ))}
      </div>
      <p className="hint">
        1 is poor, 10 is perfect. {pending !== null
          ? 'Saved when this time through ends. Press another key to change it.'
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
