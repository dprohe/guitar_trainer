import { fileTypeOf } from '../core/library/fileTypes'
import type { ComputerLink } from './sync'
import type { Repository } from './repository'

type Bytes = Uint8Array<ArrayBuffer>

/** Reads and writes files on this device. */
export interface FileStore {
  /** In bytes, or null if there is no such file that the app may read */
  size(path: string): Promise<number | null>
  read(path: string, from: number, length: number): Promise<Bytes>
  /**
   * Adds a piece to a file that is on its way, starting it anew at 0. With the piece that reaches `size`, the file
   * gets its place, without ever replacing another one, and its path is returned.
   */
  write(piece: { id: string; name: string; from: number; size: number; data: Bytes }): Promise<string | null>
}

/** An audio or tab file that is here */
export interface SongFile {
  id: string
  size: number
}
/** The files of all songs, licks and backing tracks, seen from one device */
export interface FileList {
  here: SongFile[]
  /** Ids of those that cannot be found here */
  missing: string[]
}

/** Small enough for the memory of a phone */
export const PIECE = 1024 * 1024

export async function listFiles(repository: Repository, store: FileStore): Promise<FileList> {
  const list: FileList = { here: [], missing: [] }
  for (const id of (await repository.usedFiles()).keys()) {
    const path = await repository.filePath(id)
    const size = path === null ? null : await store.size(path)
    if (size === null) list.missing.push(id)
    else list.here.push({ id, size })
  }
  return list
}

/** For the other device. Only files that belong to a song are given out. */
export async function readPiece(repository: Repository, store: FileStore, id: string, from: number): Promise<Bytes> {
  const path = (await repository.usedFiles()).has(id) ? await repository.filePath(id) : null
  if (path === null) throw new Error('This file is not here.')
  return store.read(path, from, PIECE)
}

/** From the other device. Only accepted for a song in the list whose file is missing. */
export async function writePiece(
  repository: Repository, store: FileStore, piece: { id: string; from: number; size: number; data: Bytes },
): Promise<void> {
  const file = (await repository.usedFiles()).get(piece.id)
  if (!file || !fileTypeOf(file.name)) throw new Error('No song here uses this file.')
  if (piece.from === 0) {
    const old = await repository.filePath(piece.id)
    if (old !== null && (await store.size(old)) !== null) throw new Error('This file is already here.')
  }
  const path = await store.write({ ...piece, name: file.name })
  if (path !== null) await repository.saveFilePath(piece.id, path)
}

export interface Copy extends SongFile {
  title: string
  to: 'phone' | 'computer'
}

/** What could be copied, by title. Files that neither device has are left out. */
export async function possibleCopies(repository: Repository, phone: FileList, computer: FileList): Promise<Copy[]> {
  const used = await repository.usedFiles()
  const copies = (from: FileList, missing: string[], to: Copy['to']) => from.here
    .filter((f) => f.size > 0 && missing.includes(f.id) && used.has(f.id)).map((f) => ({ ...f, to, title: used.get(f.id)!.title }))
  return [...copies(computer, phone.missing, 'phone'), ...copies(phone, computer.missing, 'computer')]
    .sort((a, b) => a.title.localeCompare(b.title))
}

/** Runs on the phone. `onPiece` is told how many bytes were copied, and stops the copy by returning false. */
export async function copyFile(
  repository: Repository, store: FileStore, link: ComputerLink, { id, size, to }: Copy, onPiece: (bytes: number) => boolean,
): Promise<boolean> {
  for (let from = 0; from < size;) {
    const data = to === 'phone' ? await link.readPiece(id, from) : await readPiece(repository, store, id, from)
    if (data.length === 0 || from + data.length > size) throw new Error('The file changed while it was copied.')
    const piece = { id, from, size, data }
    if (to === 'phone') await writePiece(repository, store, piece)
    else await link.writePiece(piece)
    from += data.length
    if (!onPiece(data.length) && from < size) return false
  }
  return true
}
