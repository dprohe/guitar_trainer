import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { fromBase64, toBase64 } from '../../src/core/sync/base64'
import { makeCode } from '../../src/core/sync/code'
import { mergeTables } from '../../src/core/sync/merge'
import { TrainerDb } from '../../src/data/db'
import { Repository } from '../../src/data/repository'
import { copyFile, listFiles, PIECE, possibleCopies, writePiece, type FileStore } from '../../src/data/songFiles'
import { answerPhone, ComputerLink } from '../../src/data/sync'

type Bytes = Uint8Array<ArrayBuffer>

/** A device whose files are kept in memory */
function device() {
  const files = new Map<string, Bytes>()
  const parts = new Map<string, Bytes>()
  const store: FileStore = {
    size: async (path) => files.get(path)?.length ?? null,
    read: async (path, from, length) => files.get(path)!.slice(from, from + length),
    write: async ({ id, name, from, size, data }) => {
      const before = from === 0 ? new Uint8Array() : parts.get(id)!
      if (before.length !== from) throw new Error('A piece is missing')
      parts.set(id, new Uint8Array([...before, ...data]))
      if (from + data.length < size) return null
      files.set(`copied/${name}`, parts.get(id)!)
      return `copied/${name}`
    },
  }
  return { repository: new Repository(new TrainerDb(crypto.randomUUID())), store, files }
}
type Device = ReturnType<typeof device>

const bytes = (length: number, seed: number): Bytes => Uint8Array.from({ length }, (_, i) => (i * seed + (i >> 8)) % 256)

async function addSong(to: Device, id: string, content: Bytes, name = `${id}.mp3`) {
  const path = `music/${name}`
  to.files.set(path, content)
  const fileId = await to.repository.linkFile(path)
  await to.repository.saveMedia({
    id, kind: 'song', title: id, artist: '', genre: '', tags: [], folder: '', bpm: null, start: null, end: null,
    source: { type: 'audio', fileId, name }, createdAt: 1, updatedAt: 1,
  })
  return fileId
}

/** Syncs as the phone does, and returns the open connection. */
async function connect(phone: Device, computer: Device, computerCopies = true) {
  const code = makeCode('10.0.0.1', 5)
  const seen: (string | number | boolean)[] = []
  const answer = answerPhone(computer.repository, code, {
    received: (_news, more) => seen.push(more), tooManyGuesses: () => undefined,
    copying: (id) => seen.push(id), finished: (n) => seen.push(n),
  }, computerCopies ? computer.store : undefined)
  const link = new ComputerLink(code, async (message) => (await answer(message)) ?? new Uint8Array())
  const theirs = await link.tables()
  const mine = await phone.repository.allTables()
  return { link, seen, sync: async () => {
    await link.send(mine)
    await phone.repository.receive(mergeTables(theirs, mine))
    return link.canCopy ? possibleCopies(phone.repository, await listFiles(phone.repository, phone.store), await link.files()) : []
  } }
}

describe('copying song files', () => {
  it('turns bytes into text and back', () => {
    const all = bytes(70_000, 7)
    expect(fromBase64(toBase64(all))).toEqual(all)
  })

  it('offers what one device lacks, and copies it whole in both directions', async () => {
    const [phone, computer] = [device(), device()]
    const [big, exact] = [bytes(PIECE * 2 + 123, 3), bytes(PIECE, 5)]
    const bigId = await addSong(computer, 'Big', big)
    const exactId = await addSong(phone, 'Exact', exact)
    // On both already, moved away, and a song that was deleted
    const bothId = await addSong(computer, 'Both', bytes(9, 1))
    phone.files.set('elsewhere/both.mp3', bytes(9, 1))
    await phone.repository.saveFilePath(bothId, 'elsewhere/both.mp3')
    await addSong(computer, 'Gone', bytes(9, 1))
    computer.files.delete('music/Gone.mp3')
    await addSong(computer, 'Deleted', bytes(9, 1))
    await computer.repository.deleteMedia('Deleted')

    const { link, seen, sync } = await connect(phone, computer)
    const copies = await sync()
    expect(copies).toEqual([
      { id: bigId, size: big.length, title: 'Big', to: 'phone' }, { id: exactId, size: PIECE, title: 'Exact', to: 'computer' },
    ])
    const steps: number[] = []
    for (const copy of copies) expect(await copyFile(phone.repository, phone.store, link, copy, (n) => steps.push(n) > 0)).toBe(true)
    await link.bye(2)
    expect(steps).toEqual([PIECE, PIECE, 123, PIECE])
    expect(phone.files.get((await phone.repository.filePath(bigId))!)).toEqual(big)
    expect(computer.files.get((await computer.repository.filePath(exactId))!)).toEqual(exact)
    expect(seen).toEqual([true, bigId, bigId, bigId, exactId, 2])
    await expect(link.tables()).rejects.toThrow('already used')
    // After saying goodbye, nothing more is given out.
    await expect(link.files()).rejects.toThrow('Sync first')
    const again = await connect(phone, computer)
    expect(await again.sync()).toEqual([])
  }, 20_000)

  it('leaves nothing linked when stopped halfway, and can start over', async () => {
    const [phone, computer] = [device(), device()]
    const id = await addSong(computer, 'Big', bytes(PIECE * 2, 3))
    const { link, sync } = await connect(phone, computer)
    const [copy] = await sync()
    expect(await copyFile(phone.repository, phone.store, link, copy!, () => false)).toBe(false)
    expect(await phone.repository.filePath(id)).toBeNull()
    expect(await copyFile(phone.repository, phone.store, link, copy!, () => true)).toBe(true)
    expect(phone.files.size).toBe(1)
  })

  it('only takes and gives files of songs, never over one that is here, and only after syncing', async () => {
    const [phone, computer] = [device(), device()]
    const id = await addSong(computer, 'Mine', bytes(10, 3))
    computer.files.set('secret.txt', bytes(5, 1))
    const secret = await computer.repository.linkFile('secret.txt')
    const { link, sync } = await connect(phone, computer)
    await expect(link.readPiece(id, 0)).rejects.toThrow('Sync first')
    await sync()
    await expect(link.readPiece(secret, 0)).rejects.toThrow('not here')
    await expect(link.readPiece('../x', 0)).rejects.toThrow('not here')
    const piece = { from: 0, size: 2, data: bytes(2, 1) }
    await expect(link.writePiece({ id, ...piece })).rejects.toThrow('already here')
    await expect(link.writePiece({ id: secret, ...piece })).rejects.toThrow('No song')
    const program = await addSong(computer, 'Program', bytes(3, 1), 'program.exe')
    computer.files.clear()
    await expect(writePiece(computer.repository, computer.store, { id: program, ...piece })).rejects.toThrow('No song')
  })

  it('notices a file that changed on the way', async () => {
    const [phone, computer] = [device(), device()]
    await addSong(computer, 'Big', bytes(PIECE + 50, 3))
    const { link, sync } = await connect(phone, computer)
    const [copy] = await sync()
    computer.files.set('music/Big.mp3', bytes(PIECE, 3))
    await expect(copyFile(phone.repository, phone.store, link, copy!, () => true)).rejects.toThrow('changed')
  })

  it('still syncs with a version that cannot copy files', async () => {
    const [phone, computer] = [device(), device()]
    await addSong(computer, 'Big', bytes(10, 3))
    const { link, seen, sync } = await connect(phone, computer, false)
    expect(await sync()).toEqual([])
    expect(link.canCopy).toBe(false)
    expect(seen).toEqual([false])
    expect(await phone.repository.media('song')).toHaveLength(1)
  })
})
