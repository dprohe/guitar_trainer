import 'fake-indexeddb/auto'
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
