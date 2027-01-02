import { describe, expect, it } from 'vitest'
import { judge } from '../../src/core/quiz/common'
import { drawShape, nameShape } from '../../src/core/quiz/chordShapes'
import { chordChangeId, chordChangePattern, COMMON_CHANGES, parseChordChangeId, randomChords } from '../../src/core/technique/chordChanges'
import { findPattern } from '../../src/core/technique/library'
import { patternPass } from '../../src/core/technique/patterns'
import { CHORDS, chordType } from '../../src/core/theory/chords'
import {
  barre, chordShape, FORMS, parseShapeId, shapePositions, shapesIn, shapeSymbol, shapeText, type ChordShape,
} from '../../src/core/theory/chordShapes'
import { midiAt } from '../../src/core/theory/fretboard'
import { COMMON_ROOTS, parseDegree, parseNote, toMidi } from '../../src/core/theory/notes'

const forms = FORMS.map((f) => f.id)
const every = shapesIn({ roots: COMMON_ROOTS, types: CHORDS.map((c) => c.id), forms })
const pitch = (root: string, degree: string) => (toMidi(parseNote(root)) + parseDegree(degree).semitones) % 12
const sounding = (s: ChordShape) => shapePositions(s).map((p) => midiAt(p) % 12)
const text = (id: string) => shapeText(parseShapeId(id)!)
const ids = (frets: string) => [...frets].flatMap((f, i) => (f === 'x' ? [] : [`s${6 - i}f${f}`]))
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

describe('chord shapes', () => {
  it('spell the chord they are named after, with the root in the bass', () => {
    expect(every.length).toBeGreaterThan(600)
    for (const s of every) {
      const { degrees } = chordType(s.type)
      const notes = sounding(s)
      const wanted = degrees.map((d) => pitch(s.root, d))
      expect(s.frets, s.id).toHaveLength(6)
      for (const n of notes) expect(wanted, `${s.id} ${shapeText(s)}`).toContain(n)
      // Only the fifth is ever left out, as is usual on guitar.
      for (const d of degrees.filter((x) => x !== '5')) expect(notes, `${s.id} needs ${d}`).toContain(pitch(s.root, d))
      const midi = shapePositions(s).map(midiAt)
      expect(Math.min(...midi), s.id).toBe(midi[0])
      expect(midi[0]! % 12, s.id).toBe(pitch(s.root, '1'))
    }
  })
  it('can be reached by one hand and stay on the drawn neck', () => {
    for (const s of every) {
      const frets = shapePositions(s).map((p) => p.fret)
      expect(Math.max(...frets), s.id).toBeLessThanOrEqual(16)
      if (s.form === 'open') expect(frets, s.id).toContain(0)
      else {
        expect(Math.min(...frets), s.id).toBeGreaterThanOrEqual(1)
        expect(Math.max(...frets) - Math.min(...frets), s.id).toBeLessThanOrEqual(4)
      }
    }
  })
  it('match the familiar fingerings', () => {
    expect(['C:maj:open', 'F:maj:E', 'Bb:maj:A', 'B:min:A', 'E:7:A', 'E:min:E', 'A:min:A', 'Eb:maj:D', 'D:maj:C', 'A:maj:G'].map(text))
      .toEqual(['x32010', '133211', 'x13331', 'x24432', 'x79797', '12-14-14-12-12-12', 'x-12-14-14-13-12', 'xx1343', 'x54232', '542225'])
    expect(shapeSymbol(chordShape('Bb', 'm7', 'E')!)).toBe('Bbm7')
  })
  it('have the most common chords in every movable shape', () => {
    for (const form of forms.filter((f) => f !== 'open')) {
      for (const type of ['maj', 'min', '7', 'maj7', 'm7', 'dim', 'aug']) expect(chordShape('C', type, form), `${type} ${form}`).toBeDefined()
    }
  })
  it('know where a barre is needed', () => {
    expect(barre(parseShapeId('F:maj:E')!)).toEqual({ fret: 1, from: 6, to: 1 })
    expect(barre(parseShapeId('B:min:A')!)).toEqual({ fret: 2, from: 5, to: 1 })
    expect(barre(parseShapeId('C:9:A')!)).toBeUndefined()
    expect(barre(parseShapeId('C:maj:open')!)).toBeUndefined()
  })
  it('rejects unknown ids', () => {
    for (const id of ['', 'C', 'H:maj:E', 'C:nope:E', 'C:maj:Z', 'C:maj:E:x', 'F:maj:open']) expect(parseShapeId(id)).toBeUndefined()
  })
})

