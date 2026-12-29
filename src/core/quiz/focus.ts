import { median, type Scored } from '../stats/stats'
import type { Question, Rng } from './types'

type Result = Pick<Scored, 'itemId' | 'dimensions' | 'correct' | 'responseMs'>

/** Older answers no longer say how things are going */
const RECENT = 20
/** Questions to choose from each time */
const CANDIDATES = 6
/** Keeps what goes well coming back too */
const ALWAYS = 0.2

/** What a question practices: the item itself, and things like the string or the scale degree. */
const keysOf = ({ itemId, dimensions }: Pick<Result, 'itemId' | 'dimensions'>) =>
  [`item/${itemId}`, ...Object.entries(dimensions).map(([id, value]) => `${id}/${value}`)]

/** Remembers how each kind of question has been going, and asks more often about the weak spots. */
export class Focus {
  private readonly recent = new Map<string, Result[]>()
  private times: number[] = []

  /** Oldest first */
  constructor(results: readonly Result[] = []) {
    for (const r of results) this.add(r)
  }

  add(result: Result): void {
    if (result.correct) this.times = [...this.times.slice(-99), result.responseMs]
    for (const key of keysOf(result)) this.recent.set(key, [...(this.recent.get(key) ?? []).slice(1 - RECENT), result])
  }

  /** From 0 (quick and right) to 1 (always wrong). What was never asked starts at a quarter. */
  private weakness(key: string, usual: number | null): number {
    const results = this.recent.get(key) ?? []
    const wrong = (results.filter((r) => !r.correct).length + 1) / (results.length + 4)
    const time = median(results.filter((r) => r.correct).map((r) => r.responseMs))
    const slow = time === null || !usual ? 0 : Math.min(1, Math.max(0, time / usual - 1))
    return Math.min(1, wrong + 0.3 * slow)
  }

  weight(question: Pick<Question, 'itemId' | 'dimensions'>): number {
    const usual = median(this.times)
    const keys = keysOf(question)
    // Squared, because a weak item is otherwise hidden by everything else that goes well in the question.
    return (ALWAYS + keys.reduce((sum, key) => sum + this.weakness(key, usual), 0) / keys.length) ** 2
  }

  choose(make: () => Question, rng: Rng): Question {
    const questions = Array.from({ length: CANDIDATES }, make)
    const weights = questions.map((q) => this.weight(q))
    let at = rng() * weights.reduce((a, b) => a + b, 0)
    return questions.find((_, i) => (at -= weights[i]!) < 0) ?? questions.at(-1)!
  }
}
