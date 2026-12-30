import { drumKind } from './drumKey'
import type { PlayedNote } from './drumJudge'

/** Fewer notes than this say nothing about a habit */
export const ENOUGH = 12
/** Differences that are too small to hear or to work on, in milliseconds */
const SMALL = 8
const UNSTEADY = 6

export interface Group {
  name: string
  count: number
  /** Milliseconds; negative is early */
  average: number
  spread: number
  /** From 1 to 127, if it is known */
  force: number | null
}
export interface Habits { groups: readonly Group[]; findings: readonly string[] }

const mean = (all: readonly number[]) => all.reduce((a, b) => a + b, 0) / all.length
const spreadOf = (all: readonly number[]) => {
  const middle = mean(all)
  return Math.sqrt(mean(all.map((v) => (v - middle) ** 2)))
}
export function group(name: string, notes: readonly { late: number; force?: number }[]): Group {
  const late = notes.map((n) => n.late)
  const forces = notes.flatMap((n) => n.force ?? [])
  return { name, count: notes.length, average: mean(late), spread: spreadOf(late), force: forces.length > 0 ? Math.round(mean(forces)) : null }
}

/** Whether two averages differ by more than chance would explain, and by enough to matter */
export function apart(a: Group, b: Group): boolean {
  const chance = Math.sqrt(a.spread ** 2 / a.count + b.spread ** 2 / b.count)
  return Math.abs(a.average - b.average) > Math.max(SMALL, 2.5 * chance)
}
export const lessEven = (a: Group, b: Group) => a.spread > b.spread * 1.4 && a.spread - b.spread > UNSTEADY

/** How hard the left hand hits compared with the right, on the same drum with notes that are meant to be equally loud */
function leftForce(notes: readonly PlayedNote[]): number | null {
  const byKind = new Map<string, { L: number[]; R: number[] }>()
  for (const { hit, force } of notes) {
    if (!hit.hand || force === undefined) continue
    const id = `${hit.drum}/${hit.touch}`
    const both = byKind.get(id) ?? { L: [], R: [] }
    both[hit.hand].push(force)
    byKind.set(id, both)
  }
  let [sum, weight] = [0, 0]
  for (const { L, R } of byKind.values()) {
    const w = Math.min(L.length, R.length)
    if (w < ENOUGH / 2) continue
    sum += Math.log(mean(L) / mean(R)) * w
    weight += w
  }
  return weight >= ENOUGH ? Math.exp(sum / weight) : null
}

/**
 * Looks for habits in what was played. A kit cannot tell which hand made a stroke, so the hands are those that are written;
 * where none are written, the drums are compared with each other. Null if there is too little to go by.
 */
export function habits(notes: readonly PlayedNote[]): Habits | null {
  const of = (hand: 'L' | 'R') => notes.filter((n) => n.hit.hand === hand)
  const [left, right] = [of('L'), of('R')]
  const findings: string[] = []
  let groups: Group[]
  const both = left.length >= ENOUGH && right.length >= ENOUGH
  if (both) {
    const [r, l] = [group('Right hand', right), group('Left hand', left)]
    groups = [r, l]
    if (apart(l, r)) {
      const ms = Math.round(l.average - r.average)
      findings.push(`Your left hand comes about ${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'earlier'} than your right.`)
    }
    for (const [a, b, name, other] of [[l, r, 'left', 'right'], [r, l, 'right', 'left']] as const) {
      if (lessEven(a, b)) findings.push(`Your ${name} hand is less even: ±${Math.round(a.spread)} ms, against ±${Math.round(b.spread)} ms for the ${other}.`)
    }
    const ratio = leftForce(notes)
    if (ratio !== null && (ratio < 0.87 || ratio > 1.15)) {
      const [name, less] = ratio < 1 ? ['left', 1 - ratio] : ['right', 1 - 1 / ratio]
      findings.push(`Your ${name} hand plays about ${Math.round(less * 100)}% softer than the other.`)
    }
  } else {
    const byDrum = new Map<string, PlayedNote[]>()
    for (const n of notes) byDrum.set(n.hit.drum, [...(byDrum.get(n.hit.drum) ?? []), n])
    const enough = [...byDrum.values()].filter((some) => some.length >= ENOUGH).sort((a, b) => b.length - a.length)
    if (enough.length === 0) return null
    groups = enough.map((some) => group(drumKind(some[0]!.hit.drum).name, some))
    // The drum that is played most, often the hi-hat, is what the others are heard against.
    const [main, ...others] = groups as [Group, ...Group[]]
    for (const g of others) {
      if (apart(g, main)) {
        const ms = Math.round(g.average - main.average)
        findings.push(`${g.name} comes about ${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'earlier'} than ${main.name.toLowerCase()}.`)
      }
      if (lessEven(g, main)) findings.push(`${g.name} is less even than ${main.name.toLowerCase()}: ±${Math.round(g.spread)} ms, against ±${Math.round(main.spread)} ms.`)
    }
  }
  // With hands that take turns this would only say the same thing twice.
  if (!both || findings.length === 0) {
    const onBeat = (n: PlayedNote) => Math.abs(n.hit.beat - Math.round(n.hit.beat)) < 1e-6
    const [on, off] = [notes.filter(onBeat), notes.filter((n) => !onBeat(n))]
    if (on.length >= ENOUGH && off.length >= ENOUGH) {
      const [a, b] = [group('', on), group('', off)]
      if (apart(b, a)) {
        const ms = Math.round(b.average - a.average)
        findings.push(`Notes between the beats come about ${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'earlier'} than those on the beat.`)
      }
    }
  }
  return { groups, findings }
}
