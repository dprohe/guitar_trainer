/** One reading: when, and how many cents off the note */
export interface PitchPoint { at: number; cents: number | null }

/** Milliseconds from the left to the right edge */
export const SPAN = 5000
/** Cents from a note to the edge */
const REACH = 300
const [WIDTH, HEIGHT] = [500, 160]

interface Props {
  points: readonly PitchPoint[]
  /** The time at the right edge */
  now: number
  tolerance: number
  /** Where the notes are, in cents from the first */
  goals?: readonly number[]
  span?: number
  /** A piece of the line to point out */
  marked?: readonly [number, number] | undefined
  label?: string
}

/** The voice over the last seconds, around what is to be sung. The bands are what counts as right. */
export function PitchLine({ points, now, tolerance, goals = [0], span = SPAN, marked, label = 'Your pitch around the note' }: Props) {
  const [low, high] = [Math.min(...goals) - REACH, Math.max(...goals) + REACH]
  const y = (cents: number) => HEIGHT - 6 - ((Math.max(low, Math.min(high, cents)) - low) / (high - low)) * (HEIGHT - 12)
  const place = (p: PitchPoint) => `${(WIDTH - ((now - p.at) / span) * WIDTH).toFixed(1)},${y(p.cents!).toFixed(1)}`
  // Broken where nobody sang, and where the voice left the picture on one side and came back on the other.
  const lines: string[][] = [[]]
  let before: number | null = null
  for (const p of points) {
    if (p.cents === null || (goals.length === 1 && before !== null && Math.abs(p.cents - before) > REACH)) lines.push([])
    if (p.cents !== null) lines.at(-1)!.push(place(p))
    before = p.cents
  }
  const steps = Array.from({ length: (high - low) / 100 - 1 }, (_, i) => low + 100 * (i + 1))
  const piece = marked && points.filter((p) => p.cents !== null && p.at >= marked[0] && p.at <= marked[1])
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="pitch-line" role="img" aria-label={label}>
      {goals.map((g) => <rect key={g} x={0} width={WIDTH} y={y(g + tolerance)} height={y(g - tolerance) - y(g + tolerance)} className="goal" />)}
      {steps.map((c) => <line key={c} x1={0} x2={WIDTH} y1={y(c)} y2={y(c)} className={goals.includes(c) ? 'note' : 'step'} />)}
      {lines.filter((l) => l.length > 1).map((l, i) => <polyline key={i} points={l.join(' ')} />)}
      {piece && piece.length > 1 && <polyline className="slide" points={piece.map(place).join(' ')} />}
    </svg>
  )
}
