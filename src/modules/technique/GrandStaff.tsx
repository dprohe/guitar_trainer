import { memo } from 'react'
import { beamGroups, engraveHand, handsOf, signature, stepOf, type Figure, type Hand, type PianoPart } from '../../core/technique/piano'
import type { Pattern } from '../../core/technique/patterns'
import type { Question } from '../../core/quiz/types'
import type { Opening } from './DrumStaff'

/** Half the distance between two lines */
const STEP = 5
/** Symbols of the Bravura font */
const HEAD: Record<Figure['value'], string> = { 1: '\uE0A2', 2: '\uE0A3', 4: '\uE0A4', 8: '\uE0A4', 16: '\uE0A4' }
const REST: Record<Figure['value'], string> = { 1: '\uE4E3', 2: '\uE4E4', 4: '\uE4E5', 8: '\uE4E6', 16: '\uE4E7' }
const FLAG: Partial<Record<Figure['value'], [up: string, down: string]>> = { 8: ['\uE240', '\uE241'], 16: ['\uE242', '\uE243'] }
const ACCIDENTAL: Record<number, string> = { [-2]: '\uE264', [-1]: '\uE260', 0: '\uE261', 1: '\uE262', 2: '\uE263' }
/** Width of these symbols, and how far they reach above and below their note, counted in STEPs */
const SIGN_SIZE: Record<number, { width: number; above: number; below: number }> = {
  [-2]: { width: 16.5, above: 3.5, below: 1.4 }, [-1]: { width: 9, above: 3.5, below: 1.4 }, 0: { width: 7, above: 2.7, below: 2.7 },
  1: { width: 10, above: 2.8, below: 2.8 }, 2: { width: 10, above: 1, below: 1 },
}
const BRACE = '\uE000'
/** The note on the top line, the clef and its line, and where the first sharp and flat of a key go */
const STAFF: Record<Hand, { top: number; clef: string; clefLine: number; shift: number }> = {
  R: { top: 38, clef: '\uE050', clefLine: 6, shift: 0 }, L: { top: 26, clef: '\uE062', clefLine: 2, shift: 2 },
}
const SHARP_LINES = [0, 3, -1, 2, 5, 1, 4]
const FLAT_LINES = [4, 1, 5, 2, 6, 3, 7]
/** From the middle of a note to its stem */
const SIDE = 5.6
/** Shortest stem, counted in STEPs */
const STEM = 6.5
const ROW = 12
const DIGITS = 0xe080

/** Room before the first note of a bar */
export const pianoPad = (pattern: Pattern, part: PianoPart, opening: Opening) =>
  (opening === 'none' ? 26 : 62 + Math.abs(part.fifths) * 9 + (opening === 'time' ? 26 : 0)) + Math.max(0, pianoLayout(pattern, part).marks - 20)
/** Room for the shortest note, and for sharps and flats in front of a chord */
const beatWidthOf = (pattern: Pattern, part: PianoPart) =>
  Math.max(46, pianoLayout(pattern, part).marks + 18, ...part.notes.map((n) => (n.duration < 1 ? Math.min(27 / n.duration, 108) : 0)))
export const pianoBarWidth = (pattern: Pattern, part: PianoPart, opening: Opening) =>
  pianoPad(pattern, part, opening) + pattern.beatsPerBar * beatWidthOf(pattern, part)

/** How far a chord reaches to the left, with its sharps and flats and a note that had to move aside */
function markWidth(n: Stemmed): number {
  const aside = !n.up && shifted(n.lines, n.up).includes(true)
  const { signs, width } = placeSigns(n.figure.notes.map((note) => note.accidental), n.lines)
  if (signs.length === 0) return aside ? 30 : 0
  return headRoom(n.figure) + width + (aside ? 11 : 0)
}

/** From the middle of a note to the end of its ledger lines */
const ledger = (f: Figure) => (f.value === 1 ? 14 : 10)
/** From the middle of a note to the first sharp or flat */
const headRoom = (f: Figure) => ledger(f) + 1

