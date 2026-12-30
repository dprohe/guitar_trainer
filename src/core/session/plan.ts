import type { Rng } from '../quiz/types'
import { isQuiz, partOf, placeOf, type Activity, type SessionModule } from './activities'
import { MAX_WEIGHT, weightsOf, type Block, type SessionTemplate, type Weights } from './template'

export interface Step {
  id: string
  blockId: string
  activity: Activity
  /** Time to spend. For songs with a number of plays, only an estimate. */
  seconds: number
  /** Null when the time decides */
  plays: number | null
  reason: string
  locked: boolean
}

export interface Problem {
  blockId: string
  /** Whether allowing new things would give the block something to choose from */
  newWouldHelp: boolean
}

const DAY = 24 * 60 * 60 * 1000
/** After this many days, something is halfway to counting as forgotten */
const HALF_FORGOTTEN = 7
/** Keeps every activity possible, whatever the weights */
const CHANCE = 0.5
/** When new things are allowed, about this share of the choices is new */
const SHARE_NEW = 0.25
/** At most about this share of the choices goes to goals, so that there is still variety */
const SHARE_GOALS = 0.7
const SHORTEST = 60

const usualSeconds = (module: SessionModule) => (isQuiz(module) ? 180 : 300)

function parts(activity: Activity, weights: Weights, now: number) {
  const days = activity.lastAt === null ? Infinity : Math.max(0, now - activity.lastAt) / DAY
  const skill = activity.skill ?? 0.5
  return {
    recency: weights.recency * (days === Infinity ? 1 : days / (days + HALF_FORGOTTEN)),
    weak: weights.weak * (1 - skill), strong: weights.strong * skill,
  }
}

export function weightOf(activity: Activity, weights: Weights, now: number): number {
  const { recency, weak, strong } = parts(activity, weights, now)
  // Squared, so that the preferences make a clear difference.
  return (CHANCE + recency + weak + strong) ** 2
}

