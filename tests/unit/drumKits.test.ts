import { existsSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DRUM_FILES, DRUM_KITS, drumFile, layerFor } from '../../src/audio/drumKits'
import { DRUM_KINDS } from '../../src/core/technique/drumKey'

describe.each(DRUM_KITS)('$name', ({ id }) => {
  const kit = DRUM_FILES[id]
  it('has every drum, from soft to loud', () => {
    for (const { id: drum } of DRUM_KINDS) {
      const limits = kit[drum].map((l) => l.upTo ?? Infinity)
      expect(limits.at(-1), drum).toBe(Infinity)
      expect([...limits].sort((a, b) => a - b), drum).toEqual(limits)
      for (const { level } of kit[drum].flatMap((l) => l.takes)) expect(level, drum).toBeGreaterThan(0)
    }
  })
  it('has all of its files, and no others', () => {
    const files = Object.values(kit).flatMap((layers) => layers.flatMap((l) => l.takes.map((t) => t.file)))
    for (const file of files) expect(existsSync(`public${drumFile(id, file)}`), file).toBe(true)
    expect(readdirSync(`public/drums/${id}`)).toHaveLength(files.length)
  })
})

it('soft, normal and loud notes use different recordings', () => {
  const { snare } = DRUM_FILES.unruly
  // A ghost note, a normal note and an accent
  expect([0.3, 0.8, 1.2, 5].map((gain) => snare.indexOf(layerFor(snare, gain)))).toEqual([0, 1, 2, 2])
})
