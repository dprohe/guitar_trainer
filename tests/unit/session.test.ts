import { describe, expect, it } from 'vitest'
import type { MediaItem } from '../../src/core/library/media'
import { buildActivities, partOf, partsOf, SESSION_MODULES, type Activity, type ActivityData, type SessionModule } from '../../src/core/session/activities'
import { ago, buildPlan, fitSteps, reasonFor, shuffleSteps, swapStep, weightOf } from '../../src/core/session/plan'
import { duringStep, totalSeconds } from '../../src/core/session/record'
import { checkTemplate, DEFAULT_WEIGHTS, describeBlock, newBlock, STARTERS, withStarters, type Block, type SessionTemplate } from '../../src/core/session/template'

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date(2026, 5, 15, 12).getTime()

/** Repeatable random numbers. */
function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}
const activity = (module: SessionModule, n: number | string, part: Partial<Activity> = {}): Activity => ({
  id: `${module}/${n}`, module, itemId: String(n), title: `${module} ${n}`, known: true, lastAt: NOW - 5 * DAY, skill: 0.5,
  skillText: 'x', playSeconds: module === 'song' ? 240 : 0, ...part,
})
const many = (module: SessionModule, count: number, part: Partial<Activity> = {}) =>
  Array.from({ length: count }, (_, i) => activity(module, i, part))
const template = (...blocks: Partial<Block>[]): SessionTemplate => ({
  id: 't', name: 'T', weights: DEFAULT_WEIGHTS, updatedAt: 0, blocks: blocks.map((b, i) => ({ ...newBlock(String(i)), ...b })),
})
const from = (...modules: SessionModule[]) => ({ source: { type: 'modules' as const, modules } })

