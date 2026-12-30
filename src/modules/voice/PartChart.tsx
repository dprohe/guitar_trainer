import { beatsOf, type NoteResult, type PartReading, type SungPart } from '../../core/voice/part'
import { centsOff, sungName } from '../../core/voice/voice'

const [WIDTH, HEIGHT] = [640, 240]
/** Room for the names of the chords */
const TOP = 26

interface Props {
  part: SungPart
  readings: readonly PartReading[]
  /** Where the music is now, in beats from the first note */
  beat?: number | undefined
  results?: readonly NoteResult[] | undefined
  showVoice: boolean
}

/** Both parts from left to right, with the voice drawn over them */
export function PartChart({ part, readings, beat, results, showVoice }: Props) {
  const total = beatsOf(part.own)
  const all = [...part.melody, ...part.own].map((n) => n.midi)
  const [low, high] = [Math.min(...all) - 2, Math.max(...all) + 2]
  const x = (b: number) => (b / total) * WIDTH
  const y = (midi: number) => HEIGHT - ((Math.max(low, Math.min(high, midi)) - low) / (high - low)) * (HEIGHT - TOP)
  const tall = Math.max(6, ((2 * part.tolerance) / 100 / (high - low)) * (HEIGHT - TOP))
  const lines: string[][] = [[]]
  let last: number | null = null
  for (const r of readings) {
    const note = part.own.find((n) => r.beat >= n.beat && r.beat < n.beat + n.duration)
    // In another octave it is drawn where it belongs.
    const midi = r.midi === null ? null : note && part.anyOctave ? note.midi + centsOff(r.midi, note.midi, true) / 100 : r.midi
    if (midi === null || (last !== null && Math.abs(midi - last) > 9)) lines.push([])
    if (midi !== null && r.beat >= 0 && r.beat <= total) lines.at(-1)!.push(`${x(r.beat).toFixed(1)},${y(midi).toFixed(1)}`)
    last = midi
  }
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="pitch-line part" role="img" aria-label={`Your part: ${part.own.map((n) => sungName(n.midi)).join(' ')}`}>
      {part.chords.map((c) => <text key={c.beat} x={x(c.beat) + 4} y={18}>{c.name}</text>)}
      {part.melody.map((n, i) => <rect key={i} x={x(n.beat) + 1} width={x(n.duration) - 2} y={y(n.midi) - 3} height={6} rx={3} className="melody" />)}
      {part.own.map((n, i) => (
        <rect key={i} x={x(n.beat) + 1} width={x(n.duration) - 2} y={y(n.midi) - tall / 2} height={tall} rx={3}
          className={!results?.[i] ? 'goal' : results[i].right ? 'goal right' : 'goal wrong'} />
      ))}
      {showVoice && lines.filter((l) => l.length > 1).map((l, i) => <polyline key={i} points={l.join(' ')} />)}
      {beat !== undefined && beat >= 0 && beat <= total && <line x1={x(beat)} x2={x(beat)} y1={0} y2={HEIGHT} className="note" />}
    </svg>
  )
}
