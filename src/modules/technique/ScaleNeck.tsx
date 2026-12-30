import { scaleOf, scaleShape, type ScaleSpec } from '../../core/technique/scalePatterns'
import { instrumentOf } from '../../core/instrument'
import { NECKS, pitchAt } from '../../core/theory/fretboard'
import { parseDegree, parseNote, spell, pitchName, toMidi } from '../../core/theory/notes'
import { Fretboard } from '../../ui/Fretboard'

export function ScaleNeck({ spec }: { spec: ScaleSpec }) {
  const neck = NECKS[instrumentOf(spec)]
  const shape = scaleShape(spec)
  const frets = shape.map((p) => p.fret)
  const root = parseNote(spec.root)
  const degrees = scaleOf(spec.scale).degrees
  const names = new Map(spell(root, degrees).map((n, i) =>
    [(toMidi(root) + parseDegree(degrees[i]!).semitones) % 12, pitchName(n)]))
  return (
    <>
      <h3>Shape on the neck</h3>
      <Fretboard neck={neck} strings={neck.strings} frets={[Math.max(0, Math.min(...frets) - 1), Math.min(24, Math.max(...frets) + 1)]}
        label="Scale shape" cell={(string, fret) => {
          if (!shape.some((p) => p.string === string && p.fret === fret)) return null
          const pitch = pitchAt({ string, fret }, neck) % 12
          const isRoot = pitch === toMidi(root) % 12
          const name = names.get(pitch)!
          return <span className={isRoot ? 'marker' : 'marker plain'} role="img"
            aria-label={`${neck.names[string]} string, fret ${fret}: ${name}${isRoot ? ', root' : ''}`}>{name}</span>
        }} />
    </>
  )
}