describe('planning', () => {
  it('fills an hour as asked, without repeating anything', () => {
    const all = [...many('technique', 10), ...many('improv', 10), ...many('song', 20)]
    for (let seed = 0; seed < 50; seed++) {
      const { steps, problems } = buildPlan(STARTERS.find((s) => s.id === 'starter-60')!, all, NOW, seeded(seed))
      expect(problems).toEqual([])
      const minutes = (m: SessionModule) => totalSeconds(steps.filter((s) => s.activity.module === m)) / 60
      expect(minutes('technique')).toBe(15)
      expect(minutes('improv')).toBe(15)
      expect(Math.abs(minutes('song') - 30)).toBeLessThanOrEqual(2)
      expect(new Set(steps.map((s) => s.activity.id)).size).toBe(steps.length)
    }
  })
  it('spends longer on what there is when there is little to choose from', () => {
    const one = buildPlan(template(from('lick')), many('lick', 1), NOW, seeded(1)).steps
    expect(one.map((s) => s.seconds)).toEqual([900])
    const songs = buildPlan(template({ ...from('song'), amount: 30 }), many('song', 2), NOW, seeded(1)).steps
    expect(songs).toHaveLength(2)
    expect(songs.reduce((n, s) => n + s.plays!, 0)).toBe(7)
  })
  it('still offers a song that is longer than its block', () => {
    const { steps } = buildPlan(template({ ...from('song'), amount: 5 }), [activity('song', 1, { playSeconds: 900 })], NOW, seeded(1))
    expect(steps).toMatchObject([{ plays: 1, seconds: 900 }])
  })
  it('only uses new things when asked, and then not too many', () => {
    const all = [...many('technique', 30), ...Array.from({ length: 30 }, (_, i) => activity('technique', `n${i}`, { known: false, lastAt: null, skill: null }))]
    const share = (includeNew: boolean) => {
      const steps = Array.from({ length: 100 }, (_, i) => buildPlan(template({ ...from('technique'), includeNew }), all, NOW, seeded(i)).steps).flat()
      return steps.filter((s) => !s.activity.known).length / steps.length
    }
    expect(share(false)).toBe(0)
    expect(share(true)).toBeGreaterThan(0.15)
    expect(share(true)).toBeLessThan(0.35)
  })
  it('says which blocks have nothing to choose from', () => {
    const fresh = many('technique', 3, { known: false })
    const { steps, problems } = buildPlan(template(from('technique'), from('improv')), fresh, NOW, seeded(1))
    expect(steps).toEqual([])
    expect(problems).toEqual([{ blockId: '0', newWouldHelp: true }, { blockId: '1', newWouldHelp: false }])
  })
  it('keeps modules balanced and varied', () => {
    const all = [...many('song', 50, { playSeconds: 180 }), ...many('ear', 3), ...many('theory', 3)]
    const steps = Array.from({ length: 100 }, (_, i) => buildPlan(template({ amount: 15 }), all, NOW, seeded(i)).steps)
    const flat = steps.flat()
    expect(flat.filter((s) => s.activity.module === 'song').length / flat.length).toBeLessThan(0.5)
    for (const plan of steps) plan.slice(1).forEach((s, i) => expect(s.activity.module).not.toBe(plan[i]!.activity.module))
  })
  it('does chosen activities as asked and keeps them out of other blocks', () => {
    const all = [...many('technique', 4), ...many('song', 2)]
    const { steps } = buildPlan(template(from('technique'),
      { source: { type: 'activity', id: 'technique/2', title: '' }, amount: 7 },
      { source: { type: 'activity', id: 'song/1', title: '' }, unit: 'activities', amount: 3 }), all, NOW, seeded(3))
    expect(steps.slice(-2)).toMatchObject([
      { activity: { id: 'technique/2' }, seconds: 420, plays: null, reason: 'You chose this' },
      { activity: { id: 'song/1' }, plays: 3 },
    ])
    expect(steps.filter((s) => s.activity.id === 'technique/2')).toHaveLength(1)
  })
  it('never chooses what a block leaves out, also when swapping and shuffling', () => {
    const none = { attempts: new Map(), ratings: [], plays: [], media: [], custom: [], speeds: new Map(), sessions: [] }
    const all = buildActivities(none, seeded(1))
    const skip = ['ear/pitch', 'technique/scales', 'technique/Spider']
    const plan = template({ includeNew: true, amount: 60, skip }, { ...from('ear'), includeNew: true })
    const seen = new Set<string>()
    for (let seed = 0; seed < 60; seed++) {
      const { steps } = buildPlan(plan, all, NOW, seeded(seed))
      const shuffled = shuffleSteps(steps, plan, all, NOW, seeded(seed + 99))
      for (const s of [...steps, ...shuffled]) {
        if (s.blockId === '0') expect(skip).not.toContain(partOf(s.activity))
        else seen.add(s.activity.id)
      }
    }
    // Only that block leaves it out.
    expect(seen).toContain('ear/pitch')
  })
  it('still does something chosen by name, and says when new things would help', () => {
    const pitch = activity('ear', 'pitch')
    const { steps, problems } = buildPlan(template({ source: { type: 'activity', id: 'ear/pitch', title: '' }, skip: ['ear/pitch'] },
      { ...from('ear'), skip: ['ear/pitch'] }), [pitch, activity('ear', 'chord', { known: false })], NOW, seeded(1))
    expect(steps.map((s) => s.activity.id)).toEqual(['ear/pitch'])
    expect(problems).toEqual([{ blockId: '1', newWouldHelp: true }])
  })
  it('can count activities instead of minutes', () => {
    const { steps } = buildPlan(template({ ...from('ear'), unit: 'activities', amount: 3, minutesEach: 2 }), many('ear', 5), NOW, seeded(1))
    expect(steps.map((s) => s.seconds)).toEqual([120, 120, 120])
  })
  it('swaps and shuffles, leaving locked steps alone', () => {
    const all = many('technique', 12)
    const plan = template(from('technique'))
    const { steps } = buildPlan(plan, all, NOW, seeded(1))
    const swapped = swapStep(steps, 1, plan, all, NOW, seeded(2))!
    expect(swapped[1]!.activity.id).not.toBe(steps[1]!.activity.id)
    expect([swapped[0], swapped[2]]).toEqual([steps[0], steps[2]])
    const shuffled = shuffleSteps(steps.with(0, { ...steps[0]!, locked: true }), plan, all, NOW, seeded(3))
    expect(shuffled[0]!.activity.id).toBe(steps[0]!.activity.id)
    expect(new Set(shuffled.map((s) => s.activity.id)).size).toBe(3)
    expect(totalSeconds(shuffled)).toBe(900)
    const mixed = [...many('ear', 5), ...many('fretboard', 5), ...many('theory', 5)]
    const varied = template({ amount: 9 })
    for (let seed = 0; seed < 30; seed++) {
      const modules = shuffleSteps(buildPlan(varied, mixed, NOW, seeded(seed)).steps, varied, mixed, NOW, seeded(seed + 99)).map((s) => s.activity.module)
      expect(modules[1]).not.toBe(modules[0])
      expect(modules[2]).not.toBe(modules[1])
    }
    expect(swapStep(steps, 0, plan, steps.map((s) => s.activity), NOW, seeded(1))).toBeUndefined()
  })
})

