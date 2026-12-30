import type { ReactNode } from 'react'
import { GUITAR, type Neck } from '../core/theory/fretboard'

const DOTS = [3, 5, 7, 9, 15, 17, 19, 21]

interface Props {
  neck?: Neck | undefined
  strings: readonly number[]
  frets: readonly [number, number]
  label: string
  cell: (string: number, fret: number) => ReactNode
}

/** Laid out like tab: the thinnest string at the top, low frets on the left. */
export function Fretboard({ neck = GUITAR, strings, frets: [low, high], label, cell }: Props) {
  const frets = Array.from({ length: high - low + 1 }, (_, i) => low + i)
  const rows = [...strings].sort((a, b) => a - b)
  return (
    <div className="scroll">
      <div className="fretboard" role="group" aria-label={label}
        style={{ gridTemplateColumns: `var(--names) repeat(${frets.length}, minmax(var(--fret), 1fr))` }}>
        {rows.map((string) => [
          <span key={`name${string}`} className="string-name">{neck.names[string]}</span>,
          ...frets.map((fret) => (
            <div key={`${string}/${fret}`} className={fret === 0 ? 'fret open' : 'fret'}
              style={{ '--gauge': `${(neck === GUITAR ? 1 : 2.4) + string * 0.35}px` } as React.CSSProperties}>
              {cell(string, fret)}
            </div>
          )),
        ])}
        <span className="string-name" />
        {frets.map((fret) => (
          <span key={fret} className="fret-number">
            {fret}{fret > 0 && fret % 12 === 0 ? ' ••' : DOTS.includes(fret) ? ' •' : ''}
          </span>
        ))}
      </div>
    </div>
  )
}
