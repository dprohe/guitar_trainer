import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { KEEP_LATEST, LEAD_IN, listeningGain, marksWithin, repeatAt, repeatsOf, type Take } from '../../src/core/recording/take'
import { joinProfiles, unknownProfiles } from '../../src/core/sync/merge'
import { TrainerDb } from '../../src/data/db'
import { Repository } from '../../src/data/repository'

const take = (id: string, at: number, more: Partial<Take> = {}): Take => ({
  id, profileId: 'p', module: 'song', itemId: 'x', at, seconds: 10, unit: '%', shift: 0, peaks: [], scores: {}, kept: false,
  marks: [{ at: 1, tempo: 80 }, { at: 4, tempo: 80 }, { at: 7, tempo: 85 }], ...more,
})
const sound = () => new Blob(['sound'], { type: 'audio/mp4' })
const device = () => new Repository(new TrainerDb(crypto.randomUUID()))

it('splits a recording into repeats and moves them together, but never outside it', () => {
  expect(repeatsOf(take('a', 1)).map((r) => [r.from, r.to, r.tempo])).toEqual([[1, 4, 80], [4, 7, 80], [7, 10, 85]])
  expect(repeatsOf(take('a', 1, { shift: -1.5 })).map((r) => [r.from, r.to])).toEqual([[0, 2.5], [2.5, 5.5], [5.5, 10]])
  expect(repeatsOf(take('a', 1, { shift: 5 })).map((r) => [r.from, r.to])).toEqual([[6, 9], [9, 10], [10, 10]])
  const repeats = repeatsOf(take('a', 1))
  expect([0, 1, 3.9, 4, 9].map((t) => repeatAt(repeats, t)!.number)).toEqual([1, 1, 1, 2, 3])
})
it('leaves out marks of earlier playing and has at least one repeat', () => {
  const marks = [{ at: -20, tempo: 60 }, { at: 0.9, tempo: 70 }, { at: 5, tempo: 70 }, { at: 11, tempo: 70 }]
  expect(marksWithin(marks, 10, 50)).toEqual(marks.slice(1, 3))
  expect(marksWithin([], 10, 50)).toEqual([{ at: LEAD_IN, tempo: 50 }])
})
it('makes quiet recordings louder, but not silence', () => {
  expect(listeningGain([0.1, 0.3])).toBeCloseTo(3)
  expect(listeningGain([0.02])).toBe(12)
  expect(listeningGain([0.001])).toBe(1)
  expect(listeningGain(Array(300_000).fill(0.9))).toBeCloseTo(1)
})
it('keeps the last few recordings of each item and those marked to keep', async () => {
  const repo = device()
  await repo.addTake(take('best', 1), sound())
  await repo.updateTake('best', { kept: true })
  await repo.addTake(take('other', 1, { itemId: 'y' }), sound())
  for (let i = 0; i < KEEP_LATEST + 2; i++) await repo.addTake(take(`t${i}`, 10 + i), sound())
  expect((await repo.takes('p', 'x')).map((t) => t.id)).toEqual(['t4', 't3', 't2', 'best'])
  expect(await repo.takes('p', 'y')).toHaveLength(1)
  await expect(repo.sound('t0')).rejects.toThrow('no longer')
  await expect(repo.sound('best')).resolves.toBeDefined()
  await repo.deleteMedia('x')
  expect(await repo.takes('p', 'x')).toEqual([])
  await expect(repo.sound('best')).rejects.toThrow()
})
it('does not sync recordings, but keeps them with a profile that is joined to another', async () => {
  const [phone, computer] = [device(), device()]
  const { active: stays } = await computer.loadProfiles()
  await new Promise((r) => setTimeout(r, 5))
  const { active: goes } = await phone.loadProfiles()
  await phone.addTake(take('a', 1, { profileId: goes.id }), sound())
  const [mine, theirs] = [await phone.allTables(), await computer.allTables()]
  expect(mine).not.toHaveProperty('takes')
  const unknown = unknownProfiles(mine, theirs)
  await phone.receive(joinProfiles(theirs, unknown.mine[0]!, unknown.theirs[0]!, Date.now()))
  expect(await phone.takes(stays.id, 'x')).toHaveLength(1)
})