describe('weights and reasons', () => {
  const old = activity('lick', 'old', { lastAt: NOW - 30 * DAY, skill: 0.8 })
  const poor = activity('lick', 'poor', { lastAt: NOW - DAY, skill: 0.2, skillText: 'average score 2.8 lately' })
  const good = activity('lick', 'good', { lastAt: NOW - DAY, skill: 1, skillText: 'average score 10.0 lately' })
  it('follow the sliders', () => {
    const best = (recency: number, weak: number, strong: number) =>
      [old, poor, good].sort((a, b) => weightOf(b, { recency, weak, strong }, NOW) - weightOf(a, { recency, weak, strong }, NOW))[0]!.itemId
    expect([best(5, 0, 0), best(0, 5, 0), best(0, 0, 5)]).toEqual(['old', 'poor', 'good'])
  })
  it('explain the choice', () => {
    expect(reasonFor(old, DEFAULT_WEIGHTS, NOW)).toBe('Last practiced 4 weeks ago')
    expect(reasonFor(poor, DEFAULT_WEIGHTS, NOW)).toBe('Could use work: average score 2.8 lately')
    expect(reasonFor(good, DEFAULT_WEIGHTS, NOW)).toBe('Keeping it up: average score 10.0 lately')
    expect(reasonFor(activity('song', 1, { lastAt: null }), DEFAULT_WEIGHTS, NOW)).toBe('Added, but not played yet')
    expect(reasonFor(activity('ear', 1, { known: false }), DEFAULT_WEIGHTS, NOW)).toBe('New to you')
  })
  it('count calendar days', () => {
    expect([0, 0.6, 5, 21, 90].map((d) => ago(NOW - d * DAY, NOW))).toEqual(['today', 'yesterday', '5 days ago', '3 weeks ago', '3 months ago'])
  })
})

describe('running late', () => {
  const plan = buildPlan(template({ ...from('technique'), amount: 10 }, { ...from('song'), unit: 'activities', amount: 1 }),
    [...many('technique', 5), ...many('song', 2)], NOW, seeded(1)).steps
  it('shortens timed activities but not songs', () => {
    expect(fitSteps(plan, 540).map((s) => s.seconds)).toEqual([150, 150, 240])
  })
  it('changes nothing when there is time, and never goes below a minute', () => {
    expect(fitSteps(plan, 840)).toEqual(plan)
    expect(fitSteps(plan, 0).map((s) => s.seconds)).toEqual([60, 60, 240])
  })
})

