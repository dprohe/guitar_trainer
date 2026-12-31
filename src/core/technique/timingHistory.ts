import type { InstrumentId } from '../instrument'
import { dayKey } from '../stats/stats'
import type { Hit } from './drums'
import type { TabNote } from './patterns'
import type { Finger, Hand } from './piano'

/** How many notes, the sum of how late they came in milliseconds, and the sum of the squares. Sums can be added up later without losing anything. */
export type Sums = [count: number, sum: number, squares: number]
/** What was played at one tempo. Groups are named by the functions below, and the names must never change meaning. */
export interface TimingRow { tempo: number; groups: Record<string, Sums> }
/** Saved with the time spent on an exercise */
export interface SavedTiming { instrument: InstrumentId; rows: TimingRow[] }

export interface TimedNote { late: number; groups: readonly string[] }

const ALL = 'all'
export const drumGroups = ({ drum, hand }: Hit): string[] => [`drum:${drum}`, ...(hand ? [`hand:${hand}`] : [])]
export const pianoGroups = ({ hand, finger }: { hand: Hand; finger?: Finger }): string[] => [`hand:${hand}`, ...(finger ? [`finger:${hand}${finger}`] : [])]
export const stringGroups = (note: TabNote | undefined): string[] => (!note ? [] : [
  ...(note.stroke ? [`stroke:${note.stroke}`] : []), ...(note.finger ? [`finger:${note.finger}`] : []), note.slur ? 'slur' : 'picked',
])
export const barGroup = (silent: boolean) => (silent ? 'bar:silent' : 'bar:heard')

/** Collects what is played until it is saved */
export class TimingLog {
  private readonly tempos = new Map<number, Record<string, Sums>>()

  add(tempo: number, notes: readonly TimedNote[]): void {
    if (notes.length === 0) return
    const groups = this.tempos.get(tempo) ?? {}
    this.tempos.set(tempo, groups)
    for (const { late, groups: names } of notes) for (const name of [ALL, ...names]) {
      const [count, sum, squares] = groups[name] ?? [0, 0, 0]
      groups[name] = [count + 1, sum + late, squares + late ** 2]
    }
  }

  /** What was collected, which then begins anew */
  take(): TimingRow[] {
    const rows = [...this.tempos].map(([tempo, groups]) => ({ tempo, groups }))
    this.tempos.clear()
    return rows
  }
}

export interface Comparison {
  id: string
  title: string
  /** Compared with `than`; without it, this is about how even all notes are. */
  of?: string
  than?: string
  /** For sentences, such as "Your left hand" and "the right" */
  who: string
  other: string
}
const COMPARISONS: readonly Comparison[] = [
  { id: 'even', title: 'How even I play', who: '', other: '' },
  { id: 'hands', title: 'Left hand compared with right', of: 'hand:L', than: 'hand:R', who: 'Your left hand', other: 'your right hand' },
  { id: 'strokes', title: 'Upstrokes compared with downstrokes', of: 'stroke:up', than: 'stroke:down', who: 'Your upstrokes', other: 'your downstrokes' },
  { id: 'fingers', title: 'Middle finger compared with index finger', of: 'finger:m', than: 'finger:i', who: 'Your middle finger', other: 'your index finger' },
  { id: 'slurs', title: 'Hammer-ons and pull-offs compared with picked notes', of: 'slur', than: 'picked', who: 'Your hammer-ons and pull-offs', other: 'your picked notes' },
  { id: 'kick', title: 'Bass drum compared with hi-hat', of: 'drum:kick', than: 'drum:hat', who: 'Your bass drum', other: 'your hi-hat' },
  { id: 'snare', title: 'Snare compared with hi-hat', of: 'drum:snare', than: 'drum:hat', who: 'Your snare', other: 'your hi-hat' },
  { id: 'silent', title: 'Silent bars compared with bars with clicks', of: 'bar:silent', than: 'bar:heard', who: 'In silent bars, your playing', other: 'the bars with clicks' },
]

/** Fewer notes than this on a day say too little. */
const ENOUGH = 12
/** Fewer than this in one place cannot be compared there. */
const SOME = 4
/** Milliseconds that make no difference */
const SAME = 5

export interface TimingDay {
  day: string
  /** Milliseconds: how much later than the other, negative if earlier, or how far the notes lie from their average */
  value: number
  notes: number
}

/** One value for each day with enough notes. Only what was played in the same exercise, at the same tempo, is compared. */
export function timingByDay(saved: readonly { at: number; timing: SavedTiming }[], { of, than }: Comparison): TimingDay[] {
  const days = new Map<string, { sum: number; weight: number }>()
  for (const { at, timing } of saved) for (const { groups } of timing.rows) {
    let sum: number
    let weight: number
    if (of && than) {
      const [a, b] = [groups[of], groups[than]]
      if (!a || !b || a[0] < SOME || b[0] < SOME) continue
      weight = Math.min(a[0], b[0])
      sum = (a[1] / a[0] - b[1] / b[0]) * weight
    } else {
      const all = groups[ALL]
      if (!all || all[0] < SOME) continue
      weight = all[0]
      sum = Math.max(0, all[2] - all[1] ** 2 / all[0])
    }
    const day = days.get(dayKey(at)) ?? { sum: 0, weight: 0 }
    days.set(dayKey(at), { sum: day.sum + sum, weight: day.weight + weight })
  }
  return [...days].filter(([, d]) => d.weight >= ENOUGH).sort(([a], [b]) => a.localeCompare(b))
    .map(([day, { sum, weight }]) => ({ day, value: of ? sum / weight : Math.sqrt(sum / weight), notes: weight }))
}

/** The comparisons for which there is at least one day */
export const comparisonsIn = (saved: readonly { at: number; timing: SavedTiming }[]) => COMPARISONS.filter((c) => timingByDay(saved, c).length > 0)

const apartText = (ms: number) => (Math.abs(ms) < 1 ? 'exactly together' : `${Math.abs(Math.round(ms))} ms ${ms > 0 ? 'later' : 'earlier'}`)
export const dayText = ({ of }: Comparison, value: number) => (of ? apartText(value) : `even to ±${Math.round(value)} ms`)

/** Compares the first days with the latest ones, in words */
export function describeTiming(comparison: Comparison, days: readonly TimingDay[]): string {
  const { of, who, other } = comparison
  const mean = (some: readonly TimingDay[]) => some.reduce((n, d) => n + d.value * d.notes, 0) / some.reduce((n, d) => n + d.notes, 0)
  const part = Math.max(1, Math.floor(days.length / 3))
  const late = mean(days.slice(-part))
  const now = of ? `${who} ${who.endsWith('s') ? 'come' : 'comes'} ${Math.abs(late) < SAME ? `together with ${other}` : `about ${apartText(late)} than ${other}`}`
    : `Your notes lie about ${Math.round(late)} ms around their average`
  if (days.length < 3) return `${now}. Practice on a few more days to see whether that changes.`
  const early = mean(days.slice(0, part))
  const change = Math.abs(late) - Math.abs(early)
  if (Math.abs(change) < SAME) return `${now}, much the same as at first.`
  return `${now}. At first it was ${of ? apartText(early) : `${Math.round(early)} ms`}, so ${change < 0 ? 'it is getting better' : 'it has grown'}.`
}