/**
 * Puts the sharps and flats of a chord in columns, so that they do not touch: the top one next to the notes,
 * then the bottom one, and so on inwards. `right` is how far the right side of a sign is from the first column.
 */
export function placeSigns(accidentals: readonly (number | undefined)[], lines: readonly number[]) {
  const left = accidentals.flatMap((sign, note) => (sign === undefined ? [] : [{ note, sign, line: lines[note]! }])).sort((a, b) => a.line - b.line)
  type Sign = (typeof left)[number]
  const touch = (a: Sign, b: Sign) => {
    const [upper, lower] = a.line < b.line ? [a, b] : [b, a]
    return lower.line - upper.line < SIGN_SIZE[upper.sign]!.below + SIGN_SIZE[lower.sign]!.above
  }
  const columns: Sign[][] = []
  for (let top = true; left.length > 0; top = !top) {
    const next = (top ? left.shift() : left.pop())!
    const free = columns.find((c) => !c.some((other) => touch(other, next)))
    if (free) free.push(next)
    else columns.push([next])
  }
  let width = 0
  const signs = columns.flatMap((column, i) => {
    const right = width + (i > 0 ? 2 : 0)
    width = right + Math.max(...column.map((s) => SIGN_SIZE[s.sign]!.width))
    return column.map(({ note, sign }) => ({ note, sign, right }))
  })
  return { signs, width }
}

interface Stemmed { figure: Figure; lines: number[]; up: boolean; end: number }
interface Beam { notes: Stemmed[]; up: boolean; at: number }
interface Bar { rests: Figure[]; notes: Stemmed[]; beams: Beam[] }

/** Decides where stems point and end. Notes on a beam share both. Lines are counted from the top one, two for each space. */
export function drawHand(part: PianoPart, hand: Hand, bar: number, beatsPerBar: number): Bar {
  const figures = engraveHand(part, hand, bar, beatsPerBar)
  const lineOf = (f: Figure) => f.notes.map((n) => STAFF[hand].top - stepOf(n.note))
  const stem = (group: readonly Figure[]) => {
    const lines = group.flatMap(lineOf)
    const [high, low] = [Math.min(...lines), Math.max(...lines)]
    // Away from the note that is farthest from the middle line
    const up = low - 4 > 4 - high
    return { up, end: up ? Math.min(high - STEM, 4) : Math.max(low + STEM, 4) }
  }
  const beams: Beam[] = []
  const notes: Stemmed[] = []
  const groups = beamGroups(figures, beatsPerBar)
  for (const group of groups) {
    const { up, end } = stem(group)
    const own = group.map((figure) => ({ figure, lines: lineOf(figure), up, end }))
    notes.push(...own)
    beams.push({ notes: own, up, at: end })
  }
  const beamed = new Set(groups.flat())
  for (const figure of figures) if (figure.notes.length > 0 && !beamed.has(figure)) notes.push({ figure, lines: lineOf(figure), ...stem([figure]) })
  return { rests: figures.filter((f) => f.notes.length === 0), notes, beams }
}

