/** One reading: when, and how many cents off the note */
export interface PitchPoint { at: number; cents: number | null }

/** Milliseconds from the left to the right edge */
export const SPAN = 5000
/** Cents from the middle to the top */
const REACH = 300
const [WIDTH, HEIGHT] = [500, 160]
const y = (cents: number) => HEIGHT / 2 - (Math.max(-REACH, Math.min(REACH, cents)) / REACH) * (HEIGHT / 2 - 6)

/** The voice over the last seconds, around the note to sing. The band is what counts as right. */
export function PitchLine({ points, now, tolerance }: { points: readonly PitchPoint[]; now: number; tolerance: number }) {
  // Broken where nobody sang, and where the voice left the picture on one side and came back on the other.
  const lines: string[][] = [[]]
  let before: number | null = null
  for (const p of points) {
    if (p.cents === null || (before !== null && Math.abs(p.cents - before) > REACH)) lines.push([])
    if (p.cents !== null) lines.at(-1)!.push(`${(WIDTH - ((now - p.at) / SPAN) * WIDTH).toFixed(1)},${y(p.cents).toFixed(1)}`)
    before = p.cents
  }
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="pitch-line" role="img" aria-label="Your pitch around the note">
      <rect x={0} width={WIDTH} y={y(tolerance)} height={y(-tolerance) - y(tolerance)} className="goal" />
      {[-200, -100, 0, 100, 200].map((c) => <line key={c} x1={0} x2={WIDTH} y1={y(c)} y2={y(c)} className={c === 0 ? 'note' : 'step'} />)}
      {lines.filter((l) => l.length > 1).map((l, i) => <polyline key={i} points={l.join(' ')} />)}
    </svg>
  )
}
