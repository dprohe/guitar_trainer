import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileTypeOf } from '../../src/core/library/fileTypes'

describe('file types', () => {
  it('goes by the last extension, in any case', () => {
    expect(fileTypeOf('Song.MP3')).toBe('audio')
    expect(fileTypeOf('My.solo.v2.gp5')).toBe('tab')
    expect(fileTypeOf('notes.pdf')).toBeUndefined()
    expect(fileTypeOf('mp3')).toBeUndefined()
  })

  it('knows every type the Windows app offers', () => {
    const windows = readFileSync('electron/mediaFiles.cjs', 'utf8').split('const TYPES')[0]!
    const extensions = [...windows.matchAll(/'(\.[a-z0-9]+)'/g)].map((m) => m[1]!)
    expect(extensions).toHaveLength(14)
    for (const extension of extensions) expect(fileTypeOf(`x${extension}`), extension).toBeDefined()
  })
})
