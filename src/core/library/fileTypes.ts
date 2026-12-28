export type FileType = 'audio' | 'tab'

/** The same lists are in electron/mediaFiles.cjs, which cannot load this file. */
const EXTENSIONS: Record<FileType, readonly string[]> = {
  audio: ['mp3', 'm4a', 'flac', 'wav', 'ogg', 'opus'],
  tab: ['gp', 'gp3', 'gp4', 'gp5', 'gpx', 'mxl', 'musicxml', 'xml'],
}

/** What a file is, going by its name, or undefined if the app cannot use it. */
export function fileTypeOf(name: string): FileType | undefined {
  const extension = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? ''
  return (['audio', 'tab'] as const).find((type) => EXTENSIONS[type].includes(extension))
}
