import { repository } from './services'

export type FileType = 'audio' | 'tab'

/** Details come from an audio file's tags; empty where a tag is missing, and for tabs */
export interface PickedFile {
  path: string
  type: FileType
  title: string
  artist: string
  genre: string
  bpm: number | null
}

declare global {
  interface Window {
    /** Provided by the Windows app; missing in a plain browser */
    desktop?: {
      pickFiles(many: boolean, type: FileType | 'any'): Promise<PickedFile[]>
      fileExists(path: string): Promise<boolean>
    }
  }
}

export const canUseFiles = () => window.desktop !== undefined

export const pickFiles = async (many: boolean, type: FileType | 'any') => (await window.desktop?.pickFiles(many, type)) ?? []

export const fileUrl = (path: string) => `app://guitar-trainer/file?path=${encodeURIComponent(path)}`

/** Where a linked file is on this computer, or null if it cannot be found. */
export async function findFile(fileId: string): Promise<string | null> {
  const path = await repository.filePath(fileId)
  return path && (await window.desktop?.fileExists(path)) ? path : null
}

/**
 * Points a link at a file's new place. When a whole music folder has moved, the other
 * missing files that are now next to this one are found too. Returns how many of those there were.
 */
export async function relinkFile(fileId: string, newPath: string): Promise<number> {
  const folderOf = (path: string) => path.slice(0, path.search(/[^\\/]*$/))
  const oldPath = await repository.filePath(fileId)
  await repository.saveFilePath(fileId, newPath)
  if (!oldPath) return 0
  let others = 0
  for (const file of await repository.filePaths()) {
    if (file.id === fileId || folderOf(file.path) !== folderOf(oldPath)) continue
    const moved = folderOf(newPath) + file.path.slice(folderOf(oldPath).length)
    if (!(await window.desktop!.fileExists(file.path)) && (await window.desktop!.fileExists(moved))) {
      await repository.saveFilePath(file.id, moved)
      others++
    }
  }
  return others
}
