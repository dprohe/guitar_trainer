import { describe, expect, it } from 'vitest'
import { customToPattern, emptyPattern, type CustomPattern } from '../../src/core/technique/customPattern'
import { playIn, refit, type Played, type Take } from '../../src/core/technique/playIn'
import { timedNotes } from '../../src/core/technique/noteGrid'

const drums = { ...emptyPattern('drums'), id: 'd', name: 'Mine' }
const piano = { ...emptyPattern('piano'), id: 'p', name: 'Mine' }
const take = (notes: Played[], more: Partial<Take> = {}): Take => ({ notes, tempo: 60, grids: [4, 3], ...more })
const snare = (...beats: number[]) => beats.map((beat): Played => ({ beat, row: 'snare' }))
const beatsOf = (c: CustomPattern) => customToPattern(c).drums!.hits.map((h) => Math.round(h.beat * 1000) / 1000)
let seed = 3
const shake = (size: number) => (((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1) * size

describe('patterns that are played in', () => {
  it('tells sixteenth notes from triplets, beat by beat, although they are not played exactly', () => {
    const exact = [0, 0.25, 0.5, 0.75, 1, 4 / 3, 5 / 3, 2, 2.5, 3, 3 + 1 / 3, 3 + 2 / 3]
    for (let i = 0; i < 200; i++) {
      const c = playIn(drums, take(snare(...exact.map((b) => b + shake(0.035)))))
      expect(customToPattern(c).drums!.perBeat).toEqual([4, 3, 4, 3])
      expect(beatsOf(c)).toEqual(exact.map((b) => Math.round(b * 1000) / 1000))
    }
  })
  it('never makes notes shorter than was asked for', () => {
    for (let i = 0; i < 100; i++) {
      const c = playIn(drums, take(snare(...Array.from({ length: 12 }, () => 2 + shake(2))), { grids: [2] }))
      for (const beat of beatsOf(c)) expect(beat * 2).toBe(Math.round(beat * 2))
    }
  })
  it('puts what comes just before the start at the start', () => {
    expect(beatsOf(playIn(drums, take(snare(-0.08, 1, 3.95))))).toEqual([0, 1])
  })
  it('keeps what is there, and its place', () => {
    const c = { ...drums, stepsPerBeat: 4, cells: { 'hat/1': 'x', 'hat/4': 'x' } }
    const next = playIn(c, take(snare(1 / 3, 2 / 3, 1, 4 / 3, 5 / 3)))
    // The first beat has a sixteenth note, so it cannot become a triplet.
    expect(customToPattern(next).drums!.perBeat).toEqual([4, 3, 4, 4])
    expect(beatsOf(next)).toEqual([0.25, 0.25, 0.75, 1, 1, 1.333, 1.667])
  })
  it('hears accents and ghost notes, for each drum by itself', () => {
    const c = playIn(drums, take([[0, 70], [1, 75], [2, 110], [3, 25]].map(([beat, force]): Played => ({ beat: beat!, row: 'snare', force: force! }))
      .concat([0, 1, 2, 3].map((beat) => ({ beat, row: 'kick', force: 115 }))), { touches: true }))
    expect(customToPattern(c).drums!.hits.filter((h) => h.drum === 'snare').map((h) => h.touch)).toEqual(['normal', 'normal', 'accent', 'ghost'])
    expect(customToPattern(c).drums!.hits.filter((h) => h.drum === 'kick').every((h) => h.touch === 'normal')).toBe(true)
  })
  it('puts a beat that was understood wrongly in order again', () => {
    const played = take(snare(0, 0.7, 1))
    const wrong = playIn(drums, played)
    expect(beatsOf(wrong)).toEqual([0, 0.667, 1])
    const right = refit(wrong, 0, 4, [played])
    expect(beatsOf(right)).toEqual([0, 0.75, 1])
    expect(beatsOf(refit(right, 0, 3, [played]))).toEqual([0, 0.667, 1])
    // A note that was added by hand stays, and one that was taken away does not come back.
    const cells: Record<string, string> = { ...right.cells, 'kick/8': 'x' }
    expect(cells['snare/0']).toBe('x')
    delete cells['snare/0']
    expect(beatsOf(refit({ ...right, cells }, 0, 3, [played]))).toEqual([0.667, 1, 2])
  })
  it('moves a note to the next beat and back', () => {
    const played = take(snare(0, 1 / 3, 0.86))
    const c = playIn(drums, { ...played, grids: [3] })
    expect(beatsOf(c)).toEqual([0, 0.333, 1])
    expect(beatsOf(refit(c, 0, 4, [played]))).toEqual([0, 0.25, 0.75])
  })
})

describe('piano patterns that are played in', () => {
  const key = (row: number, beat: number, until?: number): Played => ({ row, beat, ...(until !== undefined && { until }) })
  const shown = (c: CustomPattern) => timedNotes(c).map((n) => [n.hand, n.row, Math.round(n.beat * 1000) / 1000, Math.round(n.duration * 1000) / 1000])
  it('keeps a chord together and gives notes their length', () => {
    // The chord lies around the middle between two steps. The note after it is short, and the last one is still held.
    const c = playIn(piano, take([key(60, 0.11, 0.9), key(64, 0.14, 0.95), key(67, 1, 1.24), key(72, 2)], { hand: 'R' }))
    const steps = new Set(timedNotes(c).filter((n) => n.row < 67).map((n) => n.step))
    expect(steps.size).toBe(1)
    expect(shown(c).slice(2)).toEqual([['R', 67, 1, 0.25], ['R', 72, 2, 2]])
  })
  it('replaces one hand and leaves the other', () => {
    const c = { ...piano, stepsPerBeat: 2, cells: { '48/0': 'L:1:5', '60/0': 'R:4:1' } }
    expect(shown(playIn(c, take([key(62, 0, 0.9), key(64, 1, 1.9), key(65, 2, 3.9)], { hand: 'R', grids: [2] })))).toEqual([
      ['L', 48, 0, 4], ['R', 62, 0, 1], ['R', 64, 1, 1], ['R', 65, 2, 2]])
  })
  it('can always be written on a staff', () => {
    for (let i = 0; i < 500; i++) {
      const notes = Array.from({ length: 10 }, () => 2 + shake(1.95)).map((beat) => key(60 + Math.round(shake(12)), beat, beat + 0.5 + shake(0.45)))
      const c = playIn(playIn(piano, take(notes, { hand: 'R' })), take(notes.slice(4).map((n) => ({ ...n, beat: n.beat / 2, until: n.beat })), { hand: 'L' }))
      expect(() => customToPattern(c)).not.toThrow()
      expect(timedNotes(c).length).toBeGreaterThan(5)
    }
  })
})
