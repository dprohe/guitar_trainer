import { describe, expect, it } from 'vitest'
import { Focus } from '../../src/core/quiz/focus'
import { MODULES } from '../../src/core/quiz/modules'
import { buildActivities, type Activity, type ActivityData } from '../../src/core/session/activities'
import { daySeconds, monthWeeks, practiceByDay } from '../../src/core/session/calendar'
import { describeGoal, goalStatus, type Goal } from '../../src/core/session/goals'
import { buildPlan } from '../../src/core/session/plan'
import { choosingOf, DEFAULT_WEIGHTS, newBlock, weightsOf, type SessionTemplate } from '../../src/core/session/template'
import type { MediaItem } from '../../src/core/library/media'

const DAY = 86_400_000
const NOW = new Date(2027, 1, 15, 12).getTime()
const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
const rated = (tempo: number, score: number, count = 3, at = NOW - DAY) => Array.from({ length: count }, () => ({ tempo, score, at }))
const goal = (part: Partial<Goal> = {}): Goal => ({ tempo: 100, score: 8, by: '2027-03-01', setAt: NOW - 14 * DAY, ...part })

describe('goals', () => {
  it('are reached after three good plays at the right speed', () => {
    expect(goalStatus(goal(), rated(100, 8, 2), NOW)).toMatchObject({ now: null, reached: false })
    expect(goalStatus(goal(), rated(100, 7), NOW).reached).toBe(false)
    expect(goalStatus(goal(), rated(90, 10), NOW)).toMatchObject({ now: 90, reached: false })
    expect(goalStatus(goal(), [...rated(100, 8, 2), ...rated(110, 9, 1)], NOW)).toMatchObject({ now: 100, reached: true, urgency: 0 })
  })
  it('become more urgent as the day comes closer, or when progress lags', () => {
    const urgency = (part: Partial<Goal>, ratings = rated(70, 9)) => goalStatus(goal(part), ratings, NOW).urgency
    expect(urgency({ by: '2027-02-17' })).toBeGreaterThan(urgency({ by: '2027-06-01' }))
    expect(urgency({}, rated(60, 9))).toBeGreaterThan(urgency({}, rated(95, 9)))
    expect(urgency({ by: null })).toBe(0.5)
    expect(urgency({ by: '2027-02-01' })).toBeLessThanOrEqual(1)
  })
  it('say how things stand', () => {
    const text = (g: Goal, r = rated(80, 9)) => describeGoal(g, goalStatus(g, r, NOW), '%', NOW)
    expect(text(goal())).toBe('Goal: 100% by March 1, now at 80%')
    expect(text(goal({ by: '2028-03-01' }))).toBe('Goal: 100% by March 1, 2028, now at 80%')
    expect(text(goal({ by: null }), [])).toBe('Goal: 100%, just started')
    expect(goalStatus(goal(), [], NOW).daysLeft).toBe(14)
  })
})

const media = (id: string, kind: MediaItem['kind'] = 'lick'): MediaItem => ({
  id, kind, title: id, artist: '', genre: '', tags: [], folder: '', bpm: null, source: { type: 'youtube', videoId: 'x' },
  start: 0, end: 60, createdAt: 0, updatedAt: 0,
})
const data = (part: Partial<ActivityData>): ActivityData =>
  ({ attempts: new Map(), ratings: [], plays: [], media: [], custom: [], speeds: new Map(), sessions: [], ...part })
const template = (part: Partial<SessionTemplate> = {}): SessionTemplate => ({
  id: 't', name: 'T', weights: DEFAULT_WEIGHTS, updatedAt: 0,
  blocks: [{ ...newBlock('a', ['lick']), unit: 'activities', amount: 1 }], ...part,
})

