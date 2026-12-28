interface Props {
  value: number
  unit: 'BPM' | '%'
  /** The caller keeps the value within its limits */
  onChange: (value: number) => void
}

const withUnit = (value: number, unit: Props['unit']) => (unit === '%' ? `${value}%` : `${value} ${unit}`)

/** Small steps next to the number, large ones outside. */
export function TempoButtons({ value, unit, onChange }: Props) {
  const button = (step: number, sign: string) => {
    const name = `${step < 0 ? 'Slower' : 'Faster'} by ${withUnit(Math.abs(step), unit)}`
    return <button type="button" aria-label={name} title={name} onClick={() => onChange(value + step)}>{sign}</button>
  }
  return (
    <>
      {button(-5, '−−')}
      {button(-1, '−')}
      <strong className="tempo" data-testid="tempo">{withUnit(value, unit)}</strong>
      {button(1, '+')}
      {button(5, '++')}
    </>
  )
}
