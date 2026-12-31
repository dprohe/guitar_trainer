import { useState } from 'react'

const W = 640
const H = 180
const LEFT = 44
const RIGHT = 50
const TOP = 12
const BOTTOM = 28

export interface TrendPoint {
  /** YYYY-MM-DD */
  day: string
  value: number
  detail: string
}

interface Props {
  name: string
  /** Top of the scale */
  max: number
  /** Bottom of the scale, 0 unless it is given */
  min?: number
  format: (value: number) => string
  points: TrendPoint[]
}

/** One value per day. Days are spaced by date, so gaps in practice stay visible. */
export function TrendChart({ name, max, min = 0, format, points }: Props) {
  const [hover, setHover] = useState<number>()
  const time = (day: string) => new Date(`${day}T12:00:00`).getTime()
  const first = points[0]!
  const last = points.at(-1)!
  const span = time(last.day) - time(first.day)
  const x = (day: string) =>
    LEFT + (span === 0 ? 0.5 : (time(day) - time(first.day)) / span) * (W - LEFT - RIGHT)
  const y = (value: number) => TOP + (1 - (value - min) / (max - min)) * (H - TOP - BOTTOM)
  const active = hover === undefined ? undefined : points[hover]
  const text = (p: TrendPoint) => `${p.day}: ${p.detail}`

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const at = ((e.clientX - box.left) / box.width) * W
    let nearest = 0
    points.forEach((p, i) => {
      if (Math.abs(x(p.day) - at) < Math.abs(x(points[nearest]!.day) - at)) nearest = i
    })
    setHover(nearest)
  }

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}. Latest: ${text(last)}`}
        onPointerMove={onMove} onPointerLeave={() => setHover(undefined)}>
        {[min, (min + max) / 2, max].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis' : 'gridline'} />
            <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{format(v)}</text>
          </g>
        ))}
        {active && <line x1={x(active.day)} x2={x(active.day)} y1={TOP} y2={H - BOTTOM} className="axis" />}
        <polyline className="series" points={points.map((p) => `${x(p.day)},${y(p.value)}`).join(' ')} />
        {points.map((p, i) => (
          (points.length <= 31 || i === hover || p === last) &&
            <circle key={p.day} cx={x(p.day)} cy={y(p.value)} r={i === hover ? 6 : 4.5} className="dot" />
        ))}
        <text x={x(last.day) + 10} y={y(last.value) - 6}>{format(last.value)}</text>
        <text x={x(first.day)} y={H - 8} textAnchor={span === 0 ? 'middle' : 'start'}>{first.day}</text>
        {span > 0 && <text x={W - RIGHT} y={H - 8} textAnchor="end">{last.day}</text>}
      </svg>
      <figcaption>{active ? text(active) : 'Point at the chart for details'}</figcaption>
    </figure>
  )
}
