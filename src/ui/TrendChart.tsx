import { useState } from 'react'
import type { Summary } from '../core/stats/stats'

const W = 640
const H = 180
const LEFT = 44
const RIGHT = 50
const TOP = 12
const BOTTOM = 28

/** Daily accuracy. Days are spaced by date, so gaps in practice stay visible. */
export function TrendChart({ points }: { points: Summary[] }) {
  const [hover, setHover] = useState<number>()
  const time = (key: string) => new Date(`${key}T12:00:00`).getTime()
  const first = time(points[0]!.key)
  const span = time(points.at(-1)!.key) - first
  const x = (key: string) =>
    LEFT + (span === 0 ? 0.5 : (time(key) - first) / span) * (W - LEFT - RIGHT)
  const y = (accuracy: number) => TOP + (1 - accuracy) * (H - TOP - BOTTOM)
  const last = points.at(-1)!
  const active = hover === undefined ? undefined : points[hover]
  const text = (p: Summary) => `${p.key}: ${Math.round(p.accuracy * 100)}% of ${p.count}`

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const at = ((e.clientX - box.left) / box.width) * W
    let nearest = 0
    points.forEach((p, i) => {
      if (Math.abs(x(p.key) - at) < Math.abs(x(points[nearest]!.key) - at)) nearest = i
    })
    setHover(nearest)
  }

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Accuracy by day. Latest: ${text(last)}`}
        onPointerMove={onMove} onPointerLeave={() => setHover(undefined)}>
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis' : 'gridline'} />
            <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{v * 100}%</text>
          </g>
        ))}
        {active && <line x1={x(active.key)} x2={x(active.key)} y1={TOP} y2={H - BOTTOM} className="axis" />}
        <polyline className="series" points={points.map((p) => `${x(p.key)},${y(p.accuracy)}`).join(' ')} />
        {points.map((p, i) => (
          (points.length <= 31 || i === hover || p === last) &&
            <circle key={p.key} cx={x(p.key)} cy={y(p.accuracy)} r={i === hover ? 6 : 4.5} className="dot" />
        ))}
        <text x={x(last.key) + 10} y={y(last.accuracy) + 4}>{Math.round(last.accuracy * 100)}%</text>
        <text x={x(points[0]!.key)} y={H - 8} textAnchor={span === 0 ? 'middle' : 'start'}>{points[0]!.key}</text>
        {span > 0 && <text x={W - RIGHT} y={H - 8} textAnchor="end">{last.key}</text>}
      </svg>
      <figcaption>{active ? text(active) : 'Point at the chart for details'}</figcaption>
    </figure>
  )
}
