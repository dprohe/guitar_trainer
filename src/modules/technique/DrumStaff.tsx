import { memo } from 'react'
import type { DrumKind } from '../../core/events'
import { circleAbove, DRUM_KINDS, drumKind, placeOf, setPlace, USUAL_KEY, type DrumKey, type Head } from '../../core/technique/drumKey'
import { engrave, tupletOf, type DrumPart, type Figure } from '../../core/technique/drums'
import { useDrumKey } from '../../ui/drumKey'

/** Half the distance between two lines */
const STEP = 5
/** Symbols of the Bravura font, which is made for music */
const HEAD: Record<Head, string> = { round: '\uE0A4', x: '\uE0A9', circle: '\uE0B3', diamond: '\uE0DB', triangle: '\uE0BE' }
const REST: Record<Figure['value'], string> = { 4: '\uE4E5', 8: '\uE4E6', 16: '\uE4E7', 32: '\uE4E8' }
const FLAG: Record<number, string> = { 8: '\uE240', 16: '\uE242', 32: '\uE244' }
const CLEF = '\uE069'
const BEAMS: Record<Figure['value'], number> = { 4: 0, 8: 1, 16: 2, 32: 3 }
/** From the middle of a note to its stem */
const SIDE = 5.6
/** Room before the first note: for the bar line and small notes only, for a clef, or for a clef and the time signature */
const PADS = { none: 28, clef: 50, time: 76 }
export type Opening = keyof typeof PADS
const beatWidthOf = (part: DrumPart) => Math.max(56, Math.max(...part.perBeat) * 20)
export const barWidth = (part: DrumPart, beats: number, opening: Opening) => PADS[opening] + beats * beatWidthOf(part)

/** What each bar begins with: the time signature stands at the very start, and a clef at the start of every line. */
export function openings(bars: number, width: number, widthOf: (opening: Opening) => number): Opening[] {
  let used = 0
  return Array.from({ length: bars }, (_, bar): Opening => {
    const fits = bar > 0 && used + widthOf('none') <= width
    const opening = bar === 0 ? 'time' : fits ? 'none' : 'clef'
    used = (fits ? used : 0) + widthOf(opening)
    return opening
  })
}
export const padOf = (opening: Opening) => PADS[opening]
/** The digits of a time signature */
const digits = (n: number) => [...String(n)].map((d) => String.fromCharCode(0xe080 + Number(d))).join('')

const linesOf = (part: DrumPart, key: DrumKey) => part.hits.map((h) => placeOf(key, h.drum).line)
const marksOf = (part: DrumPart, key: DrumKey) => part.hits.some((h) => h.touch === 'accent' || circleAbove(key, h.drum))
/** Vertical sizes, the same for every bar of a part */
function layout(part: DrumPart, key: DrumKey, counts: boolean) {
  const lines = linesOf(part, key)
  const highest = Math.min(0, ...lines)
  const lowest = Math.max(8, ...lines)
  const above = 18 + (marksOf(part, key) ? 22 : 0) + (part.perBeat.some((n) => n % 3 === 0) ? 14 : 0)
  const top = above + 30 - highest * STEP
  const hands = part.hits.some((h) => h.hand)
  const handsAt = top + lowest * STEP + 24
  const height = top + lowest * STEP + 12 + (hands ? 18 : 0) + (counts ? 18 : 0)
  return { top, stemTop: top + highest * STEP - 28, hands, handsAt, height }
}
export const staffHeight = (part: DrumPart, key: DrumKey) => layout(part, key, true).height

interface Props {
  part: DrumPart
  drumKey: DrumKey
  /** The first beat to show, and how many */
  start: number
  beats: number
  /** Numbers the beats. A question about a rhythm leaves them out. */
  counts?: boolean
  opening?: Opening
  /** Draws the middle line only, without a clef */
  oneLine?: boolean
}