export function ago(at: number, now: number): string {
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0)
  const days = Math.round((midnight(now) - midnight(at)) / DAY)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.round(days / 7)} weeks ago`
  return `${Math.round(days / 30)} months ago`
}

export function reasonFor(activity: Activity, weights: Weights, now: number): string {
  if (activity.goal && !activity.goal.reached && weights.goal) return activity.goal.text
  if (!activity.known) return 'New to you'
  if (activity.lastAt === null) return 'Added, but not played yet'
  const last = `last practiced ${ago(activity.lastAt, now)}`
  const { recency, weak, strong } = parts(activity, weights, now)
  if (activity.skill === null || (recency >= weak && recency >= strong)) return last[0]!.toUpperCase() + last.slice(1)
  return weak >= strong ? `Could use work: ${activity.skillText}` : `Keeping it up: ${activity.skillText}`
}

function choose<T>(items: readonly T[], weight: (item: T) => number, rng: Rng): T {
  const weights = items.map(weight)
  let at = rng() * weights.reduce((a, b) => a + b, 0)
  return items.find((_, i) => (at -= weights[i]!) < 0) ?? items.at(-1)!
}

function pick(pool: readonly Activity[], weights: Weights, now: number, rng: Rng, before?: SessionModule): Activity | undefined {
  if (pool.length === 0) return undefined
  const goals = pool.filter((a) => a.goal && !a.goal.reached && (a.module !== before || pool.every((p) => p.module === before)))
  if (goals.length > 0 && weights.goal) {
    const urgency = Math.max(...goals.map((a) => a.goal!.urgency))
    if (rng() < SHARE_GOALS * urgency * (weights.goal / MAX_WEIGHT)) return choose(goals, (a) => a.goal!.urgency ** 2, rng)
  }
  const known = pool.filter((a) => a.known)
  const fresh = pool.filter((a) => !a.known)
  const from = fresh.length > 0 && (known.length === 0 || rng() < SHARE_NEW) ? fresh : known
  // The module comes first, or fifty songs would crowd out five quizzes.
  const modules = [...new Set(from.map((a) => a.module))]
  const others = modules.length > 1 ? modules.filter((m) => m !== before) : modules
  const average = (m: SessionModule) => {
    const list = from.filter((a) => a.module === m)
    return list.reduce((sum, a) => sum + weightOf(a, weights, now), 0) / list.length
  }
  const module = choose(others, average, rng)
  return choose(from.filter((a) => a.module === module), (a) => weightOf(a, weights, now), rng)
}

function allowed(block: Block, activity: Activity): boolean {
  const { source } = block
  if (source.type === 'activity') return activity.id === source.id
  return (source.modules.length === 0 || source.modules.some((m) => placeOf(m) === placeOf(activity.module))) && (activity.known || block.includeNew)
    && !block.skip?.includes(partOf(activity))
}

function fillBlock(block: Block, activities: readonly Activity[], usedElsewhere: ReadonlySet<string>, weights: Weights,
  now: number, rng: Rng): Step[] {
  const pool = activities.filter((a) => allowed(block, a))
  const make = (activity: Activity, seconds: number, plays: number | null, reason = reasonFor(activity, weights, now)): Step =>
    ({ id: `${block.id}/${activity.id}`, blockId: block.id, activity, seconds, plays, reason, locked: false })
  const each = (a: Activity) => (a.module === 'song' ? a.playSeconds * block.songPlays
    : block.minutesEach === null ? usualSeconds(a.module) : block.minutesEach * 60)

  if (block.source.type === 'activity') {
    const activity = pool[0]
    if (!activity) return []
    const chosen = 'You chose this'
    if (block.unit === 'minutes') return [make(activity, block.amount * 60, null, chosen)]
    return activity.module === 'song'
      ? [make(activity, activity.playSeconds * block.amount, block.amount, chosen)]
      : [make(activity, each(activity) * block.amount, null, chosen)]
  }

  const steps: Step[] = []
  let left = block.unit === 'minutes' ? block.amount * 60 : Infinity
  while (block.unit === 'minutes' ? left > 0 : steps.length < block.amount) {
    const unused = pool.filter((a) => !steps.some((s) => s.activity.id === a.id))
    const elsewhere = unused.filter((a) => !usedElsewhere.has(a.id))
    // Repeating something from another block is better than leaving this one empty.
    const open = elsewhere.length > 0 || steps.length > 0 ? elsewhere : unused
    const fitting = open.filter((a) => a.module !== 'song' || each(a) <= left * 1.25)
    // A first song may be too long for the block; it is better than none.
    const activity = pick(fitting.length > 0 || steps.length > 0 ? fitting : open, weights, now, rng, steps.at(-1)?.activity.module)
    if (!activity) break
    const usual = each(activity)
    if (activity.module === 'song') steps.push(make(activity, usual, block.songPlays))
    // Too little left for another one, so this one gets it all.
    else steps.push(make(activity, left - usual < usual / 2 ? left : usual, null))
    left -= steps.at(-1)!.seconds
  }
  if (block.unit === 'activities' || left <= 0) return steps

  // Nothing else to choose, so what there is lasts longer.
  const timed = steps.filter((s) => s.plays === null)
  for (const s of timed) s.seconds += left / timed.length
  if (timed.length > 0) return steps
  for (let i = 0; steps.length > 0; i = (i + 1) % steps.length) {
    const song = steps[i]!
    if (song.activity.playSeconds > left * 1.25) break
    song.plays!++
    song.seconds += song.activity.playSeconds
    left -= song.activity.playSeconds
  }
  return steps
}

export function buildPlan(template: SessionTemplate, activities: readonly Activity[], now: number, rng: Rng) {
  const steps: Step[] = []
  const problems: Problem[] = []
  const weights = weightsOf(template)
  // Activities chosen by name are taken first, so that no other block picks them.
  const named = new Set(template.blocks.flatMap((b) => (b.source.type === 'activity' ? b.source.id : [])))
  template.blocks.forEach((block) => {
    const used = new Set([...named, ...steps.map((s) => s.activity.id)])
    const filled = fillBlock(block, activities, used, weights, now, rng)
    steps.push(...filled)
    if (filled.length === 0) {
      const newWouldHelp = !block.includeNew && activities.some((a) => allowed({ ...block, includeNew: true }, a))
      problems.push({ blockId: block.id, newWouldHelp })
    }
  })
  return { steps, problems }
}

/** Puts something else in the place of one step, or returns undefined if there is nothing else. */
export function swapStep(steps: readonly Step[], index: number, template: SessionTemplate, activities: readonly Activity[],
  now: number, rng: Rng): Step[] | undefined {
  const old = steps[index]!
  const block = template.blocks.find((b) => b.id === old.blockId)!
  const weights = weightsOf(template)
  const pool = activities.filter((a) => allowed(block, a) && !steps.some((s) => s.activity.id === a.id))
  const activity = pick(pool, weights, now, rng, steps[index - 1]?.activity.module)
  if (!activity) return undefined
  const isSong = activity.module === 'song'
  const step: Step = {
    ...old, id: `${block.id}/${activity.id}`, activity, reason: reasonFor(activity, weights, now),
    seconds: isSong ? activity.playSeconds * block.songPlays : old.seconds, plays: isSong ? block.songPlays : null,
  }
  return steps.with(index, step)
}

export function shuffleSteps(steps: readonly Step[], template: SessionTemplate, activities: readonly Activity[],
  now: number, rng: Rng): Step[] {
  return steps.reduce<Step[]>((all, step, i) =>
    (step.locked ? all : swapStep(all, i, template, activities, now, rng) ?? all), [...steps])
}

/** Shortens what is still to come if it no longer fits. Songs keep their full length. */
export function fitSteps(steps: readonly Step[], secondsLeft: number): Step[] {
  const sum = (list: readonly Step[]) => list.reduce((total, s) => total + s.seconds, 0)
  if (sum(steps) <= secondsLeft) return [...steps]
  const timed = steps.filter((s) => s.plays === null)
  const scale = Math.max(0, secondsLeft - sum(steps.filter((s) => s.plays !== null))) / sum(timed)
  return steps.map((s) => (s.plays !== null ? s
    : { ...s, seconds: Math.max(Math.min(s.seconds, SHORTEST), s.seconds * scale) }))
}
