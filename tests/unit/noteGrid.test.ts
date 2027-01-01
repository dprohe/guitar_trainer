import { describe, expect, it } from 'vitest'
import { changeBeat, changeSteps, customToPattern, emptyPattern, keyFifths, type CustomPattern } from '../../src/core/technique/customPattern'
import { findPattern, sectionsFor } from '../../src/core/technique/library'
import { degreeLabel, keyLabel, lengthsFor, placeNote, timedNotes, type GridNote } from '../../src/core/technique/noteGrid'
import { engraveHand } from '../../src/core/technique/piano'
import { judgeNotes, partIn, roundKeys, voicePass } from '../../src/core/voice/patterns'
import { toMidi } from '../../src/core/theory/notes'

const place = (c: CustomPattern, ...notes: (Partial<GridNote> & { row: number; step: number })[]) =>
  notes.reduce((all, n) => placeNote(all, { hand: 'R', length: '4', ...n }), c)
const piano = { ...emptyPattern('piano'), id: 'p', name: 'Mine' }
const voice = { ...emptyPattern('voice'), id: 'v', name: 'Mine' }

describe('patterns of your own for piano', () => {
  it('plays chords, both hands and fingers', () => {
    const c = place(piano, { row: 60, step: 0, length: '2', finger: 1 }, { row: 64, step: 0, length: '4', finger: 3 }, { row: 67, step: 4 }, { row: 48, step: 0, hand: 'L', length: '1', finger: 5 })
    const p = customToPattern(c)
    expect(p.piano!.notes.map((n) => [toMidi(n.note), n.beat, n.duration, n.hand, n.finger])).toEqual([
      [48, 0, 4, 'L', 5], [60, 0, 1, 'R', 1], [64, 0, 1, 'R', 3], [67, 2, 1, 'R', undefined]])
    expect(findPattern('custom|p', [c])).toEqual(p)
    expect(sectionsFor('piano').at(-1)!.id).toBe('custom')
  })

  it('takes a note away, or changes it', () => {
    const one = place(piano, { row: 60, step: 0 })
    expect(place(one, { row: 60, step: 0 }).cells).toEqual({})
    expect(place(one, { row: 60, step: 0, finger: 2 }).cells).toEqual({ '60/0': 'R:4:2' })
  })

  it('ends a note when the hand plays again or the bar ends', () => {
    const c = place({ ...piano, bars: 2 }, { row: 60, step: 0, length: '1' }, { row: 62, step: 3, length: '8' }, { row: 64, step: 6, length: '1' })
    expect(timedNotes(c).map((n) => n.duration)).toEqual([1.5, 0.5, 1])
    expect(customToPattern(c).bars).toBe(2)
  })

  it('spells keys by the key signature', () => {
    const names = (fifths: number, ...rows: number[]) => rows.map((r) => keyLabel(r, fifths))
    expect(names(0, 60, 61, 63, 66, 68, 70)).toEqual(['C4', 'C#4', 'Eb4', 'F#4', 'G#4', 'Bb4'])
    expect(names(-3, 63, 68, 70, 71)).toEqual(['Eb4', 'Ab4', 'Bb4', 'B4'])
    expect(names(6, 65, 71)).toEqual(['E#4', 'B4'])
    expect(keyFifths({ ...piano, root: 'A', minor: true })).toBe(0)
    for (let fifths = -6; fifths <= 6; fifths++) for (let midi = 21; midi <= 108; midi++) {
      expect(keyLabel(midi, fifths)).toMatch(/^[A-G](#|b){0,2}\d$/)
    }
  })

  it('can always be written on a staff', () => {
    let seed = 7
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let i = 0; i < 1500; i++) {
      const stepsPerBeat = 1 + random(4)
      const beatsPerBar = 2 + random(6)
      let c: CustomPattern = { ...piano, stepsPerBeat, beatsPerBar, bars: 2 }
      const lengths = lengthsFor(stepsPerBeat)
      for (let k = 0; k <= random(12); k++) {
        c = place(c, { row: 40 + random(40), step: random(2 * beatsPerBar * stepsPerBeat), hand: random(2) ? 'R' : 'L', length: lengths[random(lengths.length)]!.id })
      }
      if (i % 3 === 0) c = changeSteps(c, 1 + random(4))
      if (i % 2 === 0) for (let k = 0; k <= random(5); k++) {
        c = changeBeat(c, random(2 * beatsPerBar), 1 + random(4))
        const all = lengthsFor(1, 2, 3, 4)
        c = place(c, { row: 40 + random(40), step: random(beatsPerBar), hand: random(2) ? 'R' : 'L', length: all[random(all.length)]!.id })
      }
      if (Object.keys(c.cells).length === 0) continue
      const p = customToPattern(c)
      for (const hand of ['R', 'L'] as const) for (const bar of [0, 1]) {
        let figures: ReturnType<typeof engraveHand> = []
        expect(() => { figures = engraveHand(p.piano!, hand, bar, beatsPerBar) }, JSON.stringify([c.stepsPerBeat, beatsPerBar, hand, bar, timedNotes(c).map((n) => [n.hand, n.beat, n.duration])])).not.toThrow()
        const whole = figures.length === 1 && figures[0]!.notes.length === 0
        if (!whole) expect(figures.reduce((sum, f) => sum + f.duration, 0), JSON.stringify(c)).toBeCloseTo(beatsPerBar)
      }
    }
  })
})

describe('a grid that differs between beats', () => {
  const beats = (c: CustomPattern) => customToPattern(c).drums!.hits.map((h) => h.beat)
  const own = { ...emptyPattern('drums'), id: 'd', name: 'Fill', stepsPerBeat: 4, cells: { 'snare/0': 'x', 'snare/5': 'x', 'snare/8': 'X', 'snare/12': 'x' } }
  it('changes one beat and leaves the others where they are', () => {
    const mixed = changeBeat(own, 2, 3)
    expect(mixed.cells).toEqual({ 'snare/0': 'x', 'snare/5': 'x', 'snare/8': 'X', 'snare/11': 'x' })
    expect(beats({ ...mixed, cells: { ...mixed.cells, 'snare/9': 'x', 'snare/10': 'x' } })).toEqual([0, 1.25, 2, 2 + 1 / 3, 2 + 2 / 3, 3])
    expect(customToPattern(mixed).drums!.perBeat).toEqual([4, 4, 3, 4])
    // Back again, nothing is left of it.
    expect(changeBeat(mixed, 2, 4)).toEqual(own)
  })
  it('takes away only the notes of that beat that do not fit', () => {
    expect(Object.keys(changeBeat(own, 1, 3).cells)).toEqual(['snare/0', 'snare/7', 'snare/11'])
    expect(changeSteps(changeBeat(own, 2, 3), 1)).toEqual({ ...own, stepsPerBeat: 1, cells: { 'snare/0': 'x', 'snare/2': 'X', 'snare/3': 'x' } })
  })
  it('works on strings', () => {
    const c = { ...emptyPattern('guitar'), id: 'g', name: 'Lick', stepsPerBeat: 4, beatSteps: { 1: 3 }, cells: { '1/3': '5', '1/5': '7', '1/7': '8' } }
    expect(customToPattern(c).notes.map((n) => [n.beat, n.duration])).toEqual([[0.75, expect.closeTo(7 / 12)], [expect.closeTo(4 / 3), expect.closeTo(2 / 3)], [2, 2]])
  })
  it('ends notes where they can be written', () => {
    // A dotted quarter note would end in the middle of a triplet.
    const c = place({ ...piano, stepsPerBeat: 4, beatSteps: { 1: 3 } }, { row: 60, step: 0, length: '4.' }, { row: 62, step: 5, length: '4' })
    expect(timedNotes(c).map((n) => n.duration)).toEqual([1, expect.closeTo(2 / 3)])
  })
})

describe('patterns of your own for voice', () => {
  const c = place(voice, { row: 0, step: 0 }, { row: 3, step: 2, length: '8' }, { row: 7, step: 4, length: '2' })
  it('has one note at a time, with room to breathe', () => {
    expect(place(c, { row: 5, step: 0 }).cells['0/0']).toBeUndefined()
    const p = customToPattern({ ...c, minor: true })
    expect(p.voice).toEqual({ chord: [0, 3, 7], notes: [{ beat: 0, duration: 1, step: 0 }, { beat: 1, duration: 0.5, step: 3 }, { beat: 2, duration: 2, step: 7 }] })
  })
  it('is moved through the range and judged like the others', () => {
    const p = customToPattern(c)
    const [key] = roundKeys(p.voice!, [48, 60], 'up')
    expect(key).toBe(48)
    expect(voicePass(p, 60, key!, false).beats).toBe(8)
    const own = partIn(p.voice!, key!)
    const readings = own.flatMap((n) => Array.from({ length: Math.floor(n.duration / 0.05) }, (_, i) => ({ beat: n.beat + i * 0.05, midi: n.midi })))
    expect(judgeNotes(own, readings, 0.05, 40).every((r) => r.right)).toBe(true)
  })
  it('names rows like the steps of a scale', () => {
    expect([-5, -1, 0, 3, 7, 12, 15].map(degreeLabel)).toEqual(['low 5', 'low 7', '1', 'b3', '5', '8', 'b10'])
    expect(sectionsFor('voice').at(-1)!.id).toBe('custom')
  })
  it('needs a name and a note', () => {
    expect(() => customToPattern({ ...c, name: ' ' })).toThrow('name')
    expect(() => customToPattern(voice)).toThrow()
    expect(() => customToPattern({ ...voice, name: 'x' })).toThrow('at least one note')
  })
})