describe('chord shape quizzes', () => {
  const all = { ...nameShape.defaults, items: CHORDS.map((c) => c.id), styles: [...forms] }
  it('never offer a second chord that the shown notes could also be', () => {
    const rng = seeded(4)
    for (let i = 0; i < 3000; i++) {
      const q = nameShape.generate(all, rng)
      const shown = new Set(q.events.map((e) => e.midi % 12))
      const same = q.options.filter((o) => {
        const [root, type] = o.id.split(':') as [string, string]
        const full = chordType(type).degrees.map((d) => pitch(root, d))
        const bare = chordType(type).degrees.filter((d) => d !== '5').map((d) => pitch(root, d))
        return [...shown].every((n) => full.includes(n)) && bare.every((n) => shown.has(n))
      })
      expect(same.map((o) => o.id), q.reveal).toEqual(q.answers)
    }
  })
  it('keep to the chosen roots and shapes', () => {
    const rng = seeded(8)
    for (const exercise of [nameShape, drawShape]) {
      for (let i = 0; i < 300; i++) {
        const { dimensions: d } = exercise.generate({ ...all, roots: ['C', 'F#'], styles: ['A'] }, rng)
        expect(['C', 'F#']).toContain(d.root)
        expect(d.shape).toBe('A')
      }
    }
    expect(() => nameShape.generate({ ...all, roots: [] })).toThrow('at least one root')
    expect(() => nameShape.generate({ ...all, styles: [] })).toThrow('at least one shape')
    expect(() => nameShape.generate({ ...all, roots: ['F#'], styles: ['open'] })).toThrow('no such shape')
  })
  const drawing = (root: string, type: string, form: string) =>
    drawShape.generate({ ...all, items: [type], roots: [root], styles: [form] }, () => 0)
  it('accept usual variations of a drawn chord', () => {
    const g = drawing('G', 'maj', 'open')
    for (const f of ['320003', '320033', '3x0003']) expect(judge(g, ids(f)), f).toBe(true)
    expect(judge(drawing('E', 'm7', 'open'), ids('022030'))).toBe(true)
    expect(judge(drawing('C', 'maj', 'A'), ids('x3555x'))).toBe(true)
  })
  it('reject wrong, missing or misplaced notes', () => {
    const c = drawing('C', 'maj', 'A')
    for (const f of ['x32010', 'x35543', 'x355xx', 'xx5553', '335553', '']) expect(judge(c, ids(f)), f).toBe(false)
    expect(judge(c, [...ids('x35553'), 's4f3'])).toBe(false)
    expect(c.fits!('s4f5')).toBe(true)
    expect(c.fits!('s2f4')).toBe(false)
  })
  it('accept the reference drawing of every shape', () => {
    for (const s of every) {
      expect(judge(drawing(s.root, s.type, s.form), shapePositions(s).map((p) => `s${p.string}f${p.fret}`)), s.id).toBe(true)
    }
  })
})

describe('chord changes', () => {
  it('fill whole bars, repeating the chords if needed', () => {
    const p = chordChangePattern({ chords: ['G:maj:open', 'C:maj:open', 'D:maj:open'], beats: 2, strum: 'eighths' })
    expect(p.bars).toBe(3)
    expect(p.chords!.map((c) => c.name)).toEqual(['G', 'C', 'D', 'G', 'C', 'D'])
    expect(p.notes.filter((n) => n.stroke).slice(0, 3).map((n) => [n.beat, n.stroke])).toEqual([[0, 'down'], [0.5, 'up'], [1, 'down']])
    expect(patternPass(p, 60, 1).beats).toBe(16)
  })
  it('share a history between identical ways of playing', () => {
    const chords = ['G:maj:open', 'C:maj:open']
    expect(chordChangeId({ chords, beats: 1, strum: 'beats' })).toBe(chordChangeId({ chords, beats: 1, strum: 'once' }))
  })
  it('are found by id, and unknown ones are not', () => {
    for (const p of COMMON_CHANGES.patterns) expect(findPattern(p.id, [])).toEqual(p)
    for (const id of ['chords', 'chords|4|once|', 'chords|4|once|C:maj:open', 'chords|3|once|C:maj:open,G:maj:open',
      'chords|4|nope|C:maj:open,G:maj:open', 'chords|4|once|C:maj:open,H:maj:E']) {
      expect(parseChordChangeId(id)).toBeUndefined()
      expect(findPattern(id, [])).toBeUndefined()
    }
  })
  it('picks chords that always change', () => {
    const pool = shapesIn({ roots: ['C', 'G'], types: ['maj', 'min'], forms: ['E'] })
    const rng = seeded(2)
    for (let i = 0; i < 200; i++) {
      const got = randomChords(pool, 4, rng)
      got.forEach((id, n) => expect(id).not.toBe(got[(n + 1) % 4]))
    }
    expect(randomChords(pool.slice(0, 2), 3, rng)).toHaveLength(3)
    expect(() => randomChords(pool.slice(0, 1), 2, rng)).toThrow('at least two')
  })
})
