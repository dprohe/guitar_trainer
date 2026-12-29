import { describe, expect, it } from 'vitest'
import { canPick, parsePickId, PICK_EXERCISES, pickExample, pickId, PICKINGS, pickPattern, type PickSpec } from '../../src/core/technique/fingerpicking'
import { findPattern } from '../../src/core/technique/library'

const spec = (id: string, part: Partial<PickSpec> = {}): PickSpec =>
  ({ ...PICKINGS.find((p) => p.id === id)!, swing: false, chords: ['C:maj:open'], barsEach: 1, ...part })
const plays = (id: string, chord: string) => pickExample(id, chord).notes.map((n) => `${n.finger}${n.string}`).join(' ')

describe('fingerpicking', () => {
  it('fills whole bars, and never gives two fingers or two notes the same string at once', () => {
    for (const p of PICKINGS) {
      expect(p.steps.split(' '), p.name).toHaveLength(p.beatsPerBar * p.perBeat)
      for (const chord of ['C:maj:open', 'G:maj:open', 'D:maj:open', 'E:min:open', 'A:min:open', 'F:maj:E', 'B:min:A', 'E:7:open', 'E:m7:open']) {
        const { notes } = pickExample(p.id, chord)
        // A finger that stays on its string never has to jump. Only the thumb moves.
        const strings = (finger: string) => new Set(notes.filter((n) => n.finger === finger).map((n) => n.string))
        for (const f of ['i', 'm', 'a']) expect(strings(f).size, `${p.name} ${chord} ${f}`).toBeLessThanOrEqual(1)
        for (const beat of new Set(notes.map((n) => n.beat))) {
          const together = notes.filter((n) => n.beat === beat)
          expect(new Set(together.map((n) => n.string)).size).toBe(together.length)
        }
      }
    }
  })
  it('starts on the lowest note of the chord and moves over for chords on the D string', () => {
    expect(plays('up', 'C:maj:open')).toBe('p5 i3 m2 a1 p5 i3 m2 a1')
    expect(plays('up', 'G:maj:open')).toBe('p6 i3 m2 a1 p6 i3 m2 a1')
    expect(plays('up', 'D:maj:open')).toBe('p4 i3 m2 a1 p4 i3 m2 a1')
    expect(plays('travis-pinch', 'C:maj:open')).toBe('p5 m2 p4 i3 p5 m2 p4 i3')
    expect(plays('travis-pinch', 'D:maj:open')).toBe('p4 m1 p3 i2 p4 m1 p3 i2')
  })
  it('lets strings ring until they are played again or the chord changes', () => {
    const one = pickExample('up', 'C:maj:open').notes
    expect(one.slice(0, 4).map((n) => n.duration)).toEqual([2, 2, 2, 2])
    expect(one.at(-1)!.duration).toBe(0.5)
    const two = pickPattern(spec('rolling', { chords: ['C:maj:open', 'G:maj:open'], barsEach: 2 }))
    expect(two.bars).toBe(4)
    expect(two.chords).toEqual([{ beat: 0, name: 'C' }, { beat: 8, name: 'G' }])
    for (const n of two.notes) {
      expect(n.duration).toBeGreaterThan(0)
      expect(n.beat + n.duration).toBeLessThanOrEqual(n.beat < 8 ? 8 : 16)
    }
  })
  it('swings eighth notes, but not triplets', () => {
    expect(pickPattern(spec('up', { swing: true })).notes[1]!.beat).toBeCloseTo(2 / 3)
    expect(pickId(spec('six-eight', { swing: true }))).toBe(pickId(spec('six-eight')))
  })
  it('refuses chords without the strings for it', () => {
    expect(canPick(['A:dim:open'], spec('up'))).toBe(false)
    expect(canPick(['E:5:open'], spec('thumb'))).toBe(true)
    expect(canPick(['E:5:open'], spec('travis-in'))).toBe(false)
    expect(canPick([], spec('up'))).toBe(false)
    expect(() => pickPattern(spec('up', { chords: ['A:dim:open'] }))).toThrow('cannot be played')
  })
  it('is found again by its id, which is only written in one way', () => {
    for (const p of PICK_EXERCISES.patterns) expect(findPattern(p.id, [])).toEqual(p)
    expect(new Set(PICK_EXERCISES.patterns.map((p) => p.id)).size).toBe(PICKINGS.length)
    const id = pickId(spec('up'))
    expect(id).toBe('pick|P i m a P i m a|4|2|even|1|C:maj:open')
    for (const bad of [id.replace('|1|', '|2|'), id.replace('even', 'odd'), id.replace('P i m a P', 'P i m m P'), `${id}|x`, id.replace('C:maj', 'H:maj')]) {
      expect(parsePickId(bad), bad).toBeUndefined()
    }
  })
})
