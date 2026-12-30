import type { MediaItem } from '../library/media'
import { MODULES } from '../quiz/modules'
import type { Rng } from '../quiz/types'
import type { Scored } from '../stats/stats'
import type { CustomPattern } from '../technique/customPattern'
import { TECHNIQUE_EXERCISES } from '../technique/exercises'
import type { Rated } from '../technique/history'
import { findPattern, PATTERN_SECTIONS, sectionOf } from '../technique/library'
import { CAGED_SHAPES, hasSevenNotes, scalePatternId, SYSTEMS } from '../technique/scalePatterns'
import { COMMON_ROOTS } from '../theory/notes'
import { describeGoal, goalStatus, withUnit, type Goal, type GoalStatus } from './goals'
import type { SessionRecord } from './record'

export const SESSION_MODULES = [
  { id: 'ear', title: 'Ear training' }, { id: 'fretboard', title: 'Fretboard' }, { id: 'theory', title: 'Theory' },
  { id: 'technique', title: 'Technique' }, { id: 'song', title: 'Songs' }, { id: 'lick', title: 'Licks' },
  { id: 'improv', title: 'Improv' },
] as const
export type SessionModule = (typeof SESSION_MODULES)[number]['id']

export const moduleTitle = (id: SessionModule) => SESSION_MODULES.find((m) => m.id === id)!.title
export const isQuiz = (id: SessionModule) => MODULES.some((m) => m.id === id)

/** The kinds of things in a module that a block can leave out: quizzes, or sections of Technique. Songs, licks and improv have none. */
export function partsOf(module: SessionModule): { id: string; title: string }[] {
  const parts = module === 'technique' ? PATTERN_SECTIONS : MODULES.find((m) => m.id === module)?.exercises ?? []
  return parts.map(({ id, title }) => ({ id: `${module}/${id}`, title }))
}

/** Which of the parts above an activity belongs to */
export const partOf = ({ id, module, itemId }: Pick<Activity, 'id' | 'module' | 'itemId'>) =>
  (module === 'technique' ? `technique/${sectionOf(itemId)}` : id)

/** Anything a session can ask for, with what is known about how it has been going. */
export interface Activity {
  /** Module and item, such as "ear/interval" */
  id: string
  module: SessionModule
  itemId: string
  title: string
  /** Practiced before, or added by the user. Everything else is "new". */
  known: boolean
  lastAt: number | null
  /** 0 to 1; null if there are no results yet */
  skill: number | null
  skillText: string
  /** For songs, a guess at how long one play takes */
  playSeconds: number
  goal?: GoalStatus & { by: string | null; text: string }
}

/** Results older than this many are no longer a sign of how things are going */
const RECENT_ANSWERS = 30
const RECENT_RATINGS = 5
const TYPICAL_SONG = 240
/** Practice shorter than this does not count as having done something */
const MIN_PRACTICE = 30
const NEW_SCALES = 3

export interface ActivityData {
  /** By exercise id */
  attempts: ReadonlyMap<string, readonly Scored[]>
  ratings: readonly (Rated & { module: string; itemId: string })[]
  plays: readonly { itemId: string; at: number; module?: string }[]
  media: readonly MediaItem[]
  custom: readonly CustomPattern[]
  /** Saved speeds in percent, by media item id */
  speeds: ReadonlyMap<string, number>
  sessions: readonly SessionRecord[]
  /** By activity id */
  goals?: ReadonlyMap<string, Goal>
}

const latest = (times: readonly number[]) => times.reduce<number | null>((a, b) => (a === null || b > a ? b : a), null)

function newScaleIds(practiced: ReadonlySet<string>, rng: Rng): string[] {
  const any = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]!
  const found = new Set<string>()
  for (let tries = 0; found.size < NEW_SCALES && tries < 50; tries++) {
    const scale = any(['ionian', 'aeolian', 'dorian', 'mixolydian', 'minorPentatonic', 'majorPentatonic', 'blues'])
    const system = hasSevenNotes(scale) ? any(SYSTEMS).id : 'caged'
    const id = scalePatternId({
      scale, system, root: any(COMMON_ROOTS), position: Math.floor(rng() * (system === 'caged' ? CAGED_SHAPES.length : 7)),
      sequence: 'straight', perBeat: 2, articulation: 'picked', start: 'lowest',
    })
    if (!practiced.has(id)) found.add(id)
  }
  return [...found]
}

