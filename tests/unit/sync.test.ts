import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it, vi } from 'vitest'
import { makeCode, readCode } from '../../src/core/sync/code'
import { joinProfiles, makeSnapshot, mergeTables, profileFinder, readSnapshot, unknownProfiles, type Tables } from '../../src/core/sync/merge'
import { Secret } from '../../src/core/sync/secret'
import { TrainerDb } from '../../src/data/db'
import { Repository, type Received } from '../../src/data/repository'
import { answerPhone, ComputerLink, MAX_GUESSES } from '../../src/data/sync'

// Turning a code into a key is slow on purpose, and more so on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

const device = () => new Repository(new TrainerDb(crypto.randomUUID()))
const attempt = (profileId: string, itemId = 'P4') => ({
  profileId, module: 'ear', exercise: 'interval', itemId, answerId: 'P4', correct: true, responseMs: 500, replays: 0, dimensions: {},
})
const rating = (profileId: string) => ({ profileId, module: 'technique', itemId: 'spider', tempo: 80, score: 9 })
/** Row order says nothing */
const sorted = (tables: Tables) => Object.fromEntries(Object.entries(tables).map(([name, rows]) =>
  [name, rows.map((r) => JSON.stringify(Object.entries(r).sort())).sort()]))
/** Lets the clock move on, so that one change is clearly newer */
const later = () => new Promise((r) => setTimeout(r, 5))

async function sync(phone: Repository, computer: Repository, same = true) {
  let news: Received | undefined
  const code = makeCode('192.168.1.20', 1234567)
  const answer = answerPhone(computer, code, { received: (n) => { news = n }, tooManyGuesses: () => undefined })
  const link = new ComputerLink(code, async (bytes) => (await answer(bytes)) ?? new Uint8Array())
  let [mine, theirs] = [await phone.allTables(), await link.tables()]
  const unknown = unknownProfiles(mine, theirs)
  if (same && unknown.mine[0] && unknown.theirs[0]) {
    mine = joinProfiles(mine, unknown.mine[0], unknown.theirs[0], Date.now())
    theirs = mergeTables(theirs, mine)
  }
  await link.send(mine)
  return { computer: news!, phone: await phone.receive(mergeTables(theirs, mine)) }
}

describe('sync code', () => {
  it('holds the address and forgives how it is typed', () => {
    for (const address of ['192.168.1.20', '10.0.0.1', '10.255.255.255', '172.16.0.1', '172.31.9.8', '127.0.0.1']) {
      for (const random of [0, 1234567, 2 ** 24 - 1]) {
        const code = makeCode(address, random)
        expect(code).toMatch(/^[0-9A-Z]{5}-[0-9A-Z]{5}$/)
        expect(readCode(code)).toEqual({ code, address })
        expect(readCode(` ${code.toLowerCase().replace('-', ' ').replace(/0/g, 'o').replace(/1/g, 'l')} `)).toEqual({ code, address })
      }
    }
  })
  it('refuses other addresses and text', () => {
    expect(() => makeCode('8.8.8.8', 1)).toThrow('home network')
    expect(() => makeCode('172.32.0.1', 1)).toThrow('home network')
    for (const text of ['', 'ABC', 'UUUUU-UUUUU', 'ZZZZZ-ZZZZZZ']) expect(readCode(text)).toBeNull()
  })
})

describe('encryption', () => {
  it('can only be read with the same code, unchanged, and not by its sender', async () => {
    const [a, b, wrong] = [new Secret('AAAAA-AAAAA'), new Secret('AAAAA-AAAAA'), new Secret('AAAAA-AAAAB')]
    const sealed = await a.seal({ hello: 'wörld' }, 'phone')
    expect(await b.open(sealed, 'phone')).toEqual({ hello: 'wörld' })
    expect(new TextDecoder().decode(sealed)).not.toContain('hello')
    await expect(wrong.open(sealed, 'phone')).rejects.toThrow()
    await expect(b.open(sealed, 'computer')).rejects.toThrow()
    sealed[40]! ^= 1
    await expect(b.open(sealed, 'phone')).rejects.toThrow()
  })
  it('stops answering after too many wrong codes, even all at once', async () => {
    let locked = 0
    const right = makeCode('10.0.0.1', 5)
    const answer = answerPhone(device(), right, { received: () => undefined, tooManyGuesses: () => { locked++ } })
    const bad = await new Secret(makeCode('10.0.0.1', 6)).seal({ type: 'hello' }, 'phone')
    const answers = await Promise.all(Array.from({ length: MAX_GUESSES + 3 }, () => answer(bad)))
    expect(answers.every((x) => x === null)).toBe(true)
    expect(locked).toBe(1)
    expect(await answer(await new Secret(right).seal({ type: 'hello' }, 'phone'))).toBeNull()
  })
})