describe('choosing for a session', () => {
  const items = Array.from({ length: 20 }, (_, i) => media(`l${i}`))
  const ratings = items.flatMap((m) => rated(70, 8).map((r) => ({ ...r, module: 'lick', itemId: m.id })))
  const activities = (g: Goal) => buildActivities(data({ media: items, ratings, goals: new Map([['lick/l3', g]]) }), rng(1), NOW)
  const share = (from: Activity[], t = template()) => {
    const next = rng(7)
    return Array.from({ length: 600 }, () => buildPlan(t, from, NOW, next).steps[0]!.activity.itemId).filter((id) => id === 'l3').length / 600
  }
  it('often picks a goal, but leaves room for other things', () => {
    const urgent = share(activities(goal({ by: '2027-02-16' })))
    expect(urgent).toBeGreaterThan(0.45)
    expect(urgent).toBeLessThan(0.8)
    expect(share(activities(goal({ by: null })))).toBeLessThan(urgent)
    expect(share(activities(goal({ tempo: 70 })))).toBeLessThan(0.15)
  })
  it('lets goals and all other weights be switched off', () => {
    const all = activities(goal({ by: '2027-02-16' }))
    expect(share(all, template({ choosing: 'custom', weights: { ...DEFAULT_WEIGHTS, goal: 0 } }))).toBeLessThan(0.15)
    expect(share(all, template({ choosing: 'equal' }))).toBeLessThan(0.15)
  })
  it('names the goal as the reason', () => {
    const only = activities(goal()).filter((a) => a.itemId === 'l3')
    expect(buildPlan(template(), only, NOW, rng(1)).steps[0]!.reason).toBe('Goal: 100% by March 1, now at 70%')
  })
  it('keeps sliders that were moved in an older version', () => {
    const old = { recency: 0, weak: 5, strong: 0 }
    expect(choosingOf({ weights: old })).toBe('custom')
    expect(weightsOf({ weights: old })).toEqual({ ...old, goal: 5 })
    expect(choosingOf({ weights: { recency: 4, weak: 3, strong: 1 } })).toBe('auto')
  })
  it('sees that a slow song is not finished', () => {
    const find = (tempo: number, kind: 'song' | 'improv') => buildActivities(data({
      media: [media('m', kind)], ratings: rated(tempo, 10).map((r) => ({ ...r, module: kind, itemId: 'm' })),
    }), rng(1), NOW).find((a) => a.itemId === 'm')!
    expect(find(60, 'song')).toMatchObject({ skill: 0.6, skillText: 'average score 10.0 at 60% lately' })
    expect(find(100, 'song')).toMatchObject({ skill: 1, skillText: 'average score 10.0 lately' })
    expect(find(60, 'improv').skill).toBe(1)
  })
  it('knows a pattern that was played without a rating', () => {
    const all = buildActivities(data({ plays: [{ module: 'technique', itemId: 'spider-1234', at: 7 }] }), rng(1), NOW)
    expect(all.find((a) => a.itemId === 'spider-1234')).toMatchObject({ known: true, lastAt: 7, skill: null })
  })
  it('knows a pattern that has a goal but was never played', () => {
    const all = buildActivities(data({ goals: new Map([['technique/spider-1234', goal({ tempo: 120 })]]) }), rng(1), NOW)
    expect(all.find((a) => a.itemId === 'spider-1234')).toMatchObject({ known: true, goal: { text: 'Goal: 120 BPM by March 1, just started' } })
  })
})

