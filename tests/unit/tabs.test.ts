import { importer, model } from '@coderline/alphatab'
import { describe, expect, it } from 'vitest'
import { parseBars } from '../../src/core/library/media'
import { bestTrack, mergeLinkedStaves, trackName } from '../../src/modules/library/tabFile'

const read = (tex: string) => importer.ScoreLoader.loadAlphaTex(tex)

describe('bars', () => {
  it('reads a range, with either end optional', () => {
    expect(parseBars('3', '8', 20)).toEqual({ from: 3, to: 8 })
    expect(parseBars('3', '', 20)).toEqual({ from: 3, to: 20 })
    expect(parseBars('', ' 8 ', 20)).toEqual({ from: 1, to: 8 })
    expect(parseBars('5', '5', 20)).toEqual({ from: 5, to: 5 })
    expect(parseBars('', '', 20)).toBeNull()
  })
  it.each([['0', '3'], ['1', '21'], ['2.5', '3'], ['a', ''], ['5', '4'], ['-1', '3']])('rejects %s to %s', (from, to) => {
    expect(() => parseBars(from, to, 20)).toThrow()
  })
})

describe('tab files', () => {
  it('shows a guitar first, then any tab', () => {
    const song = read(`\\track "Keys" \\instrument 0 . C4.4 | \\track "Bass" \\instrument 33 . 3.3.4 | \\track "" \\instrument 27 . 3.3.4`)
    expect(bestTrack(song)).toBe(2)
    expect(trackName(song, 1)).toBe('Bass')
    expect(trackName(song, 2)).toBe('Track 3')
    expect(bestTrack(read(`\\track "Bass" \\instrument 33 . 3.3.4`))).toBe(0)
  })
  it('merges notation and tab staves only when they hold the same notes', () => {
    const notes = (score: model.Score) => score.tracks[0]!.staves.map((s) => s.isStringed)
    const linked = read('\\track "G" \\staff{score} \\tuning piano . C4.4 D4.4 E4.4 F4.4 | \\staff{tabs} . 1.2.4 3.2.4 0.1.4 1.1.4')
    expect(notes(linked)).toEqual([false, true])
    mergeLinkedStaves(linked)
    expect(notes(linked)).toEqual([true])
    const different = read('\\track "G" \\staff{score} \\tuning piano . C4.4 D4.4 E4.4 F4.4 | \\staff{tabs} . 1.2.1')
    mergeLinkedStaves(different)
    expect(notes(different)).toHaveLength(2)
  })
})
