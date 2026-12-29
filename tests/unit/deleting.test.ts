import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { mergeTables } from '../../src/core/sync/merge'
import { TrainerDb } from '../../src/data/db'
import { Repository } from '../../src/data/repository'

const device = () => new Repository(new TrainerDb(crypto.randomUUID()))
const attempt = (profileId: string) => ({
  profileId, module: 'ear', exercise: 'interval', itemId: 'P4', answerId: 'P4', correct: true, responseMs: 500, replays: 0, dimensions: {},
})
const rating = (profileId: string, itemId = 'spider') => ({ profileId, module: 'technique', itemId, tempo: 80, score: 9 })
const take = (profileId: string, itemId: string) => ({ id: crypto.randomUUID(), profileId, itemId, at: 1, kept: true, scores: [], shift: 0 }) as never
const session = (profileId: string, id: string) => ({ id, profileId, name: 'S', startedAt: 1, endedAt: 2, steps: [] }) as never
const song = (id: string) => ({
  id, kind: 'song' as const, title: id, artist: '', genre: '', tags: [], folder: '', bpm: null, start: null, end: null,
  source: { type: 'youtube' as const, videoId: 'x' }, createdAt: 1, updatedAt: 1,
})
const pattern = { id: 'p', name: 'p', beatsPerBar: 4, bars: 1, stepsPerBeat: 2, cells: { '6/0': '3' }, updatedAt: 0 }
const later = () => new Promise((r) => setTimeout(r, 5))

async function sync(a: Repository, b: Repository) {
  const [x, y] = [await a.allTables(), await b.allTables()]
  return [await a.receive(y), await b.receive(x)]
}

/** Two devices that hold the same results, for a profile that is on both */
async function pair() {
  const [a, b] = [device(), device()]
  const { id } = (await a.loadProfiles()).active
  await a.addAttempt(attempt(id))
  await a.addAttempt(attempt(id))
  await a.addRating(rating(id))
  await a.addRating(rating(id))
  await a.saveSession(session(id, 's1'))
  await a.saveSession(session(id, 's2'))
  await a.addProgression('I iii IV')
  await a.addPlay({ profileId: id, itemId: 'x', seconds: 9 })
  await a.savePreference(id, 'tempo/spider', 90)
  await sync(a, b)
  return { a, b, id }
}

describe('deleting', () => {
  it('removes single results on both devices, for good', async () => {
    const { a, b, id } = await pair()
    const backup = await a.allTables()
    await a.deleteRating((await a.ratings(id, 'technique'))[0]!.id)
    await a.deleteAttempts([(await a.attempts(id, 'ear', 'interval'))[0]!.id])
    await a.deleteSession('s1')
    await a.deleteProgression('I -> iii -> IV')
    // Nothing deleted counts as something new.
    expect(await sync(a, b)).toEqual([{ results: 0, songs: 0 }, { results: 0, songs: 0 }])
    await sync(b, a)
    await a.receive(backup)
    for (const each of [a, b]) {
      expect(await each.ratings(id, 'technique')).toHaveLength(1)
      expect(await each.ratings(id, 'technique', 'spider')).toHaveLength(1)
      expect(await each.attempts(id, 'ear', 'interval')).toHaveLength(1)
      expect(await each.allAttempts(id)).toHaveLength(1)
      expect((await each.sessions(id)).map((s) => s.id)).toEqual(['s2'])
      expect(await each.customProgressions()).toEqual([])
    }
    // A deleted progression can be added again.
    await b.addProgression('I iii IV')
    await sync(a, b)
    expect(await a.customProgressions()).toEqual(['I -> iii -> IV'])
  })

  it('gives the same answer whichever device combines the data', async () => {
    const { a, b, id } = await pair()
    await a.deleteRating((await a.ratings(id, 'technique'))[0]!.id)
    await a.deleteSession('s2')
    const [x, y] = [await a.allTables(), await b.allTables()]
    const plain = (rows: object[]) => rows.map((r) => JSON.stringify(Object.entries(r).sort())).sort()
    for (const name of ['ratings', 'sessions', 'attempts'] as const) {
      expect(plain(mergeTables(x, y)[name])).toEqual(plain(mergeTables(y, x)[name]))
    }
  })

  it('removes a profile with all it holds, even if the other device kept using it', async () => {
    const { a, b, id } = await pair()
    await expect(a.deleteProfile(id)).rejects.toThrow('only profile')
    const other = await a.addProfile('Other')
    await a.addRating(rating(other.id))
    await a.saveMedia(song('mine'))
    await b.addTake(take(id, 'spider'), new Blob(['x']))
    await sync(a, b)
    await a.deleteProfile(id)
    await later()
    await b.renameProfile(id, 'Renamed later')
    await b.addAttempt(attempt(id))
    await sync(a, b)
    for (const each of [a, b]) {
      const { profiles, active } = await each.loadProfiles()
      expect(profiles.map((p) => p.name)).toEqual(['Other'])
      expect(active.id).toBe(other.id)
      const tables = await each.allTables()
      for (const name of ['attempts', 'ratings', 'plays', 'sessions', 'settings', 'preferences'] as const) {
        expect(tables[name].filter((r) => r.profileId === id), name).toEqual([])
      }
      expect(tables.ratings).toHaveLength(1)
      expect(await each.media('song')).toHaveLength(1)
      expect(await each.takes(id, 'spider')).toEqual([])
    }
  })

  it('starts afresh when two devices delete each other’s last profile', async () => {
    const { a, b, id } = await pair()
    const other = await a.addProfile('Other')
    await sync(a, b)
    await a.deleteProfile(id)
    await b.deleteProfile(other.id)
    await sync(a, b)
    expect((await a.loadProfiles()).profiles.map((p) => p.name)).toEqual(['Player 1'])
  })

  it('takes recordings along, also when the deletion arrives by sync', async () => {
    const { a, b, id } = await pair()
    await a.saveMedia(song('one'))
    await a.saveMedia(song('two'))
    await a.savePattern(pattern)
    await sync(a, b)
    for (const each of [a, b]) for (const item of ['one', 'two', 'custom|p']) await each.addTake(take(id, item), new Blob(['x']))
    const sound = (await b.takes(id, 'one'))[0]!.id
    await later()
    await a.deleteMedia('one')
    await a.deletePattern('p')
    await sync(a, b)
    for (const each of [a, b]) {
      expect(await each.takes(id, 'one')).toEqual([])
      expect(await each.takes(id, 'custom|p')).toEqual([])
      expect(await each.takes(id, 'two')).toHaveLength(1)
    }
    await expect(b.sound(sound)).rejects.toThrow('no longer there')
  })
})
