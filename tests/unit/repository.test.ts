import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, it } from 'vitest'
import { TrainerDb } from '../../src/data/db'
import { Repository } from '../../src/data/repository'

let repo: Repository
beforeEach(() => { repo = new Repository(new TrainerDb(crypto.randomUUID())) })

const attempt = (profileId: string) => ({
  profileId, module: 'ear', exercise: 'interval', itemId: 'P4', answerId: 'P4',
  correct: true, responseMs: 500, replays: 1, dimensions: { style: 'ascending' },
})

it('creates one first profile even when loaded twice at once', async () => {
  await Promise.all([repo.loadProfiles(), repo.loadProfiles()])
  expect((await repo.loadProfiles()).profiles).toHaveLength(1)
})
it('keeps attempts separate per profile', async () => {
  const { active } = await repo.loadProfiles()
  const other = await repo.addProfile(' Sam ')
  expect(other.name).toBe('Sam')
  await Promise.all([repo.addAttempt(attempt(active.id)), repo.addAttempt(attempt(active.id))])
  const saved = await repo.attempts(active.id, 'ear', 'interval')
  expect(saved).toHaveLength(2)
  expect(new Set(saved.map((a) => a.deviceId)).size).toBe(1)
  expect(await repo.attempts(other.id, 'ear', 'interval')).toHaveLength(0)
  expect(await repo.attempts(active.id, 'ear', 'chord')).toHaveLength(0)
})
it('remembers the active profile and settings', async () => {
  const other = await repo.addProfile('Sam')
  await repo.loadProfiles()
  await repo.setActiveProfile(other.id)
  expect((await repo.loadProfiles()).active.id).toBe(other.id)
  const settings = { items: ['P4', 'P5'], styles: ['together' as const], tempo: 90 }
  await repo.saveSettings(other.id, 'interval', settings)
  expect(await repo.settings(other.id, 'interval')).toEqual(settings)
})
it('stores custom progressions and rejects ones that sound the same', async () => {
  expect(await repo.addProgression('I iii  IV')).toBe('I -> iii -> IV')
  expect(await repo.customProgressions()).toEqual(['I -> iii -> IV'])
  await expect(repo.addProgression('I, iii, IV')).rejects.toThrow('sounds the same')
  await expect(repo.addProgression('vi -> IV -> I -> V')).rejects.toThrow('sounds the same')
  await expect(repo.addProgression('nope')).rejects.toThrow()
})
it('remembers the sound', async () => {
  expect(await repo.tone()).toBe('pluck')
  await repo.saveTone('piano')
  expect(await repo.tone()).toBe('piano')
})
it('rejects blank profile names', async () => {
  await expect(repo.addProfile('  ')).rejects.toThrow('Enter a name')
})
it('keeps ratings per profile and pattern, in order', async () => {
  const rating = { profileId: 'a', module: 'technique', itemId: 'spider-1234', tempo: 80, score: 9 }
  await repo.addRating(rating)
  await repo.addRating({ ...rating, itemId: 'other' })
  await repo.addRating({ ...rating, profileId: 'b' })
  expect(await repo.ratings('a', 'technique', 'spider-1234')).toMatchObject([rating])
  expect(await repo.ratings('a', 'technique')).toHaveLength(2)
})
it('remembers preferences per profile and settings per device', async () => {
  await repo.savePreference('a', 'tempo/x', 95)
  expect(await repo.preference('a', 'tempo/x', 60)).toBe(95)
  expect(await repo.preference('b', 'tempo/x', 60)).toBe(60)
  await repo.saveLocalSetting('scoreKeys', { KeyQ: 1 })
  expect(await repo.localSetting('scoreKeys', {})).toEqual({ KeyQ: 1 })
})
it('checks patterns before saving and hides deleted ones', async () => {
  const pattern = { id: 'p', name: 'Riff', beatsPerBar: 4, bars: 1, stepsPerBeat: 2, cells: { '6/0': '3' }, updatedAt: 0 }
  await expect(repo.savePattern({ ...pattern, cells: {} })).rejects.toThrow('at least one note')
  await repo.savePattern(pattern)
  expect(await repo.customPatterns()).toHaveLength(1)
  await repo.deletePattern('p')
  expect(await repo.customPatterns()).toHaveLength(0)
})
it('opens data saved by the first version without losing it', async () => {
  const name = crypto.randomUUID()
  const old = new Dexie(name)
  old.version(1).stores({ profiles: 'id', attempts: 'id, [profileId+module+exercise]', settings: '[profileId+exercise]', progressions: 'id', local: 'key' })
  await old.table('profiles').add({ id: 'dan', name: 'Player 1', createdAt: 1 })
  await old.table('attempts').add({ ...attempt('dan'), id: 'x', deviceId: 'd', at: 1 })
  old.close()
  const upgraded = new Repository(new TrainerDb(name))
  expect((await upgraded.loadProfiles()).active.id).toBe('dan')
  expect(await upgraded.attempts('dan', 'ear', 'interval')).toHaveLength(1)
})
it('keeps session templates for everyone and session history per profile', async () => {
  const [first] = await repo.templates()
  await repo.saveTemplate({ ...first!, name: ' Mine ' })
  expect((await repo.templates())[0]!.name).toBe('Mine')
  await repo.deleteTemplate(first!)
  expect((await repo.templates()).some((t) => t.id === first!.id)).toBe(false)
  await expect(repo.saveTemplate({ ...first!, blocks: [] })).rejects.toThrow('block')
  const session = { id: 's', profileId: 'a', name: 'x', startedAt: 1, endedAt: 2, steps: [] }
  await repo.saveSession(session)
  await repo.saveSession({ ...session, endedAt: 3 })
  await repo.saveSession({ ...session, id: 't', startedAt: 9 })
  expect((await repo.sessions('a')).map((s) => [s.id, s.endedAt])).toEqual([['t', 2], ['s', 3]])
  expect(await repo.sessions('b')).toEqual([])
})

it('keeps goals per profile, and remembers that one was removed', async () => {
  const repo = new Repository(new TrainerDb(crypto.randomUUID()))
  const goal = { tempo: 100, score: 8, by: null, setAt: 1 }
  await repo.saveGoal('p', 'song/a', goal)
  await repo.saveGoal('p', 'lick/b', goal)
  await repo.saveGoal('q', 'song/c', goal)
  await repo.savePreference('p', 'speed/a', 50)
  await repo.saveGoal('p', 'lick/b', null)
  expect(await repo.goals('p')).toEqual(new Map([['song/a', goal]]))
  expect((await repo.allTables()).preferences.find((r) => r.key === 'goal/lick/b')).toMatchObject({ value: null })
})
it('finds the answers of one profile from every quiz', async () => {
  const repo = new Repository(new TrainerDb(crypto.randomUUID()))
  const attempt = { itemId: 'x', answerId: 'x', correct: true, responseMs: 1, replays: 0, dimensions: {} }
  for (const [profileId, module, exercise] of [['p', 'ear', 'interval'], ['p', 'theory', 'theory-key'], ['q', 'ear', 'chord']] as const) {
    await repo.addAttempt({ ...attempt, profileId, module, exercise })
  }
  expect((await repo.allAttempts('p')).map((a) => a.exercise).sort()).toEqual(['interval', 'theory-key'])
})