export const DrumBar = memo(function DrumBar({ part, drumKey, start, beats, counts = true, opening = 'clef', oneLine = false }: Props) {
  const { top, stemTop, hands, handsAt, height } = layout(part, drumKey, counts)
  const y = (line: number) => top + line * STEP
  const beatWidth = beatWidthOf(part)
  // Without a clef, the time signature moves to its place.
  const pad = PADS[opening] - (oneLine && opening !== 'none' ? 26 : 0)
  const width = pad + beats * beatWidth
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="staff" aria-hidden="true">
      {(oneLine ? [4] : [0, 2, 4, 6, 8]).map((l) => <line key={l} x1={0} x2={width} y1={y(l)} y2={y(l)} className="axis" />)}
      {[0.5, width - 0.5].map((at) => <line key={at} x1={at} x2={at} y1={y(0)} y2={y(8)} className="axis" />)}
      {opening !== 'none' && !oneLine && <text x={10} y={y(4)} className="music">{CLEF}</text>}
      {opening === 'time' && [[part.compound ? beats * 3 : beats, 2], [part.compound ? 8 : 4, 6]].map(([n, line]) => (
        <text key={line} x={oneLine ? 18 : 44} y={y(line!)} textAnchor="middle" className="music">{digits(n!)}</text>
      ))}
      {Array.from({ length: beats }, (_, b) => {
        const beat = start + b
        const figures = engrave(part, beat)
        const perBeat = part.perBeat[beat]!
        const from = pad + b * beatWidth
        const x = (f: Figure) => from + (f.step / perBeat) * beatWidth
        const notes = figures.filter((f) => f.hits.length > 0)
        const beamed = notes.length > 1 && notes.every((f) => f.value > 4)
        const tuplet = part.compound ? 0 : tupletOf(figures, perBeat)
        const last = figures.at(-1)!
        const tupletY = stemTop - (marksOf(part, drumKey) ? 32 : 8)
        return (
          <g key={beat}>
            {counts && <text x={from} y={height - 4} textAnchor="middle">{b + 1}</text>}
            {tuplet > 0 && (
              <>
                {!beamed && <path d={`M${from - 4} ${tupletY + 1}V${tupletY - 5}H${(from + x(last)) / 2 - 7}M${(from + x(last)) / 2 + 9} ${tupletY - 5}H${x(last) + 8}V${tupletY + 1}`} className="stem thin" />}
                <text x={(from + x(last)) / 2 + 1} y={tupletY} textAnchor="middle" className="finger">{tuplet}</text>
              </>
            )}
            {figures.map((f) => <Column key={f.step} f={f} x={x(f)} y={y} stemTop={stemTop} beamed={beamed} drumKey={drumKey} handsAt={hands ? handsAt : undefined} />)}
            {beamed && [1, 2, 3].flatMap((level) => notes.map((f, i) => {
              const next = notes[i + 1]
              const before = notes[i - 1]
              if (BEAMS[f.value] < level) return null
              const at = stemTop + (level - 1) * 6
              const joins = next && BEAMS[next.value] >= level
              if (!joins && before && BEAMS[before.value] >= level) return null
              // A shorter note without an equal neighbour gets a stub towards the others.
              const end = joins ? x(next) + SIDE : x(f) + SIDE + (before ? -8 : 8)
              return <rect key={`${level}/${f.step}`} x={Math.min(x(f) + SIDE, end) - 0.6} y={at} width={Math.abs(end - x(f) - SIDE) + 1.2} height={4} className="ink" />
            }))}
          </g>
        )
      })}
    </svg>
  )
})

function Column({ f, x, y, stemTop, beamed, drumKey, handsAt }: {
  f: Figure; x: number; y: (line: number) => number; stemTop: number; beamed: boolean; drumKey: DrumKey; handsAt: number | undefined
}) {
  if (f.hits.length === 0) {
    return <><text x={x} y={y(4)} textAnchor="middle" className="music">{REST[f.value]}</text>{f.dotted && <circle cx={x + 9} cy={y(3)} r={1.9} className="ink" />}</>
  }
  const places = f.hits.map((h) => ({ hit: h, ...placeOf(drumKey, h.drum) }))
  const lines = places.map((p) => p.line)
  const highest = Math.min(...lines)
  const lowest = Math.max(...lines)
  const accent = f.hits.some((h) => h.touch === 'accent')
  const open = f.hits.some((h) => circleAbove(drumKey, h.drum))
  const extra = [
    ...Array.from({ length: Math.max(0, Math.floor(-highest / 2)) }, (_, i) => -2 * (i + 1)),
    ...Array.from({ length: Math.max(0, Math.floor((lowest - 8) / 2)) }, (_, i) => 8 + 2 * (i + 1)),
  ]
  const hand = f.hits.map((h) => h.hand).find(Boolean)
  return (
    <>
      {extra.map((l) => <line key={l} x1={x - 10} x2={x + 10} y1={y(l)} y2={y(l)} className="axis" />)}
      <line x1={x + SIDE} x2={x + SIDE} y1={y(lowest) - 1.5} y2={stemTop} className="stem" />
      {places.map(({ hit, line, head }) => (
        <g key={hit.drum}>
          <text x={x} y={y(line)} textAnchor="middle" className="music">{HEAD[head]}</text>
          {hit.touch === 'ghost' && <><text x={x - 11} y={y(line) + 4.5} textAnchor="middle" className="fret-text">(</text><text x={x + 12} y={y(line) + 4.5} textAnchor="middle" className="fret-text">)</text></>}
          {hit.grace && <Grace count={hit.grace} x={x - 11} y={y(line)} />}
          {f.dotted && <circle cx={x + 11} cy={y(line % 2 === 0 ? line - 1 : line)} r={1.9} className="ink" />}
        </g>
      ))}
      {!beamed && f.value > 4 && <text x={x + SIDE} y={stemTop} className="music">{FLAG[f.value]}</text>}
      {open && <circle cx={x + SIDE} cy={stemTop - 8} r={3.2} className="stem" />}
      {accent && <path d={`M${x - 1} ${stemTop - (open ? 24 : 12)}L${x + 10} ${stemTop - (open ? 20 : 8)}L${x - 1} ${stemTop - (open ? 16 : 4)}`} className="stem" />}
      {hand && handsAt !== undefined && <text x={x} y={handsAt} textAnchor="middle" className="fret-text">{hand}</text>}
    </>
  )
}