interface Layout { hands: Hand[]; tops: Partial<Record<Hand, number>>; rows: Partial<Record<Hand, number>>; height: number; marks: number; bars: Partial<Record<Hand, Bar[]>> }
const layouts = new WeakMap<PianoPart, Layout>()
/** Vertical sizes, the same for every bar of a part */
export function pianoLayout(pattern: Pattern, part: PianoPart): Layout {
  const known = layouts.get(part)
  if (known) return known
  const hands = handsOf(part)
  const bars: Layout['bars'] = {}
  const reach = (hand: Hand) => {
    const own = bars[hand] = Array.from({ length: pattern.bars }, (_, b) => drawHand(part, hand, b, pattern.beatsPerBar))
    const all = own.flatMap((b) => b.notes)
    const triplets = own.some((b) => b.notes.some((n) => n.figure.triplet)) ? 4.5 : 0
    // The treble clef sticks out above and below.
    return {
      high: Math.min(hand === 'R' ? -4 : -1, ...all.flatMap((n) => [...n.lines.map((l) => l - 2), n.up ? n.end - triplets : 0])),
      low: Math.max(hand === 'R' ? 12 : 9, ...all.flatMap((n) => [...n.lines.map((l) => l + 2), n.up ? 0 : n.end + triplets])),
      fingers: Math.max(1, ...all.map((n) => n.lines.length)),
    }
  }
  const [right, left] = [hands.includes('R') ? reach('R') : undefined, hands.includes('L') ? reach('L') : undefined]
  const tops: Layout['tops'] = {}
  const rows: Layout['rows'] = {}
  let y = pattern.chords ? 20 : 4
  if (right) {
    rows.R = y + right.fingers * ROW
    tops.R = rows.R + 4 - right.high * STEP
    y = tops.R + right.low * STEP
  }
  if (left) {
    tops.L = right ? Math.max(tops.R! + 14 * STEP, y - left.high * STEP + 4) : y + 4 - left.high * STEP
    rows.L = tops.L + left.low * STEP + ROW
    y = rows.L + (left.fingers - 1) * ROW
  }
  const layout = { hands, tops, rows, height: y + 24, bars, marks: Math.max(0, ...Object.values(bars).flat().flatMap((b) => b.notes.map(markWidth))) }
  layouts.set(part, layout)
  return layout
}

/** One bar on a treble and a bass staff, or on one of them if only one hand plays. Fingers are above the right hand and below the left. */
export const PianoBar = memo(function PianoBar({ pattern, part, bar, opening = 'clef' }: { pattern: Pattern; part: PianoPart; bar: number; opening?: Opening | undefined }) {
  const { beatsPerBar } = pattern
  const { hands, tops, rows, height, bars, marks } = pianoLayout(pattern, part)
  const pad = pianoPad(pattern, part, opening)
  const width = pianoBarWidth(pattern, part, opening)
  const beatWidth = beatWidthOf(pattern, part)
  const timeAt = pad - 26 - Math.max(0, marks - 20)
  const x = (beat: number) => pad + beat * beatWidth
  const first = tops[hands[0]!]!
  const last = tops[hands.at(-1)!]! + 8 * STEP
  const left = hands.length > 1 && opening !== 'none' ? 12 : 0
  const start = bar * beatsPerBar
  const keyLines = part.fifths >= 0 ? SHARP_LINES : FLAT_LINES
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="staff" aria-hidden="true">
      {left > 0 && <text transform={`translate(1 ${last}) scale(1 ${(last - first) / 40})`} className="music">{BRACE}</text>}
      {[left + 0.5, width - 0.5].map((at) => <line key={at} x1={at} x2={at} y1={first} y2={last} className="axis" />)}
      {hands.map((hand) => {
        const { clef, clefLine, shift } = STAFF[hand]
        const y = (line: number) => tops[hand]! + line * STEP
        const { rests, notes, beams } = bars[hand]![bar]!
        return (
          <g key={hand}>
            {[0, 2, 4, 6, 8].map((l) => <line key={l} x1={left} x2={width} y1={y(l)} y2={y(l)} className="axis" />)}
            {opening !== 'none' && <>
              <text x={left + 6} y={y(clefLine)} className="music">{clef}</text>
              {signature(part.fifths).map((letter, i) => (
                <text key={letter} x={left + 36 + i * 9} y={y(keyLines[i]! + shift)} className="music">{ACCIDENTAL[Math.sign(part.fifths)]}</text>
              ))}
            </>}
            {opening === 'time' && [[beatsPerBar, 2], [4, 6]].map(([n, line]) => (
              <text key={line} x={timeAt} y={y(line!)} textAnchor="middle" className="music">{String.fromCharCode(DIGITS + n!)}</text>
            ))}
            {rests.map((f) => {
              const whole = f.duration === beatsPerBar
              return <text key={`rest${f.beat}`} x={whole ? (x(0) + width) / 2 - 8 : x(f.beat)} y={y(f.value === 1 ? 2 : 4)} textAnchor="middle" className="music">{REST[f.value]}</text>
            })}
            {notes.map((n) => <Notes key={n.figure.beat} n={n} x={x(n.figure.beat)} y={y} beamed={beams.some((b) => b.notes.includes(n))} />)}
            {beams.map(({ notes: group, up, at }) => group.flatMap((n, i) => [8, 16].map((value, level) => {
              if (n.figure.value < value) return null
              const [next, before] = [group[i + 1], group[i - 1]]
              const joins = next && next.figure.value >= value
              if (!joins && before && before.figure.value >= value) return null
              const side = up ? SIDE : -SIDE
              const from = x(n.figure.beat) + side
              // A shorter note without an equal neighbour gets a stub towards the others.
              const to = joins ? x(next.figure.beat) + side : from + (before ? -8 : 8)
              return <rect key={`${value}/${n.figure.beat}`} x={Math.min(from, to) - 0.6} y={y(at) + (up ? level * 6 : -4 - level * 6)} width={Math.abs(to - from) + 1.2} height={4} className="ink" />
            })))}
            <Triplets notes={notes} rests={rests} beams={beams} x={x} y={y} />
            {notes.map(({ figure }) => figure.notes.map((note, i) => note.finger && (
              <text key={`${figure.beat}/${i}`} x={x(figure.beat)} textAnchor="middle" className="finger"
                y={hand === 'R' ? rows.R! - i * ROW : rows.L! + (figure.notes.length - 1 - i) * ROW}>{note.finger}</text>
            )))}
          </g>
        )
      })}
      {pattern.chords?.filter((c) => c.beat >= start && c.beat < start + beatsPerBar).map((c) => (
        <text key={c.beat} x={x(c.beat - start) - 5} y={14} className="chord-name">{c.name}</text>
      ))}
      {Array.from({ length: beatsPerBar }, (_, b) => <text key={b} x={x(b)} y={height - 5} textAnchor="middle">{b + 1}</text>)}
    </svg>
  )
})

