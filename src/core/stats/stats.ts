/** The parts of an attempt that statistics need. */
export interface Scored {
  itemId: string
  answerId: string
  correct: boolean
  responseMs: number
  at: number
  dimensions: Record<string, string>
}

export interface Summary {
  key: string
  count: number
  /** 0 to 1 */
  accuracy: number
  /** Median time for correct answers; null if there were none */
  medianMs: number | null
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

export function summarize(key: string, attempts: readonly Scored[]): Summary {
  const correct = attempts.filter((a) => a.correct)
  return {
    key,
    count: attempts.length,
    accuracy: attempts.length ? correct.length / attempts.length : 0,
    medianMs: median(correct.map((a) => a.responseMs)),
  }
}

/** Attempts for which `keyOf` returns undefined are left out. */
export function groupBy<T extends Scored>(
  attempts: readonly T[], keyOf: (a: T) => string | undefined,
): Summary[] {
  const groups = new Map<string, T[]>()
  for (const a of attempts) {
    const key = keyOf(a)
    if (key === undefined) continue
    const group = groups.get(key)
    if (group) group.push(a)
    else groups.set(key, [a])
  }
  return [...groups].map(([key, list]) => summarize(key, list))
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(at: number): string {
  const d = new Date(at)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

export function trend(attempts: readonly Scored[]): Summary[] {
  return groupBy(attempts, (a) => dayKey(a.at)).sort((a, b) => a.key.localeCompare(b.key))
}

export interface Confusion {
  itemId: string
  answerId: string
  count: number
}

/** Wrong answers, most frequent first. */
export function confusions(attempts: readonly Scored[]): Confusion[] {
  const found = new Map<string, Confusion>()
  for (const { itemId, answerId, correct } of attempts) {
    if (correct) continue
    const key = JSON.stringify([itemId, answerId])
    const entry = found.get(key) ?? { itemId, answerId, count: 0 }
    entry.count++
    found.set(key, entry)
  }
  return [...found.values()].sort((a, b) => b.count - a.count)
}