describe('weak spots in quizzes', () => {
  const answer = (itemId: string, correct: boolean, responseMs = 1000, dimensions = {}) => ({ itemId, correct, responseMs, dimensions })
  const interval = MODULES[0]!.exercises.find((e) => e.id === 'interval')!
  const settings = { ...interval.defaults, items: ['P4', 'P5', 'M3', 'm3'] }
  const counts = (focus: Focus) => {
    const next = rng(3)
    const found: Record<string, number> = {}
    for (let i = 0; i < 2000; i++) {
      const { itemId } = focus.choose(() => interval.generate(settings, next), next)
      found[itemId] = (found[itemId] ?? 0) + 1
    }
    return found
  }
  it('come up more often, and the rest still comes up', () => {
    const found = counts(new Focus(Array.from({ length: 15 }, () => [answer('P4', false), answer('P5', true), answer('M3', true), answer('m3', true)]).flat()))
    expect(found.P4! / 2000).toBeGreaterThan(0.4)
    for (const id of ['P5', 'M3', 'm3']) expect(found[id]! / 2000).toBeGreaterThan(0.1)
  })
  it('are not made up without answers', () => {
    for (const n of Object.values(counts(new Focus()))) expect(n / 2000).toBeCloseTo(0.25, 1)
  })
  it('include slow answers and places on the neck', () => {
    const focus = new Focus(Array.from({ length: 10 }, () => [
      answer('C', true, 1000, { string: '1' }), answer('D', true, 1000, { string: '1' }), answer('E', true, 3000, { string: '1' }), answer('F', false, 1000, { string: '6' }),
    ]).flat())
    const weight = (itemId: string, string: string) => focus.weight({ itemId, dimensions: { string } })
    expect(weight('E', '1')).toBeGreaterThan(weight('C', '1'))
    expect(weight('C', '6')).toBeGreaterThan(weight('C', '1'))
  })
  it('can be looked for without a noticeable wait', () => {
    for (const e of MODULES.flatMap((m) => m.exercises)) {
      const all = { ...e.defaults, items: e.presets.at(-1)!.items }
      const focus = new Focus(Array.from({ length: 2000 }, (_, i) => answer(all.items[i % all.items.length]!, i % 3 > 0)))
      const start = performance.now()
      for (let i = 0; i < 10; i++) focus.choose(() => e.generate(all, Math.random), Math.random)
      const each = (performance.now() - start) / 10
      if (each > 10) console.log(`${e.id}: ${each.toFixed(0)} ms`)
      expect(each, e.id).toBeLessThan(100)
    }
  })
})

describe('calendar', () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2027, 1, day, hour, minute).getTime()
  const step = { module: 'technique' as const, itemId: 'x', title: '', startedAt: at(3, 18), endedAt: at(3, 18, 10), seconds: 500 }
  const session = { id: 's', profileId: 'p', deviceId: 'd', name: '', startedAt: 0, endedAt: 0, steps: [step] }
  it('counts practice in and outside sessions once', () => {
    const days = practiceByDay({
      sessions: [session],
      plays: [
        { module: 'technique', at: at(3, 18, 10) + 500, seconds: 400 }, { module: 'technique', at: at(3, 20), seconds: 60 },
        { module: 'song', at: at(3, 18, 5), seconds: 30 },
      ],
      answers: [
        { module: 'ear', at: at(4, 9), responseMs: 5000 }, { module: 'ear', at: at(4, 9) + 20_000, responseMs: 3000 },
        { module: 'ear', at: at(4, 12), responseMs: 900_000 }, { module: 'theory', at: at(4, 12, 1), responseMs: 2000 },
      ],
    })
    expect(days.get('2027-02-03')).toEqual({ technique: 560, song: 30 })
    expect(days.get('2027-02-04')).toEqual({ ear: 5 + 20 + 60, theory: 2 })
    expect(daySeconds(days.get('2027-02-04'))).toBe(87)
    expect(daySeconds(undefined)).toBe(0)
  })
  it('stays quick after years of practice', () => {
    const steps = Array.from({ length: 5000 }, (_, i) => ({ ...step, startedAt: i * 600_000, endedAt: i * 600_000 + 300_000 }))
    const answers = Array.from({ length: 100_000 }, (_, i) => ({ module: 'ear' as const, at: i * 30_000, responseMs: 2000 }))
    const start = performance.now()
    practiceByDay({ sessions: [{ ...session, steps }], plays: [], answers })
    expect(performance.now() - start).toBeLessThan(3000)
  })
  it('lays out months from any first day of the week', () => {
    const sunday = monthWeeks(2027, 1, 0)
    expect(sunday[0]).toEqual([null, '2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-06'])
    expect(monthWeeks(2027, 1, 1)).toHaveLength(4)
    expect(monthWeeks(2028, 1, 1).flat().filter(Boolean)).toHaveLength(29)
  })
})