describe('activities', () => {
  const song: MediaItem = {
    id: 's', kind: 'song', title: 'Tune', artist: 'Band', genre: '', tags: [], folder: '', bpm: null,
    source: { type: 'youtube', videoId: 'x' }, start: 10, end: 110, createdAt: 0, updatedAt: 0,
  }
  const empty: ActivityData = {
    attempts: new Map(), ratings: [], plays: [], media: [], custom: [], speeds: new Map(), sessions: [],
  }
  const find = (data: Partial<ActivityData>, id: string) => buildActivities({ ...empty, ...data }, seeded(1)).find((a) => a.id === id)
  it('treats everything built in as new at first', () => {
    const all = buildActivities(empty, seeded(1))
    expect(all.length).toBeGreaterThan(20)
    expect(all.some((a) => a.known)).toBe(false)
    expect(all.filter((a) => a.itemId.startsWith('scale|'))).toHaveLength(3)
    expect(new Set(all.map((a) => a.id)).size).toBe(all.length)
  })
  it('all belong to a part that can be left out, except media', () => {
    const parts = SESSION_MODULES.flatMap((m) => partsOf(m.id).map((p) => p.id))
    expect(new Set(parts).size).toBe(parts.length)
    for (const a of buildActivities(empty, seeded(1))) expect(parts, a.title).toContain(partOf(a))
    expect(partsOf('song')).toEqual([])
    // Saved sessions refer to these.
    expect(parts).toMatchInlineSnapshot(`
      [
        "ear/interval",
        "ear/chord",
        "ear/scale",
        "ear/progression",
        "ear/pitch",
        "fretboard/fret-name",
        "fretboard/fret-find",
        "fretboard/fret-triad",
        "theory/theory-chord",
        "theory/theory-name-shape",
        "theory/theory-draw-shape",
        "theory/theory-scale",
        "theory/theory-missing",
        "theory/theory-write-scale",
        "theory/theory-write-chord",
        "theory/theory-key",
        "rhythm/rhythm-notes-hear",
        "rhythm/rhythm-notes-count",
        "calls/call-guitar",
        "technique/scales",
        "technique/chords",
        "technique/strumming",
        "technique/picking",
        "technique/Warm-ups",
        "technique/Spider",
        "technique/Diagonal spider",
        "technique/Alternate picking",
        "technique/Hammer-ons and pull-offs",
        "technique/custom",
      ]
    `)
  })
  it('reads answers, ratings and plays', () => {
    const answer = { itemId: 'P4', answerId: 'P4', responseMs: 1, dimensions: {} }
    expect(find({ attempts: new Map([['interval', [{ ...answer, correct: true, at: 5 }, { ...answer, correct: false, at: 9 }]]]) }, 'ear/interval'))
      .toMatchObject({ known: true, lastAt: 9, skill: 0.5, skillText: '50% correct lately' })
    expect(find({ ratings: [{ module: 'technique', itemId: 'spider-1234', tempo: 60, score: 10, at: 3 }] }, 'technique/spider-1234'))
      .toMatchObject({ known: true, lastAt: 3, skill: 1 })
    expect(find({ media: [song], plays: [{ itemId: 's', at: 7 }], speeds: new Map([['s', 50]]) }, 'song/s'))
      .toMatchObject({ known: true, lastAt: 7, skill: null, title: 'Tune – Band', playSeconds: 200 })
  })
  it('remembers unrated practice from earlier sessions', () => {
    const step = { module: 'technique' as const, itemId: 'spider-1234', title: '', startedAt: 0, endedAt: 400_000, seconds: 300 }
    const session = { id: 'x', profileId: 'p', deviceId: 'd', name: '', startedAt: 0, endedAt: 1, steps: [step] }
    expect(find({ sessions: [session] }, 'technique/spider-1234')).toMatchObject({ known: true, lastAt: 400_000 })
    expect(find({ sessions: [{ ...session, steps: [{ ...step, seconds: 5 }] }] }, 'technique/spider-1234')).toMatchObject({ known: false })
    expect(duringStep([{ at: -1 }, { at: 0 }, { at: 401_000 }, { at: 500_000 }], step)).toHaveLength(2)
  })
})

describe('templates', () => {
  it('describes blocks', () => {
    expect(STARTERS.find((s) => s.id === 'starter-60')!.blocks.map((b) => describeBlock(b))).toEqual(['Technique: 15 min', 'Improv: 15 min', 'Songs: 30 min'])
    expect(describeBlock({ ...newBlock('a'), unit: 'activities', amount: 1 })).toBe('Anything: 1 activity')
    const quizzes = newBlock('a', ['ear', 'theory'])
    expect(describeBlock({ ...quizzes, skip: ['ear/pitch', 'technique/scales'] })).toBe('Ear training, Theory without Single notes: 15 min')
    expect(describeBlock({ ...quizzes, skip: ['ear/pitch', 'ear/chord', 'ear/scale'] })).toBe('Ear training, Theory without 3 kinds: 15 min')
  })
  it('lets starters be changed and deleted', () => {
    const [first, second] = STARTERS
    const mine = { ...template({}), name: 'Mine' }
    const all = withStarters([mine, { ...first!, name: 'Changed' }, { ...second!, deleted: true }])
    expect(all.map((t) => t.name)).toEqual(['Changed', '1 hour', '2 hours', 'Mine'])
  })
  it('rejects unusable ones', () => {
    expect(() => checkTemplate({ ...template({}), name: ' ' })).toThrow('name')
    expect(() => checkTemplate(template())).toThrow('block')
    expect(() => checkTemplate(template({ amount: 0 }))).toThrow('whole number')
    const skip = partsOf('ear').map((p) => p.id)
    expect(() => checkTemplate(template({ ...from('ear'), skip }))).toThrow('at least one kind')
    expect(() => checkTemplate(template({ ...from('ear', 'song'), skip }))).not.toThrow()
  })
})