describe('syncing two devices', () => {
  it('combines practice from both, joins one person, and ends up the same on each', async () => {
    const [phone, computer] = [device(), device()]
    const mine = (await computer.loadProfiles()).active
    await later()
    const theirs = (await phone.loadProfiles()).active
    await computer.renameProfile(mine.id, 'Me')
    await phone.setActiveProfile(theirs.id)
    await computer.addAttempt(attempt(mine.id))
    await phone.addAttempt(attempt(theirs.id, 'P5'))
    await phone.addRating(rating(theirs.id))
    await computer.savePreference(mine.id, 'tempo/spider', 80)
    await later()
    await phone.savePreference(theirs.id, 'tempo/spider', 95)
    await phone.addPlay({ profileId: theirs.id, itemId: 'x', seconds: 3 })

    expect(await sync(phone, computer)).toEqual({ computer: { results: 3, songs: 0 }, phone: { results: 1, songs: 0 } })
    expect(sorted(await phone.allTables())).toEqual(sorted(await computer.allTables()))
    for (const each of [phone, computer]) {
      const { profiles, active } = await each.loadProfiles()
      expect(profiles.map((p) => p.name)).toEqual(['Me'])
      expect(active.id).toBe(mine.id)
      expect(await each.attempts(mine.id, 'ear', 'interval')).toHaveLength(2)
      expect(await each.ratings(mine.id, 'technique')).toHaveLength(1)
      expect(await each.preference(mine.id, 'tempo/spider', 0)).toBe(95)
      expect((await each.allTables()).preferences).toHaveLength(1)
    }
    // Again: nothing new, and nothing left to ask.
    expect(unknownProfiles(await phone.allTables(), await computer.allTables())).toEqual({ mine: [], theirs: [] })
    expect(await sync(phone, computer)).toEqual({ computer: { results: 0, songs: 0 }, phone: { results: 0, songs: 0 } })
    // An old copy that still uses the other profile finds its way too.
    await phone.addAttempt(attempt(mine.id))
    expect((await sync(phone, computer)).computer.results).toBe(1)
  })

  it('can keep profiles apart', async () => {
    const [phone, computer] = [device(), device()]
    await phone.addAttempt(attempt((await phone.loadProfiles()).active.id))
    await computer.loadProfiles()
    await sync(phone, computer, false)
    expect((await phone.loadProfiles()).profiles).toHaveLength(2)
    expect((await computer.loadProfiles()).profiles).toHaveLength(2)
  })

  it('lets the newer change win, does not bring back deleted items, and ignores saves that change nothing', async () => {
    const [phone, computer] = [device(), device()]
    const { active } = await computer.loadProfiles()
    const pattern = (id: string) => ({ id, name: id, beatsPerBar: 4, bars: 1, stepsPerBeat: 2, cells: { '6/0': '3' }, updatedAt: 0 })
    await computer.savePattern(pattern('a'))
    await computer.savePattern(pattern('b'))
    await computer.savePreference(active.id, 'metronome', { tempo: 100 })
    await sync(phone, computer)
    const profile = (await phone.loadProfiles()).active.id
    await later()
    await computer.savePattern({ ...pattern('a'), name: 'Changed' })
    await computer.savePreference(profile, 'metronome', { tempo: 120 })
    await later()
    await phone.deletePattern('b')
    await phone.savePreference(profile, 'metronome', { tempo: 100 })
    await sync(phone, computer)
    for (const each of [phone, computer]) {
      expect((await each.customPatterns()).map((p) => p.name)).toEqual(['Changed'])
      expect(await each.preference(profile, 'metronome', null)).toEqual({ tempo: 120 })
    }
  })

  it('shows a progression added on both devices once, and leaves file locations alone', async () => {
    const [phone, computer] = [device(), device()]
    await phone.addProgression('I iii IV')
    await computer.addProgression('I iii IV')
    const fileId = await computer.linkFile('C:\\Music\\Solo.mp3')
    await computer.saveMedia({
      id: 'm', kind: 'song', title: 'Solo', artist: '', genre: '', tags: [], folder: '', bpm: null, start: null, end: null,
      source: { type: 'audio', fileId, name: 'Solo.mp3' }, createdAt: 1, updatedAt: 1,
    })
    expect((await sync(phone, computer)).phone.songs).toBe(1)
    expect(await phone.customProgressions()).toHaveLength(1)
    expect(await phone.filePath(fileId)).toBeNull()
    expect(await phone.unlinkedFiles()).toEqual(new Map([['solo.mp3', [fileId]]]))
    expect(await computer.unlinkedFiles()).toEqual(new Map())
  })
})

