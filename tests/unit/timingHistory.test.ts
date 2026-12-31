import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { comparisonsIn, describeTiming, drumGroups, stringGroups, timingByDay, TimingLog, type SavedTiming } from '../../src/core/technique/timingHistory'
import { TrainerDb } from '../../src/data/db'
import { Repository } from '../../src/data/repository'

const day = (n: number) => new Date(2027, 0, n, 12).getTime()
/** 20 strokes of each hand, the left one later by so many milliseconds, and all of them by `both` */
const hands = (left: number, both = 0, tempo = 100): SavedTiming => {
  const log = new TimingLog()
  for (let i = 0; i < 20; i++) {
    const wobble = i % 2 ? 5 : -5
    log.add(tempo, [{ late: both + wobble, groups: ['hand:R'] }, { late: both + left + wobble, groups: ['hand:L'] }])
  }
  return { instrument: 'drums', rows: log.take() }
}

describe('timing over time', () => {
  it('names groups that never change, since they are saved', () => {
    expect(drumGroups({ beat: 0, drum: 'snare', touch: 'normal', hand: 'L' })).toEqual(['drum:snare', 'hand:L'])
    expect(stringGroups({ beat: 0, duration: 1, string: 1, fret: 0, stroke: 'up' })).toEqual(['stroke:up', 'picked'])
    expect(stringGroups({ beat: 0, duration: 1, string: 1, fret: 2, slur: 'h', finger: 'm' })).toEqual(['finger:m', 'slur'])
  })
  it('adds up sums for each tempo, and begins anew after they are taken', () => {
    const log = new TimingLog()
    log.add(100, [{ late: 10, groups: ['a'] }, { late: -4, groups: [] }])
    log.add(110, [{ late: 3, groups: [] }])
    expect(log.take()).toEqual([{ tempo: 100, groups: { all: [2, 6, 116], a: [1, 10, 100] } }, { tempo: 110, groups: { all: [1, 3, 9] } }])
    expect(log.take()).toEqual([])
  })
  it('compares only within one exercise, so that a new delay or tempo does not matter', () => {
    const saved = [{ at: day(1), timing: hands(30, 0) }, { at: day(1), timing: hands(30, 80, 140) }, { at: day(3), timing: hands(10) }]
    const [even, left] = comparisonsIn(saved)
    expect([even!.id, left!.id]).toEqual(['even', 'hands'])
    expect(timingByDay(saved, left!)).toEqual([{ day: '2027-01-01', value: 30, notes: 40 }, { day: '2027-01-03', value: 10, notes: 20 }])
    // Half of the 30 ms, and the wobble of 5, but nothing of the 80 ms between the two exercises
    expect(timingByDay(saved, even!)[0]!.value).toBeCloseTo(Math.sqrt(15 ** 2 + 5 ** 2), 5)
  })
  it('says how the first days differ from the latest', () => {
    const told = (all: number[]) => {
      const saved = all.map((ms, i) => ({ at: day(i + 1), timing: hands(ms) }))
      return describeTiming(comparisonsIn(saved)[1]!, timingByDay(saved, comparisonsIn(saved)[1]!))
    }
    expect(told([34, 30, 20, 14, 12, 12])).toBe('Your left hand comes about 12 ms later than your right hand. At first it was 32 ms later, so it is getting better.')
    expect(told([10, 20, 30])).toContain('it has grown')
    expect(told([20, 40, 21])).toContain('much the same')
    expect(told([2, 40, -1])).toContain('comes together with your right hand')
    expect(told([20])).toContain('Practice on a few more days')
  })
  it('leaves out days with too few notes', () => {
    const log = new TimingLog()
    log.add(100, Array.from({ length: 11 }, () => ({ late: 5, groups: ['hand:L'] })))
    expect(comparisonsIn([{ at: day(1), timing: { instrument: 'drums', rows: log.take() } }])).toEqual([])
  })
  it('is saved with the time spent, and goes along when syncing', async () => {
    const [phone, computer] = [new Repository(new TrainerDb(crypto.randomUUID())), new Repository(new TrainerDb(crypto.randomUUID()))]
    const { active } = await phone.loadProfiles()
    await phone.addPlay({ profileId: active.id, module: 'technique', itemId: 'x', seconds: 60, timing: hands(30) })
    await computer.receive(await phone.allTables())
    expect((await computer.plays(active.id))[0]!.timing).toEqual(hands(30))
  })
})
