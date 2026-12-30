import type { KeyboardEvent, ReactNode } from 'react'

/** Names with sharps */
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const keyName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`
const isBlack = (midi: number) => NAMES[midi % 12]!.length > 1
const WIDTH = 24
const HEIGHT = 104
const BLACK = { width: 15, height: 64 }

export interface KeyMark {
  text: ReactNode
  look: 'right' | 'left' | 'strong' | 'plain' | 'good' | 'bad'
  /** Pressed on a real keyboard right now */
  held?: boolean
  /** For screen readers, such as "right hand, finger 3" */
  says: string
}

/** Whole groups of keys around these, from a C or F up to an E or B */
export function keyRange(lowest: number, highest: number): [number, number] {
  let [from, to] = [lowest, highest]
  while (![0, 5].includes(from % 12)) from--
  while (![4, 11].includes(to % 12)) to++
  return [from, to]
}

/** Piano keys with marks on some of them. Every C has its name. */
export function Keyboard({ range: [from, to], label, mark, onPress }: {
  range: readonly [number, number]; label: string; mark: (midi: number) => KeyMark | undefined
  /** Lets the keys be clicked */
  onPress?: ((midi: number) => void) | undefined
}) {
  const keys = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const whites = keys.filter((k) => !isBlack(k))
  const xOf = (k: number) => (isBlack(k) ? whites.indexOf(k - 1) * WIDTH + WIDTH - BLACK.width / 2 : whites.indexOf(k) * WIDTH)
  const width = whites.length * WIDTH
  return (
    <svg className="keyboard" viewBox={`-1 -1 ${width + 2} ${HEIGHT + 2}`} style={{ maxWidth: Math.max(width * 1.3, 300) }} role="group" aria-label={label}>
      {[...whites, ...keys.filter(isBlack)].map((k) => {
        const black = isBlack(k)
        const marked = mark(k)
        const [w, h] = black ? [BLACK.width, BLACK.height] : [WIDTH, HEIGHT]
        const name = keyName(k)
        return (
          <g key={k} className={`${black ? 'black' : 'white'} ${marked?.look ?? ''} ${marked?.held ? 'held' : ''}`} {...(onPress ? {
            role: 'button', tabIndex: 0, 'aria-label': name, 'aria-pressed': !!marked, onClick: () => onPress(k),
            onKeyDown: (e: KeyboardEvent) => { if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); onPress(k) } },
          } : marked && { role: 'img', 'aria-label': `${name}: ${marked.says}` })}>
            <rect x={xOf(k)} y={0} width={w} height={h} rx={2} />
            {marked && <text x={xOf(k) + w / 2} y={h - (black ? 8 : 24)} textAnchor="middle" className="key-mark">{marked.text}</text>}
            {k % 12 === 0 && <text x={xOf(k) + w / 2} y={h - 7} textAnchor="middle" className="key-name">{name}</text>}
          </g>
        )
      })}
    </svg>
  )
}