export function buildActivities(data: ActivityData, rng: Rng, now = Date.now()): Activity[] {
  const sessionTimes = new Map<string, number[]>()
  for (const step of data.sessions.flatMap((s) => s.steps)) {
    if (step.seconds < MIN_PRACTICE) continue
    const id = `${step.module}/${step.itemId}`
    sessionTimes.set(id, [...(sessionTimes.get(id) ?? []), step.endedAt])
  }
  const playsOf = (itemId: string) => data.plays.filter((p) => p.itemId === itemId).map((p) => p.at)
  const timesOf = (id: string) => sessionTimes.get(id) ?? []

  const quizzes = MODULES.flatMap((m) => m.exercises.map((e): Activity => {
    const id = `${m.id}/${e.id}`
    const attempts = [...(data.attempts.get(e.id) ?? [])].sort((a, b) => a.at - b.at)
    const recent = attempts.slice(-RECENT_ANSWERS)
    const skill = recent.length ? recent.filter((a) => a.correct).length / recent.length : null
    const lastAt = latest([...recent.map((a) => a.at), ...timesOf(id)])
    return {
      id, module: m.id as SessionModule, itemId: e.id, title: e.title, known: lastAt !== null, lastAt, skill,
      skillText: skill === null ? '' : `${Math.round(skill * 100)}% correct lately`, playSeconds: 0,
    }
  }))

  const rated = (module: SessionModule, itemId: string, plays: readonly number[]) => {
    const all = data.ratings.filter((r) => r.module === module && r.itemId === itemId).sort((a, b) => a.at - b.at)
    const recent = all.slice(-RECENT_RATINGS)
    const mean = (of: (r: Rated) => number) => (recent.length ? recent.reduce((sum, r) => sum + of(r), 0) / recent.length : null)
    const average = mean((r) => r.score)
    const goal = data.goals?.get(`${module}/${itemId}`)
    const unit = module === 'technique' ? 'BPM' as const : '%' as const
    // A pattern has no speed that counts as finished, unless there is a goal. Improvising is not about speed.
    const target = goal?.tempo ?? (module === 'song' || module === 'lick' ? 100 : null)
    const tempo = mean((r) => r.tempo)
    const pace = target === null || tempo === null ? 1 : Math.min(1, tempo / target)
    const status = goal && goalStatus(goal, all, now)
    return {
      id: `${module}/${itemId}`, module, itemId,
      lastAt: latest([...recent.map((r) => r.at), ...plays, ...timesOf(`${module}/${itemId}`)]),
      skill: average === null ? null : ((average - 1) / 9) * pace,
      skillText: average === null ? '' : `average score ${average.toFixed(1)}${pace < 1 ? ` at ${withUnit(Math.round(tempo!), unit)}` : ''} lately`,
      ...(status && { goal: { ...status, by: goal.by, text: describeGoal(goal, status, unit, now) } }),
    }
  }

  const practiced = new Set([
    ...data.ratings.filter((r) => r.module === 'technique').map((r) => r.itemId),
    ...data.plays.filter((p) => p.module === 'technique').map((p) => p.itemId),
    ...[...sessionTimes.keys()].filter((id) => id.startsWith('technique/')).map((id) => id.slice('technique/'.length)),
  ])
  const wanted = [...(data.goals?.keys() ?? [])].filter((id) => id.startsWith('technique/')).map((id) => id.slice('technique/'.length))
  const patternIds = new Set([
    ...practiced, ...wanted, ...data.custom.map((c) => `custom|${c.id}`),
    ...TECHNIQUE_EXERCISES.flatMap((g) => g.patterns.map((p) => p.id)), ...newScaleIds(practiced, rng),
  ])
  const patterns = [...patternIds].flatMap((itemId): Activity[] => {
    const pattern = findPattern(itemId, data.custom)
    if (!pattern) return []
    const known = practiced.has(itemId) || wanted.includes(itemId) || itemId.startsWith('custom|')
    return [{ ...rated('technique', itemId, playsOf(itemId)), title: pattern.name, known, playSeconds: 0 }]
  })

  const media = data.media.map((m): Activity => {
    const length = m.end === null ? TYPICAL_SONG : m.end - (m.start ?? 0)
    return {
      ...rated(m.kind, m.id, playsOf(m.id)),
      title: [m.title || 'Untitled', m.artist].filter(Boolean).join(' – '), known: true,
      playSeconds: (length * 100) / (data.speeds.get(m.id) ?? 100),
    }
  })
  return [...quizzes, ...patterns, ...media]
}