/** Notes next to each other cannot share a side of the stem. Tells which ones move to the other side. */
export function shifted(lines: readonly number[], up: boolean): boolean[] {
  const found = lines.map(() => false)
  const order = up ? [...lines.keys()] : [...lines.keys()].reverse()
  order.forEach((k, i) => {
    const before = order[i - 1]
    if (before !== undefined && Math.abs(lines[k]! - lines[before]!) === 1 && !found[before]) found[k] = true
  })
  return found
}

function Notes({ n: { figure: f, lines, up, end }, x, y, beamed }: { n: Stemmed; x: number; y: (line: number) => number; beamed: boolean }) {
  const [low, high] = [Math.max(...lines), Math.min(...lines)]
  const extra = [
    ...Array.from({ length: Math.max(0, Math.floor(-high / 2)) }, (_, i) => -2 * (i + 1)),
    ...Array.from({ length: Math.max(0, Math.floor((low - 8) / 2)) }, (_, i) => 8 + 2 * (i + 1)),
  ]
  const moved = shifted(lines, up)
  const wide = ledger(f)
  const stemX = x + (up ? SIDE : -SIDE)
  const flag = beamed ? undefined : FLAG[f.value]?.[up ? 0 : 1]
  const { signs } = placeSigns(f.notes.map((note) => note.accidental), lines)
  return (
    <>
      {extra.map((l) => <line key={l} x1={x - wide} x2={x + wide} y1={y(l)} y2={y(l)} className="axis" />)}
      {f.value > 1 && <line x1={stemX} x2={stemX} y1={y(up ? low : high)} y2={y(end)} className="stem" />}
      {lines.map((line, i) => (
        <g key={line}>
          <text x={x + (moved[i] ? (up ? 2 : -2) * SIDE : 0)} y={y(line)} textAnchor="middle" className="music">{HEAD[f.value]}</text>
          {f.dotted && <circle cx={x + (moved.includes(true) && up ? 22 : 11)} cy={y(line % 2 === 0 ? line - 1 : line)} r={1.9} className="ink" />}
        </g>
      ))}
      {signs.map(({ note, sign, right }) => (
        <text key={note} x={x - headRoom(f) - right - (moved.includes(true) && !up ? 11 : 0)} y={y(lines[note]!)} textAnchor="end" className="music">{ACCIDENTAL[sign]}</text>
      ))}
      {flag && <text x={stemX - 0.6} y={y(end)} className="music">{flag}</text>}
    </>
  )
}

