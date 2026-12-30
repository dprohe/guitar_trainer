import { groupBy } from '../../core/stats/stats'
import { GUITAR, type Neck } from '../../core/theory/fretboard'
import type { Attempt } from '../../data/db'
import { Fretboard } from '../../ui/Fretboard'

/** Accuracy at each place on the neck; the darker the cell, the more misses. */
export function MissMap({ attempts, neck = GUITAR }: { attempts: Attempt[]; neck?: Neck | undefined }) {
  const cells = new Map(groupBy(attempts, ({ dimensions: { string, fret } }) =>
    (string && fret ? `${string}/${fret}` : undefined)).map((s) => [s.key, s]))
  if (cells.size === 0) return null
  const frets = [...cells.keys()].map((k) => Number(k.split('/')[1]))
  return (
    <>
      <h3>Where you miss</h3>
      <Fretboard neck={neck} strings={neck.strings} frets={[Math.min(...frets), Math.max(...frets)]} label="Misses by position"
        cell={(string, fret) => {
          const s = cells.get(`${string}/${fret}`)
          if (!s) return null
          const accuracy = Math.round(s.accuracy * 100)
          const text = `${neck.names[string]} string, fret ${fret}: ${accuracy}% correct of ${s.count}`
          const step = Math.ceil((1 - s.accuracy) * 4)
          return <span className={`heat heat-${step}`} role="img" title={text} aria-label={text}>{accuracy}</span>
        }} />
      <p className="hint">Percent correct at each place. Darker means more misses; empty means not asked yet.</p>
    </>
  )
}
