import type { DrumKind } from '../events'
import { stepAt, stepsIn, timeOf } from './beatGrid'
import { changeBeat, type CustomPattern } from './customPattern'
import { NOTE_LENGTHS } from './noteGrid'
import { LENGTHS, type Hand } from './piano'

/** A stroke or key as it was played, in beats from the start of the pattern */
export interface Played {
  beat: number
  /** A drum, or the number of a piano key */
  row: DrumKind | number
  /** From 1 to 127, if it is known */
  force?: number
  /** When the key was let go; missing while it is held */
  until?: number
}

/** What was played in one recording */
export interface Take {
  notes: readonly Played[]
  tempo: number
  /** The grids that a beat may get, the most likely one first */
  grids: readonly number[]
  /** For piano, the hand that played */
  hand?: Hand
  /** Whether the force decides which notes are accents and ghost notes */
  touches?: boolean
}

export const GRID_CHOICES: readonly { id: string; name: string; grids: readonly number[] }[] = [
  { id: '4,3', name: 'Sixteenth notes and triplets', grids: [4, 3] },
  { id: '4', name: 'Sixteenth notes', grids: [4] },
  { id: '2,3', name: 'Eighth notes and triplets', grids: [2, 3] },
  { id: '2', name: 'Eighth notes', grids: [2] },
  { id: '3', name: 'Triplets', grids: [3] },
]

/** Seconds between notes that are meant to come together */
const TOGETHER = 0.035
/** A key held for this much of the time until the next note is meant to last until then */
const CONNECTED = 0.6

interface Group { beat: number; notes: Played[] }

/** Notes that come together get one time, so that a chord does not end up on two steps. */
function groupsOf({ notes, tempo }: Take): Group[] {
  const groups: Played[][] = []
  for (const n of [...notes].sort((a, b) => a.beat - b.beat)) {
    const group = groups.at(-1)
    const near = group && ((n.beat - group[0]!.beat) * 60) / tempo <= TOGETHER
    if (near && !group.some((o) => o.row === n.row)) group.push(n)
    else groups.push([n])
  }
  return groups.map((all) => ({ beat: Math.max(0, all.reduce((sum, n) => sum + n.beat, 0) / all.length), notes: all }))
}

/** Gives each beat in which something was played the grid that it fits best. Notes that were there before keep their place. */
function fitGrid(c: CustomPattern, groups: readonly Group[], grids: readonly number[]): CustomPattern {
  let next = Object.keys(c.cells).length === 0 && !c.beatSteps ? { ...c, stepsPerBeat: grids[0]! } : c
  for (let beat = 0; beat < c.bars * c.beatsPerBar; beat++) {
    const inBeat = groups.filter((g) => Math.floor(g.beat) === beat).map((g) => g.beat - beat)
    if (inBeat.length === 0) continue
    const now = stepsIn(next, beat)
    let best: { error: number; grid: CustomPattern } | undefined
    for (const steps of grids.includes(now) ? [now, ...grids] : grids) {
      const grid = changeBeat(next, beat, steps)
      if (Object.keys(grid.cells).length < Object.keys(next.cells).length) continue
      const error = inBeat.reduce((sum, at) => sum + (at - Math.round(at * steps) / steps) ** 2, 0)
      if (!best || error < best.error - 1e-9) best = { error, grid }
    }
    next = best?.grid ?? next
  }
  return next
}

const middle = (all: readonly number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]!

/** Soft and hard are judged for each drum by itself, since every pad sends different numbers. */
function touchOf(n: Played, take: Take): 'x' | 'X' | 'g' {
  if (!take.touches || n.force === undefined) return 'x'
  const usual = middle(take.notes.flatMap((o) => (o.row === n.row && o.force !== undefined ? o.force : [])))
  if (n.force <= 40 || n.force < usual * 0.5) return 'g'
  return n.force >= 90 && n.force >= usual * 1.35 ? 'X' : 'x'
}

/** The cells that were played, on the grid as it is */
function cellsOf(c: CustomPattern, take: Take): Record<string, string> {
  const total = c.bars * c.beatsPerBar
  const byStep = new Map<number, Group>()
  for (const g of groupsOf(take)) {
    const beat = Math.floor(g.beat)
    const steps = stepsIn(c, beat)
    const at = beat + Math.round((g.beat - beat) * steps) / steps
    // A drum pattern goes round, so what comes just before the end belongs to the beginning.
    if (at >= total - 1e-6 && take.hand) continue
    const step = stepAt(c, at >= total - 1e-6 ? 0 : at)!
    byStep.set(step, { beat: g.beat, notes: [...byStep.get(step)?.notes ?? [], ...g.notes] })
  }
  const cells: Record<string, string> = {}
  const order = [...byStep.keys()].sort((a, b) => a - b)
  order.forEach((step, i) => {
    const { beat: played, notes } = byStep.get(step)!
    if (!take.hand) {
      for (const n of notes) cells[`${n.row}/${step}`] = touchOf(n, take)
      return
    }
    const at = timeOf(c, step)
    const next = order[i + 1]
    const room = Math.min(next === undefined ? total : timeOf(c, next), (Math.floor(at / c.beatsPerBar + 1e-6) + 1) * c.beatsPerBar) - at
    const held = Math.max(...notes.map((n) => (n.until ?? Infinity) - played))
    const wanted = held >= room * CONNECTED ? room : held
    const away = (id: string) => Math.abs(LENGTHS[id]! - wanted)
    const length = NOTE_LENGTHS.filter((l) => LENGTHS[l.id]! <= room + 1e-6 && stepAt(c, at + LENGTHS[l.id]!) !== undefined)
      .reduce<string | undefined>((best, l) => (best === undefined || away(l.id) < away(best) ? l.id : best), undefined) ?? '16'
    for (const n of notes) cells[`${n.row}/${step}`] = [take.hand, length, ''].join(':')
  })
  return cells
}

/** Adds what was played to a pattern. For piano it takes the place of what that hand had. */
export function playIn(c: CustomPattern, take: Take): CustomPattern {
  if (take.notes.length === 0) return c
  const kept = take.hand ? { ...c, cells: Object.fromEntries(Object.entries(c.cells).filter(([, text]) => !text.startsWith(`${take.hand}:`))) } : c
  const grid = fitGrid(kept, groupsOf(take), take.grids)
  return { ...grid, cells: { ...grid.cells, ...cellsOf(grid, take) } }
}

/** Gives a beat another grid, and puts what was played there in its place again. Changes made by hand stay if they fit. */
export function refit(c: CustomPattern, beat: number, steps: number, takes: readonly Take[]): CustomPattern {
  const next = changeBeat(c, beat, steps)
  const cells = { ...next.cells }
  for (const take of takes) {
    const timed = (grid: CustomPattern) => new Map(Object.entries(cellsOf(grid, take)).map(([key, text]) => {
      const [row, step] = key.split('/')
      return [`${row}/${timeOf(grid, Number(step)).toFixed(4)}`, { key, text, time: timeOf(grid, Number(step)), row }] as const
    }))
    const [before, after] = [timed(c), timed(next)]
    for (const [at, { row, time }] of before) {
      const step = stepAt(next, time)
      if (!after.has(at) && step !== undefined) delete cells[`${row}/${step}`]
    }
    for (const [at, { key, text }] of after) if (before.get(at)?.text !== text) cells[key] = text
  }
  return { ...next, cells }
}
