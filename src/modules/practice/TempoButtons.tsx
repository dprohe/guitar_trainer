import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useKeyboard } from '../../ui/device'
import { isTyping, LARGE_STEP, TempoKeys, type KeyBindings } from './keys'

interface Props {
  value: number
  unit: 'BPM' | '%'
  /** The caller keeps the value within its limits */
  onChange: (value: number) => void
  /** Keys that give a score, which do not change the tempo */
  scores?: KeyBindings
}

const withUnit = (value: number, unit: Props['unit']) => (unit === '%' ? `${value}%` : `${value} ${unit}`)

/** Small steps next to the number, large ones outside. The keys + and - do the same, pressed once or twice. */
export function TempoButtons({ value, unit, onChange, scores }: Props) {
  const [keys] = useState(() => new TempoKeys())
  const keyboard = useKeyboard()
  // While music plays this is drawn many times a second. Listening anew each time would lose keys pressed at that moment.
  const latest = useRef({ value, onChange, scores })
  useLayoutEffect(() => { latest.current = { value, onChange, scores } })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || isTyping(e.target)) return
      const step = keys.press(e, latest.current.scores)
      if (step === 0) return
      e.preventDefault()
      latest.current.onChange(latest.current.value + step)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keys])

  const button = (step: number, sign: string) => {
    const name = `${step < 0 ? 'Slower' : 'Faster'} by ${withUnit(Math.abs(step), unit)}`
    const key = `${step < 0 ? '-' : '+'}${Math.abs(step) === LARGE_STEP ? ' twice' : ''}`
    return <button type="button" aria-label={name} title={keyboard ? `${name} (${key})` : name} onClick={() => onChange(value + step)}>{sign}</button>
  }
  return (
    <>
      {button(-LARGE_STEP, '−−')}
      {button(-1, '−')}
      <strong className="tempo" data-testid="tempo">{withUnit(value, unit)}</strong>
      {button(1, '+')}
      {button(LARGE_STEP, '++')}
    </>
  )
}