/** The small notes before a flam or drag */
function Grace({ count, x, y }: { count: 1 | 2; x: number; y: number }) {
  const at = count === 1 ? [x] : [x - 8, x]
  return (
    <>
      {at.map((cx) => <g key={cx}><text x={cx} y={y} textAnchor="middle" className="music small">{HEAD.round}</text><line x1={cx + 3} x2={cx + 3} y1={y - 1} y2={y - 17} className="stem thin" /></g>)}
      {count === 1 ? <path d={`M${x + 3} ${y - 17}L${x + 7} ${y - 11}M${x - 2} ${y - 8}L${x + 8} ${y - 15}`} className="stem thin" />
        : <path d={`M${x - 5} ${y - 16.5}H${x + 3}M${x - 5} ${y - 13}H${x + 3}`} className="stem" />}
    </>
  )
}

/** Puts the snare on the middle line */
const ONE_LINE = setPlace(USUAL_KEY, 'snare', { line: 4, head: 'round' })

/** A rhythm by itself, for a question */
export function Rhythm({ part, oneLine }: { part: DrumPart; oneLine?: boolean }) {
  const { key } = useDrumKey()
  return <DrumBar part={part} drumKey={oneLine ? ONE_LINE : key} oneLine={oneLine} start={0} beats={part.perBeat.length} counts={false}
    opening={part.perBeat.length > 1 ? 'time' : oneLine ? 'none' : 'clef'} />
}

/** One drum on the staff */
export function DrumSign({ drum, drumKey }: { drum: DrumKind; drumKey: DrumKey }) {
  const { line, head } = placeOf(drumKey, drum)
  const y = (l: number) => 32 + l * 4
  const extra = line < 0 ? Array.from({ length: Math.floor(-line / 2) }, (_, i) => -2 * (i + 1)) : Array.from({ length: Math.max(0, Math.floor((line - 8) / 2)) }, (_, i) => 10 + 2 * i)
  return (
    <svg viewBox="0 0 44 88" className="staff drum-sign" aria-hidden="true">
      {[0, 2, 4, 6, 8].map((l) => <line key={l} x1={0} x2={44} y1={y(l)} y2={y(l)} className="axis" />)}
      {extra.map((l) => <line key={l} x1={13} x2={31} y1={y(l)} y2={y(l)} className="axis" />)}
      <text x={22} y={y(line)} textAnchor="middle" className="music sign">{HEAD[head]}</text>
      {circleAbove(drumKey, drum) && <circle cx={22} cy={y(line) - 10} r={3} className="stem" />}
    </svg>
  )
}

/** Explains the drums of a part */
export function DrumLegend({ part }: { part: DrumPart }) {
  const { key } = useDrumKey()
  const used = DRUM_KINDS.filter((d) => part.hits.some((h) => h.drum === d.id))
  const touches = [
    part.hits.some((h) => h.touch === 'accent') && '> accent', part.hits.some((h) => h.touch === 'ghost') && '( ) ghost note, very soft',
    part.hits.some((h) => h.grace === 1) && 'small note: flam', part.hits.some((h) => h.grace === 2) && 'two small notes: drag',
    part.hits.some((h) => h.hand) && 'R and L: right and left hand',
  ].filter(Boolean)
  return (
    <>
      <div className="drum-legend">{used.map((d) => <span key={d.id}><DrumSign drum={d.id} drumKey={key} />{drumKind(d.id).name}</span>)}</div>
      {touches.length > 0 && <p className="hint">{touches.join(' · ')}</p>}
    </>
  )
}
