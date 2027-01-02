import { barre, shapeName, shapePositions, shapeSymbol, shapeText, type ChordShape } from '../../core/theory/chordShapes'

const GAP = 14
const LEFT = 14
const TOP = 18
const ROW = 17
const ROWS = 5
const x = (string: number) => LEFT + (6 - string) * GAP

/** The usual upright chord diagram, low E on the left. */
export function ChordBox({ shape, caption = shapeSymbol(shape) }: { shape: ChordShape; caption?: string }) {
  const spots = shapePositions(shape)
  const highest = Math.max(...spots.map((p) => p.fret))
  const first = highest <= ROWS ? 1 : Math.min(...spots.filter((p) => p.fret > 0).map((p) => p.fret))
  const y = (fret: number) => TOP + (fret - first + 0.5) * ROW
  const held = barre(shape)
  const bottom = TOP + ROWS * ROW
  return (
    <figure>
      <svg viewBox={`0 0 ${LEFT + 5 * GAP + 24} ${bottom + 4}`} role="img" aria-label={`${shapeName(shape)}: ${shapeText(shape)}`}>
        {[1, 2, 3, 4, 5, 6].map((s) => <line key={s} x1={x(s)} x2={x(s)} y1={TOP} y2={bottom} className="axis" />)}
        {Array.from({ length: ROWS + 1 }, (_, i) => (
          <line key={i} x1={x(6)} x2={x(1)} y1={TOP + i * ROW} y2={TOP + i * ROW} className={i === 0 && first === 1 ? 'nut' : 'axis'} />
        ))}
        {first > 1 && <text x={x(1) + 8} y={y(first) + 4}>{first}</text>}
        {held && <line x1={x(held.from)} x2={x(held.to)} y1={y(held.fret)} y2={y(held.fret)} className="chord-barre" />}
        {shape.frets.map((fret, i) => (fret === null || fret === 0
          ? <text key={i} x={x(6 - i)} y={12} textAnchor="middle" className="chord-end">{fret === null ? '×' : '○'}</text>
          : <circle key={i} cx={x(6 - i)} cy={y(fret)} r={5} className="chord-dot" />))}
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  )
}

/** Each different chord once, in the order it is first played. */
export function ChordBoxes({ shapes }: { shapes: readonly ChordShape[] }) {
  const unique = shapes.filter((s, i) => shapes.findIndex((o) => o.id === s.id) === i)
  return <div className="chords">{unique.map((s) => <ChordBox key={s.id} shape={s} />)}</div>
}
