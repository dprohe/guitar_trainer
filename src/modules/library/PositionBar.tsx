import { useState } from 'react'
import { formatTime, parseTime } from '../../core/library/media'
import { useKeyboard } from '../../ui/device'
import { errorText } from '../../ui/services'

interface Props {
  now: number
  /** 0 until known */
  duration: number
  from: number | null
  to: number | null
  /** Videos have a slider of their own */
  slider: boolean
  onSeek: (time: number) => void
}

const STEPS = [-5, -1, -0.1, 0.1, 1, 5]

export function PositionBar({ now, duration, from, to, slider, onSeek }: Props) {
  /** What is being typed; undefined while the box simply shows the position */
  const [typed, setTyped] = useState<string>()
  const [error, setError] = useState('')
  const keyboard = useKeyboard()
  const percent = (time: number) => `${Math.min(100, (time / duration) * 100)}%`

  return (
    <>
      {slider && duration > 0 && (
        <div className="position">
          <input type="range" aria-label="Position" min={0} max={duration} step={0.1} value={now}
            aria-valuetext={formatTime(now, 1)} onChange={(e) => onSeek(Number(e.target.value))} />
          <div className="section" aria-hidden="true">
            <div style={{ left: percent(from ?? 0), right: `calc(100% - ${percent(to ?? duration)})` }} />
          </div>
        </div>
      )}
      <form className="row" onSubmit={(e) => {
        e.preventDefault()
        try {
          const time = parseTime(typed ?? '')
          if (time !== null) onSeek(time)
          setTyped(undefined)
          // Gives the keyboard back to the rating keys.
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        } catch (x) {
          setError(errorText(x))
        }
      }}>
        <label>Now at{' '}
          <input className="time" data-testid="now" value={typed ?? formatTime(now, 1)} disabled={duration === 0}
            onFocus={(e) => { setTyped(formatTime(now)); const box = e.target; setTimeout(() => box.select()) }}
            onChange={(e) => { setTyped(e.target.value); setError('') }}
            onBlur={() => { setTyped(undefined); setError('') }} />
        </label>
        {duration > 0 && <span>of {formatTime(duration, 1)}</span>}
        <span className="steps">{STEPS.map((s) => (
          <button key={s} type="button" disabled={duration === 0} aria-label={`${s < 0 ? 'Rewind' : 'Forward'} ${Math.abs(s)} seconds`}
            onClick={() => onSeek(now + s)}>{s < 0 ? '−' : '+'}{Math.abs(s)} s</button>
        ))}</span>
        {typed !== undefined && !error && keyboard && <span className="hint">Press Enter to go there.</span>}
        {error && <span role="alert" className="error">{error}</span>}
      </form>
    </>
  )
}
