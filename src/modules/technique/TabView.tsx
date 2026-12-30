import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import { useDrumKey } from '../../ui/drumKey'
import { barWidth, DrumBar, openings, padOf, staffHeight } from './DrumStaff'
import { PianoBar, pianoBarWidth, pianoLayout, pianoPad } from './GrandStaff'
import { neckOf, type Pattern, type TabNote } from '../../core/technique/patterns'

const LINE = 16
const PLAIN_TOP = 26
/** Extra room for chord names */
const NAMES = 18
const heightOf = (pattern: Pattern) => topOf(pattern) + (neckOf(pattern).strings.length - 1) * LINE + 30
const topOf = (pattern: Pattern) => PLAIN_TOP + (pattern.chords ? NAMES : 0)
const PAD = 14

interface Props {
  pattern: Pattern
  /** What is being heard now; null when stopped */
  position: () => PassInfo | null
}

/** The whole pattern as tab, or on a staff for drums and piano, with a line that follows the sound. */
export function TabView({ pattern, position }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const cursor = useRef<HTMLDivElement>(null)
  const { key } = useDrumKey()
  const { drums, piano } = pattern
  /** Decides which bars begin a line */
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current?.clientWidth ?? 0)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const starts = useMemo(() => (drums || piano ? openings(pattern.bars, width, (opening) =>
    (piano ? pianoBarWidth(pattern, piano, opening) : barWidth(drums!, pattern.beatsPerBar, opening))) : []), [drums, piano, pattern, width])

  useEffect(() => {
    let frame = 0
    let shownBar = -1
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const line = cursor.current
      const bars = box.current?.querySelectorAll<HTMLElement>('.bar-tab')
      if (!line || !bars) return
      const now = position()
      const beat = now ? now.beat - now.lead : -1
      const index = Math.floor(beat / pattern.beatsPerBar)
      const bar = beat < 0 ? undefined : bars[index]
      line.hidden = !bar
      if (!bar) { shownBar = -1; return }
      const opening = starts[index]
      const pad = !opening ? PAD : piano ? pianoPad(pattern, piano, opening) : padOf(opening)
      const share = beat / pattern.beatsPerBar - index
      line.style.transform = `translate(${bar.offsetLeft + pad + share * (bar.offsetWidth - pad)}px, ${bar.offsetTop}px)`
      if (index !== shownBar) bar.scrollIntoView({ block: 'nearest' })
      shownBar = index
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [pattern, piano, position, starts])

  return (
    <div className="tab" ref={box}>
      {Array.from({ length: pattern.bars }, (_, bar) => (
        <div key={bar} className="bar-tab">{piano
          ? <PianoBar pattern={pattern} part={piano} bar={bar} opening={starts[bar]} />
          : drums
          ? <DrumBar part={drums} drumKey={key} start={bar * pattern.beatsPerBar} beats={pattern.beatsPerBar} opening={starts[bar]} />
          : <Bar pattern={pattern} bar={bar} />}</div>
      ))}
      <div className="cursor" ref={cursor} style={{ height: piano ? pianoLayout(pattern, piano).height : drums ? staffHeight(drums, key) : heightOf(pattern) }} hidden />
    </div>
  )
}

const Bar = memo(function Bar({ pattern, bar }: { pattern: Pattern; bar: number }) {
  const { beatsPerBar } = pattern
  const { strings } = neckOf(pattern)
  const start = bar * beatsPerBar
  const top = topOf(pattern)
  const height = heightOf(pattern)
  const notes = pattern.notes.filter((n) => n.beat >= start - 1e-9 && n.beat < start + beatsPerBar - 1e-9)
  // Notes that ring on are longer than the time to the next one.
  const gaps = pattern.notes.slice(1).map((n, i) => n.beat - pattern.notes[i]!.beat).filter((gap) => gap > 1e-6)
  const smallest = Math.min(1, ...pattern.notes.map((n) => n.duration), ...gaps)
  /** The fingers that play at the same time are written together, above the first of their notes. */
  const fingersAt = (n: TabNote, i: number) => (notes[i - 1]?.beat === n.beat ? undefined
    : notes.filter((o) => o.beat === n.beat).map((o) => o.finger ?? '').join(''))
  const width = PAD + Math.max(120, (beatsPerBar / smallest) * 24)
  const x = (beat: number) => PAD + ((beat - start) / beatsPerBar) * (width - PAD)
  const y = (string: number) => top + (string - 1) * LINE
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
      {strings.map((s) => <line key={s} x1={0} x2={width} y1={y(s)} y2={y(s)} className="axis" />)}
      {[0.5, width - 0.5].map((at) => <line key={at} x1={at} x2={at} y1={y(1)} y2={y(strings.length)} className="axis" />)}
      {notes.map((n, i) => {
        const text = n.muted ? '×' : String(n.fret)
        const fingers = fingersAt(n, i)
        return (
          <g key={`${n.string}/${n.beat}`}>
            <rect x={x(n.beat) - 4 * text.length - 1} y={y(n.string) - 7} width={8 * text.length + 2} height={14} className="gap" />
            <text x={x(n.beat)} y={y(n.string) + 4.5} textAnchor="middle" className="fret-text">{text}</text>
            {fingers && <text x={x(n.beat)} y={top - 12} textAnchor="middle" className="finger">{fingers}</text>}
            {n.slur
              ? <text x={x(n.beat)} y={top - 12} textAnchor="middle">{n.slur}</text>
              : n.stroke && <path d={n.stroke === 'down' ? 'M-4 5V-3H4V5' : 'M-4 -4L0 5L4 -4'}
                  transform={`translate(${x(n.beat)} ${top - 16})`} className="stroke" />}
          </g>
        )
      })}
      {pattern.chords?.filter((c) => c.beat >= start && c.beat < start + beatsPerBar).map((c) => (
        <text key={`chord${c.beat}`} x={x(c.beat) - 5} y={14} className="chord-name">{c.name}</text>
      ))}
      {Array.from({ length: beatsPerBar }, (_, b) => (
        <text key={b} x={x(start + b)} y={height - 8} textAnchor="middle">{b + 1}</text>
      ))}
    </svg>
  )
})
