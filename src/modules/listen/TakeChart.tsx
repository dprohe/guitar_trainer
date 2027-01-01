import { useMemo } from 'react'
import type { HeardNote } from '../../core/listen/noteFinder'
import type { Comparison, TestTake, Verdict } from '../../core/listen/testTake'
import { keyName } from '../../ui/Keyboard'

/** About how many seconds are in one row */
const USUAL_ROW = 7
const WIDTH = 720
const HEIGHT = 108
const [WANTED, MIDDLE, HEARD] = [14, 54, 100]
const TALL = 26
const PER_ROW = 360

const short = (midi: number) => keyName(Math.round(midi)).replace(/-?\d+$/, '')
const WORDS: Record<Verdict, string> = { right: 'heard', twice: 'counted twice', extra: 'should not be there', faint: 'faint, does not count' }

/** The sound of a recording, with the notes that were to be played above it and those that were heard below it */
export function TakeChart({ take, heard, result }: { take: TestTake; heard: readonly HeardNote[]; result: Comparison | undefined }) {
  const seconds = take.sound.length / take.rate
  const rows = Math.max(1, Math.round(seconds / USUAL_ROW))
  const length = seconds / rows
  const shapes = useMemo(() => {
    const size = Math.floor((length * take.rate) / PER_ROW)
    const peaks = Array.from({ length: rows * PER_ROW }, (_, i) => take.sound.subarray(i * size, (i + 1) * size).reduce((most, v) => Math.max(most, Math.abs(v)), 0))
    const most = Math.max(0.001, ...peaks)
    return Array.from({ length: rows }, (_, row) => peaks.slice(row * PER_ROW, (row + 1) * PER_ROW)
      .map((p, i) => `M${i * (WIDTH / PER_ROW)} ${(MIDDLE - (TALL * p) / most).toFixed(1)}V${(MIDDLE + 0.5 + (TALL * p) / most).toFixed(1)}`).join(''))
  }, [take, rows, length])
  const delay = result?.delay ?? 0
  const within = (row: number, at: number) => at >= row * length && at < (row + 1) * length
  const x = (row: number, at: number) => ((at - row * length) / length) * WIDTH
  return (
    <figure className="take-chart" data-testid="take-chart">
      <div className="rows">{shapes.map((shape, row) => (
        <svg key={row} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Recording, part ${row + 1} of ${rows}`}>
          <path d={shape} className="sound" />
          {take.wanted?.map((w, i) => ({ ...w, i, at: w.at + delay })).filter((w) => within(row, w.at)).map((w) => (
            <text key={w.i} x={x(row, w.at)} y={WANTED} className={result?.hit[w.i] ? 'right' : 'wrong'}>{result?.hit[w.i] ? '' : '✗'}{short(w.midi)}</text>
          ))}
          {heard.map((h, i) => ({ ...h, verdict: result?.verdicts[i] ?? (h.unsure ? 'faint' as const : 'right' as const) })).filter((h) => within(row, h.at)).map((h) => (
            <g key={h.at} className={h.verdict === 'right' ? 'right' : h.verdict === 'faint' ? 'faint' : 'wrong'}>
              <title>{keyName(Math.round(h.midi))}: {WORDS[h.verdict]}</title>
              <line x1={x(row, h.at)} x2={x(row, h.at)} y1={MIDDLE - TALL} y2={HEARD - 14} />
              <text x={x(row, h.at)} y={HEARD}>{h.verdict === 'twice' ? '2×' : h.verdict === 'extra' ? '+' : ''}{h.verdict === 'faint' ? '·' : short(h.midi)}</text>
            </g>
          ))}
        </svg>
      ))}</div>
      <figcaption className="hint">{result ? 'Above: what should be played, with ✗ if it was missed. Below: what was heard, with 2× if counted twice and + if it should not be there.' : 'Below the sound: the notes that were heard.'} A dot is too
        faint to count.</figcaption>
    </figure>
  )
}
