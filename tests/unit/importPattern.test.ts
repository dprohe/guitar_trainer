import * as alphaTab from '@coderline/alphatab'
import { describe, expect, it } from 'vitest'
import type { InstrumentId } from '../../src/core/instrument'
import { customToPattern, emptyPattern } from '../../src/core/technique/customPattern'
import { importBars } from '../../src/core/technique/importPattern'
import { toMidi } from '../../src/core/theory/notes'
import { writtenBars } from '../../src/modules/library/tabBars'

const read = (tex: string, instrument: InstrumentId, from = 1, to = from, track = 0) => {
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(tex)
  const bars = writtenBars(score, track, { from, to })
  const result = importBars(emptyPattern(instrument), bars)
  return { ...result, skipped: bars.skipped, played: customToPattern(result.pattern) }
}
const round = (n: number) => Math.round(n * 1000) / 1000

describe('patterns copied from a tab file', () => {
  it('copies a guitar riff with triplets, sixteenth notes and hammer-ons', () => {
    const { played, pattern, moved, left } = read(
      '\\title "Riff" . 0.6.4 3.6.8 5.6.8 | 5.3{h}.16 7.3.16 5.3.8 8.2.8{tu 3} 7.2.8{tu 3} 5.2.8{tu 3} (5.1 5.2).2', 'guitar', 2)
    expect(pattern).toMatchObject({ name: 'Riff, bar 2', bars: 1, beatsPerBar: 4, stepsPerBeat: 4, beatSteps: { 1: 3, 2: 1 } })
    expect(played.notes.map((n) => [n.string, n.fret, round(n.beat), n.slur])).toEqual([
      [3, 5, 0, undefined], [3, 7, 0.25, 'h'], [3, 5, 0.5, undefined], [2, 8, 1, undefined], [2, 7, 1.333, undefined], [2, 5, 1.667, undefined], [2, 5, 2, undefined], [1, 5, 2, undefined]])
    expect([moved, left]).toEqual([0, 0])
  })
  it('finds other places for notes in another tuning, and says which it cannot play', () => {
    const { played, left } = read('\\tuning E4 B3 G3 D3 A2 D2 . 0.6.4 2.6.4 5.6.4 0.5.4', 'guitar')
    expect(played.notes.map((n) => [n.string, n.fret, n.beat])).toEqual([[6, 0, 1], [6, 3, 2], [5, 0, 3]])
    expect(left).toBe(1)
  })
  it('says what it changed or left out', () => {
    const quick = read('. 5.3.32 7.3.32 5.3.32 7.3.32 5.3.8 x.3.4 5.3.2', 'guitar')
    expect(quick.skipped).toBe(1)
    expect(quick.moved + quick.left).toBeGreaterThan(0)
    expect(() => read('\\ts 7 8 . 5.3.8 5.3.8 5.3.8 5.3.8 5.3.8 5.3.8 5.3.8', 'guitar')).toThrow('time signature')
    expect(() => read('\\ts 4 4 . 5.3.1 | \\ts 3 4 5.3.2{d}', 'guitar', 1, 2)).toThrow('changes')
    expect(read('\\ts 6 8 . 5.3.4{d} 5.3.4{d}', 'guitar').played.notes.map((n) => n.beat)).toEqual([0, 1.5])
  })
  it('joins tied notes', () => {
    const { played } = read('\\instrument 0 \\tuning piano . c4.2 c4{t}.4 d4.4', 'piano')
    expect(played.piano!.notes.map((n) => [toMidi(n.note), n.beat, n.duration])).toEqual([[60, 0, 3], [62, 3, 1]])
  })
  it('keeps the hands and the key of a piano part', () => {
    const { pattern, played } = read('\\track "Piano" \\instrument 0 \\staff {score} \\tuning piano \\ks Eb . (eb4 g4).4 bb4.8{tu 3} ab4.8{tu 3} g4.8{tu 3} f4.2 \\staff {score} \\tuning piano \\ks Eb \\clef F4 . eb3.2 bb2.2', 'piano')
    expect(pattern.root).toBe('Eb')
    expect(played.piano!.fifths).toBe(-3)
    expect(played.piano!.notes.map((n) => [n.hand, toMidi(n.note), round(n.beat), round(n.duration)])).toEqual([
      ['L', 51, 0, 2], ['R', 63, 0, 1], ['R', 67, 0, 1], ['R', 70, 1, 0.333], ['R', 68, 1.333, 0.333], ['R', 67, 1.667, 0.333], ['L', 46, 2, 2], ['R', 65, 2, 2]])
  })
  it('copies drums with accents and ghost notes', () => {
    const { played } = read('\\track "Drums" \\instrument percussion . :8 (42 36) 42 (42 38{ac}) 42 :16 38{g} 38 38 38 :8{tu 3} 48 45 43', 'drums')
    expect(played.drums!.perBeat.slice(0, 3)).toEqual([2, 2, 4])
    expect(played.drums!.hits.filter((h) => h.drum === 'snare').map((h) => h.touch)).toEqual(['accent', 'ghost', 'normal', 'normal', 'normal'])
    expect(played.drums!.hits.slice(-3).map((h) => [h.drum, round(h.beat)])).toEqual([['tom1', 3], ['tom2', 3.333], ['tom3', 3.667]])
  })
  it('copies a melody for a voice, counted from the key note', () => {
    const { played } = read('\\ks G \\instrument 52 \\tuning piano . d4.4 g4.4 b4.4 d5.4', 'voice')
    expect(played.voice!.notes.map((n) => n.step)).toEqual([-5, 0, 4, 7])
  })
})