describe('merging', () => {
  const profile = (id: string, createdAt: number, mergedInto?: string) => ({ id, name: id, createdAt, ...(mergedInto ? { mergedInto } : {}) })
  it('follows joined profiles, even in a circle', () => {
    const find = profileFinder([profile('a', 1), profile('b', 2, 'a'), profile('c', 3, 'b'), profile('x', 1, 'y'), profile('y', 1, 'x'), profile('z', 1, 'gone')])
    expect(['a', 'b', 'c', 'x', 'y', 'z', 'unknown'].map(find)).toEqual(['a', 'a', 'a', 'x', 'x', 'z', 'unknown'])
  })
  it('gives the same answer in either direction, without dates to go by', () => {
    const empty = readSnapshot(makeSnapshot({} as Tables, 0)).tables
    const a = { ...empty, preferences: [{ profileId: 'p', key: 'k', value: 1, updatedAt: 0 }] }
    const b = { ...empty, preferences: [{ updatedAt: 0, profileId: 'p', key: 'k', value: 2 }] }
    expect(mergeTables(a, b).preferences[0]!.value).toBe(mergeTables(b, a).preferences[0]!.value)
  })
  it('refuses files that are something else, newer or damaged', () => {
    expect(() => readSnapshot({ hello: 1 })).toThrow('does not hold')
    expect(() => readSnapshot(null)).toThrow('does not hold')
    expect(() => readSnapshot({ app: 'guitar-trainer', version: 2, tables: {} })).toThrow('newer version')
    expect(() => readSnapshot({ app: 'guitar-trainer', version: 1, tables: { attempts: [{ no: 'id' }] } })).toThrow('damaged')
  })
})

it('dates settings saved before syncing by when they were last used', async () => {
  const name = crypto.randomUUID()
  const old = new Dexie(name)
  old.version(4).stores({
    profiles: 'id', attempts: 'id, [profileId+module+exercise]', settings: '[profileId+exercise]', progressions: 'id', local: 'key',
    ratings: 'id, [profileId+module], [profileId+module+itemId]', preferences: '[profileId+key]', patterns: 'id',
    media: 'id', setlists: 'id', plays: 'id, profileId', templates: 'id', sessions: 'id, profileId',
  })
  await old.table('ratings').bulkAdd([{ ...rating('p'), id: '1', at: 50 }, { ...rating('p'), id: '2', at: 70 }])
  await old.table('attempts').add({ ...attempt('p'), id: '1', at: 30 })
  await old.table('settings').add({ profileId: 'p', exercise: 'interval', settings: {} })
  await old.table('preferences').bulkAdd([{ profileId: 'p', key: 'tempo/spider', value: 90 }, { profileId: 'p', key: 'metronome', value: {} }])
  old.close()
  const tables = await new Repository(new TrainerDb(name)).allTables()
  expect(tables.settings[0]!.updatedAt).toBe(30)
  expect(Object.fromEntries(tables.preferences.map((p) => [p.key, p.updatedAt]))).toEqual({ 'tempo/spider': 70, metronome: 0 })
  expect(tables.ratings).toHaveLength(2)
})
