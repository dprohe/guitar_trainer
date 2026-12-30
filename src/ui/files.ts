import { Capacitor, registerPlugin } from '@capacitor/core'
import { fileTypeOf, type FileType } from '../core/library/fileTypes'
import { fromBase64, toBase64 } from '../core/sync/base64'
import type { FileStore } from '../data/songFiles'
import { repository } from './services'

export type { FileType }

/** Details come from an audio file's tags; empty where a tag is missing, and for tabs */
export interface PickedFile {
  /** Where the file is: a path on the computer, or an address that Android gives out */
  path: string
  name: string
  type: FileType
  title: string
  artist: string
  genre: string
  bpm: number | null
}

declare global {
  interface Window {
    /** Provided by the Windows and Mac app; missing in a plain browser */
    desktop?: {
      isMac: boolean
      /** Opens a web page in the normal browser */
      openLink(url: string): Promise<void>
      pickFiles(many: boolean, type: FileType | 'any'): Promise<Omit<PickedFile, 'name'>[]>
      fileExists(path: string): Promise<boolean>
      fileSize: FileStore['size']
      readFile: FileStore['read']
      /** Puts finished files in a folder of the app inside Music */
      writeFile: FileStore['write']
      /** Listens for the phone and returns this computer's addresses, likeliest first */
      startSync(answer: (bytes: Uint8Array<ArrayBuffer>) => Promise<Uint8Array<ArrayBuffer> | null>): Promise<string[]>
      stopSync(): Promise<void>
    }
  }
}

/** The phone app's own part, in MediaFilesPlugin.java */
interface MediaFiles {
  pick(options: { many: boolean; audioOnly: boolean }): Promise<{ files: { path: string; name: string }[] }>
  keep(options: { path: string }): Promise<void>
  exists(options: { path: string }): Promise<{ exists: boolean }>
  /** `size` is missing if the file cannot be read */
  size(options: { path: string }): Promise<{ size?: number }>
  read(options: { path: string; from: number; length: number }): Promise<{ data: string }>
  /** `path` is there once the file is complete. It is kept in the app's own storage. */
  write(options: { id: string; name: string; from: number; size: number; data: string }): Promise<{ path?: string }>
  /** Deletes a file that `write` made; others are left alone */
  discard(options: { path: string }): Promise<void>
}
const phone = registerPlugin<MediaFiles>('MediaFiles')
const onPhone = () => Capacitor.isNativePlatform()

export const canUseFiles = () => onPhone() || window.desktop !== undefined

export interface Picked {
  files: PickedFile[]
  /** Names of chosen files that are neither audio nor tabs. Windows never offers those. */
  unsupported: string[]
}

export async function pickFiles(many: boolean, type: FileType | 'any'): Promise<Picked> {
  if (!onPhone()) {
    const files = (await window.desktop?.pickFiles(many, type)) ?? []
    return { files: files.map((f) => ({ ...f, name: f.path.split(/[\\/]/).at(-1)! })), unsupported: [] }
  }
  const picked: Picked = { files: [], unsupported: [] }
  for (const { path, name } of (await phone.pick({ many, audioOnly: type === 'audio' })).files) {
    const found = fileTypeOf(name)
    if (!found || (type !== 'any' && found !== type)) {
      picked.unsupported.push(name)
      continue
    }
    await phone.keep({ path })
    // Tabs are read where they are shown.
    const tags = found === 'audio' ? await readTags(path, name) : NO_TAGS
    picked.files.push({ path, name, type: found, ...tags })
  }
  return picked
}

const NO_TAGS = { title: '', artist: '', genre: '', bpm: null }

/** The Windows app does the same in mediaFiles.cjs, where it need not go through the web page. */
async function readTags(path: string, name: string): Promise<Pick<PickedFile, 'title' | 'artist' | 'genre' | 'bpm'>> {
  const reading = new AbortController()
  try {
    const [{ parseWebStream }, response] = await Promise.all([
      import('music-metadata'), fetch(fileUrl(path), { signal: reading.signal }),
    ])
    if (!response.ok || !response.body) return NO_TAGS
    const { common } = await parseWebStream(response.body, { path: name }, { skipCovers: true })
    return {
      title: common.title ?? '', artist: common.artist ?? '', genre: common.genres?.[0] ?? '',
      bpm: Math.round(common.bpm ?? 0) || null,
    }
  } catch (error) {
    // Unreadable tags should not stop anyone from using the file.
    console.warn(`No tags read from ${name}:`, error)
    return NO_TAGS
  } finally {
    // Tags are mostly at the start, so the rest of the file is not needed.
    reading.abort()
  }
}

async function fileExists(path: string): Promise<boolean> {
  if (onPhone()) return (await phone.exists({ path })).exists
  return (await window.desktop?.fileExists(path)) ?? false
}

export const fileStore: FileStore = {
  size: async (path) => (onPhone() ? (await phone.size({ path })).size : await window.desktop?.fileSize(path)) ?? null,
  read: async (path, from, length) => (onPhone()
    ? fromBase64((await phone.read({ path, from, length })).data) : window.desktop!.readFile(path, from, length)),
  write: async (piece) => (onPhone()
    ? (await phone.write({ ...piece, data: toBase64(piece.data) })).path ?? null : window.desktop!.writeFile(piece)),
}

/**
 * Copied files are in the phone app's own storage, where nobody could find and delete them. So they go when nothing
 * uses them any more. On Windows they are in the Music folder, and belong to the user.
 */
export async function tidyCopies(): Promise<void> {
  if (!onPhone()) return
  const used = await repository.usedFiles()
  for (const { id, path } of await repository.filePaths()) {
    if (used.has(id) || !path.startsWith('file://')) continue
    await phone.discard({ path })
    await repository.forgetFile(id)
  }
}

export const fileUrl = (path: string) =>
  onPhone() ? Capacitor.convertFileSrc(path) : `app://guitar-trainer/file?path=${encodeURIComponent(path)}`

/** Where a linked file is on this device, or null if it cannot be found. */
export async function findFile(fileId: string): Promise<string | null> {
  const path = await repository.filePath(fileId)
  return path && (await fileExists(path)) ? path : null
}

/**
 * Points a link at a file's new place. When a whole music folder has moved, the other
 * missing files that are now next to this one are found too. Returns how many of those there were.
 */
export async function relinkFile(fileId: string, newPath: string): Promise<number> {
  const folderOf = (path: string) => path.slice(0, path.search(/[^\\/]*$/))
  const oldPath = await repository.filePath(fileId)
  await repository.saveFilePath(fileId, newPath)
  // Android's addresses say nothing about folders.
  if (!oldPath || onPhone()) return 0
  let others = 0
  for (const file of await repository.filePaths()) {
    if (file.id === fileId || folderOf(file.path) !== folderOf(oldPath)) continue
    const moved = folderOf(newPath) + file.path.slice(folderOf(oldPath).length)
    if (!(await fileExists(file.path)) && (await fileExists(moved))) {
      await repository.saveFilePath(file.id, moved)
      others++
    }
  }
  return others
}
