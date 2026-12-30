import { describe, expect, it } from 'vitest'
import { modulesFor, partsOf } from '../../src/core/session/activities'
import { playedOn } from '../../src/core/instrument'
import type { PartReading } from '../../src/core/voice/part'
import { exercisesFor, findPattern, sectionOf } from '../../src/core/technique/library'
import { isDemo, judgeNotes, keyOf, parseSteps, partIn, rangeSummary, rateRound, roundKeys, voicePass } from '../../src/core/voice/patterns'
import { USUAL_RANGE } from '../../src/core/voice/voice'

const all = exercisesFor('voice').flatMap((g) => g.patterns)
const EVERY = 0.05
/** Sings each note, some half steps off */
const singing = (own: readonly { beat: number; duration: number; midi: number }[], off: (i: number) => number | null): PartReading[] =>
  own.flatMap((n, i) => Array.from({ length: Math.round(n.duration / EVERY) }, (_, k) => {
    const by = off(i)
    return { beat: n.beat + k * EVERY, midi: by === null ? null : n.midi + by }
  }))

describe('patterns to sing', () => {
  it('fill whole bars, one note after the other, and can be found again', () => {
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
    for (const p of all) {
      expect(playedOn(p.id)).toBe('voice')
      expect(findPattern(p.id, [])).toBe(p)
      expect(partsOf('technique', 'voice').map((x) => x.id)).toContain(`technique/${sectionOf(p.id)}`)
      let beat = 0
      for (const n of p.voice!.notes) { expect(n.beat, p.id).toBeCloseTo(beat); beat += n.duration }
      expect(beat, p.id).toBe(p.bars * 4)
      expect(p.voice!.notes.at(-1)!.duration, p.id).toBeGreaterThanOrEqual(1)
      expect(roundKeys(p.voice!, USUAL_RANGE, 'up').length, p.id).toBeGreaterThan(1)
    }
    expect(modulesFor('voice').map((m) => m.id)).toContain('technique')
  })
  it('read steps of the scale', () => {
    expect(parseSteps('1 b3 5:2 8 0 -2', 0.5).map((n) => n.step)).toEqual([0, 3, 7, 12, -1, -5])
    expect(() => parseSteps('1 x', 1)).toThrow('Cannot read')
  })
  it('go up through the range and down again, after a round to listen to', () => {
    const { voice } = findPattern('voice|five-up-down', [])!
    const keys = roundKeys(voice!, [55, 65], 'up')
    expect(keys).toEqual([55, 56, 57, 58, 57, 56])
    expect([1, 2, 3, 7, 8].map((pass) => keyOf(keys, pass))).toEqual([55, 55, 56, 56, 55])
    expect([1, 2].map(isDemo)).toEqual([true, false])
    expect(roundKeys(voice!, [55, 65], 'stay')).toEqual([56])
    expect(() => roundKeys(findPattern('voice|major', [])!.voice!, [55, 63], 'up')).toThrow('wider than your range')
  })
  it('begin each round with a bar of the chord', () => {
    const pattern = findPattern('voice|five-down', [])!
    const demo = voicePass(pattern, 80, 60, true)
    expect(demo).toMatchObject({ lead: 4, beats: 4 + pattern.bars * 4, tempo: 80 })
    const notes = (pass: typeof demo) => pass.events.flatMap((e) => ('midi' in e && e.beat >= 4 ? [e] : []))
    expect(notes(demo).map((n) => n.midi)).toEqual([67, 65, 64, 62, 60])
    expect(notes(demo).every((n) => n.part === 'left')).toBe(true)
    expect(notes(voicePass(pattern, 80, 60, false)).every((n) => n.part === undefined)).toBe(true)
  })
  it('give 9 or 10 only for rounds without mistakes', () => {
    const own = partIn(findPattern('voice|five-up-down', [])!.voice!, 60)
    const rate = (off: (i: number) => number | null) => rateRound(judgeNotes(own, singing(own, off), EVERY, 40), 40)
    expect(rate(() => 0.1)).toBe(10)
    expect(rate(() => 0.3)).toBe(9)
    expect(rate((i) => (i === 3 ? 0.8 : 0))).toBe(8)
    expect(rate((i) => (i % 2 ? 0.8 : 0))).toBe(4)
    expect(rate((i) => (i > 0 ? null : 0))).toBe(1)
  })
  it('tell which part of the range is hard', () => {
    const some = (midi: number, cents: number, right: boolean) => Array.from({ length: 9 }, (_, i) => ({ midi, cents: cents + (i % 3) - 1, right }))
    expect(rangeSummary([...some(56, 0, true), ...some(71, -45, false)], [55, 72])).toEqual([
      'Low notes: 9 of 9 in tune.', 'High notes: 0 of 9 in tune.', 'Your high notes are about 45 cents flat on average.',
    ])
  })
})