/** A 3 over each beat that is split in threes, with a bracket where no beam shows what belongs together */
function Triplets({ notes, rests, beams, x, y }: { notes: Stemmed[]; rests: Figure[]; beams: Beam[]; x: (beat: number) => number; y: (line: number) => number }) {
  const beats = [...new Set(notes.filter((n) => n.figure.triplet).map((n) => Math.floor(n.figure.beat + 1e-6)))]
  return beats.map((beat) => {
    const inBeat = (f: Figure) => f.triplet && Math.floor(f.beat + 1e-6) === beat
    const own = notes.filter((n) => inBeat(n.figure))
    const { up } = own[0]!
    const at = up ? Math.min(...own.map((n) => n.end)) : Math.max(...own.map((n) => n.end))
    const joined = beams.some((b) => b.notes.length === 3 && b.notes.every((n) => own.includes(n)))
    const all = [...own.map((n) => n.figure), ...rests.filter(inBeat)].map((f) => x(f.beat))
    const [from, to] = [Math.min(...all), Math.max(...all)]
    const middle = (from + to) / 2 + (up ? SIDE : -SIDE)
    const line = y(at) + (up ? -8 : 8)
    return (
      <g key={beat}>
        {!joined && <path d={`M${from - 6} ${line + (up ? 5 : -5)}V${line}H${middle - 7}M${middle + 7} ${line}H${to + 8}V${line + (up ? 5 : -5)}`} className="stem thin" />}
        <text x={middle} y={line + (joined ? (up ? 4 : 5) : 4)} textAnchor="middle" className="finger">3</text>
      </g>
    )
  })
}

/** A chord or a key signature by itself, for a question */
export function Sheet({ sheet: { hand, fifths, notes, apart } }: { sheet: NonNullable<Question['sheet']> }) {
  const { clef, clefLine, shift } = STAFF[hand]
  // Notes that come one after the other are whole notes in bars of their own.
  const groups = notes.length === 0 ? [] : apart ? notes.map((n) => [n]) : [notes]
  const drawn = groups.map((group) => drawHand({ fifths, notes: group.map((note) => ({ beat: 0, duration: 4, note, hand })) }, hand, 0, 4).notes[0]!)
  const lines = drawn.flatMap((d) => d.lines)
  const [high, low] = [Math.min(-5, ...lines.map((l) => l - 3)), Math.max(13, ...lines.map((l) => l + 3))]
  const y = (line: number) => (line - high) * STEP
  // Far enough from the clef and the key for the sharps and flats of the first notes
  const first = Math.max(92, (fifths === 0 ? 40 : 46 + Math.abs(fifths) * 10) + (drawn[0] ? markWidth(drawn[0]) : 0))
  const width = first + 38 + 56 * Math.max(0, drawn.length - 1)
  const what = notes.length === 0 ? 'A key signature' : notes.length === 1 ? 'A note' : notes.length === 2 ? 'Two notes' : 'A chord'
  return (
    <svg viewBox={`0 0 ${width} ${y(low)}`} className="staff sheet" role="img" aria-label={`${what} in the ${hand === 'R' ? 'treble' : 'bass'} clef`} data-testid="sheet">
      {[0, 2, 4, 6, 8].map((l) => <line key={l} x1={0} x2={width} y1={y(l)} y2={y(l)} className="axis" />)}
      <text x={6} y={y(clefLine)} className="music">{clef}</text>
      {signature(fifths).map((letter, i) => (
        <text key={letter} x={40 + i * 10} y={y((fifths > 0 ? SHARP_LINES : FLAT_LINES)[i]! + shift)} className="music">{ACCIDENTAL[Math.sign(fifths)]}</text>
      ))}
      {drawn.map((d, i) => <Notes key={i} n={d} x={first + 56 * i} y={y} beamed={false} />)}
    </svg>
  )
}
