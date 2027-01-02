import { GUITAR, type Neck } from '../../core/theory/fretboard'
import { intervalPlaces, type IntervalPlace, type IntervalType } from '../../core/theory/intervals'

const GAP = 22
const SIDE = 14
const TOP = 20
const ROW = 22
const ROWS = 6
const WAYS = ['Same string', 'One string up', 'Two strings up']

/** An upright diagram like those of chords. It has no fret numbers, because it can be moved along the neck. */
function IntervalBox({ interval, place: { over, shift, from }, neck }: { interval: IntervalType; place: IntervalPlace; neck: Neck }) {
  const strings = neck.strings
  const lower = from[0]!
  const x = (string: number) => SIDE + (strings[0]! - string) * GAP
  const first = Math.floor((ROWS - 1 - Math.abs(shift)) / 2) + Math.max(0, -shift)
  const y = (row: number) => TOP + (row + 0.5) * ROW
  const bottom = TOP + ROWS * ROW
  const names = from.map((s) => neck.names[s]!)
  const start = over === 0 ? 'any string' : `from ${names.slice(0, -1).join(', ')}${names.length > 1 ? ' or ' : ''}${names.at(-1)!}`
  const frets = shift === 0 ? 'same fret' : `${Math.abs(shift)} ${Math.abs(shift) === 1 ? 'fret' : 'frets'} ${shift > 0 ? 'higher' : 'lower'}`
  const dot = (string: number, row: number, text: string, look: string) => (
    <g className={`interval-dot ${look}`}>
      <circle cx={x(string)} cy={y(row)} r={10} />
      <text x={x(string)} y={y(row) + 3.5} textAnchor="middle">{text}</text>
    </g>
  )
  return (
    <figure>
      <svg viewBox={`0 0 ${2 * SIDE + (strings.length - 1) * GAP} ${bottom + 2}`} role="img"
        aria-label={`${interval.name}, ${WAYS[over]!.toLowerCase()}, ${start}: ${frets}`}>
        {strings.map((s) => (
          <g key={s}>
            <text x={x(s)} y={13} textAnchor="middle">{neck.names[s]!.at(-1)}</text>
            <line x1={x(s)} x2={x(s)} y1={TOP} y2={bottom} className="axis" />
          </g>
        ))}
        {Array.from({ length: ROWS + 1 }, (_, i) => (
          <line key={i} x1={x(strings[0]!)} x2={x(strings.at(-1)!)} y1={TOP + i * ROW} y2={TOP + i * ROW} className="axis" />
        ))}
        {dot(lower, first, 'R', 'root')}
        {dot(lower - over, first + shift, interval.id, 'plain')}
      </svg>
      <figcaption>{WAYS[over]}<small>{start}</small><small>{frets}</small></figcaption>
    </figure>
  )
}

/** The places of the higher note, one diagram for each way the strings are tuned. */
export function IntervalBoxes({ interval, neck }: { interval: IntervalType; neck: Neck }) {
  return (
    <>
      <h3>On the neck</h3>
      <div className="chords intervals">
        {intervalPlaces(interval.semitones, neck).map((p) => (
          <IntervalBox key={`${p.over}/${p.shift}`} interval={interval} place={p} neck={neck} />
        ))}
      </div>
      <p className="hint">R is the lower note, and the shape can be moved along the neck.{neck === GUITAR
        && ' The B string is tuned one fret closer to the G string than the others are to their neighbors, so the higher note moves up a fret when you cross it.'}</p>
    </>
  )
}
