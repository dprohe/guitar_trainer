import { describe, expect, it } from 'vitest'
import { judge } from '../../src/core/quiz/common'
import { MODULES } from '../../src/core/quiz/modules'
import { triadInScale } from '../../src/core/quiz/theory'
import type { QuizSettings } from '../../src/core/quiz/types'
import { chordType } from '../../src/core/theory/chords'
import { midiAt, parsePosition, positions, triadShapes } from '../../src/core/theory/fretboard'
import { parseDegree, parseNote, toMidi } from '../../src/core/theory/notes'
import { pitchOf } from '../../src/core/theory/pitches'
import { SCALES } from '../../src/core/theory/scales'

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}
const all = MODULES.flatMap((m) => m.exercises)
const byId = (id: string) => all.find((e) => e.id === id)!
const ask = (id: string, settings: Partial<QuizSettings> = {}, seed = 5, count = 400) => {
  const rng = seeded(seed)
  return Array.from({ length: count }, () => byId(id).generate({ ...byId(id).defaults, ...settings }, rng))
}
const pitchSet = (root: string, type: string) =>
  chordType(type).degrees.map((d) => (toMidi(parseNote(root)) + parseDegree(d).semitones) % 12)
    .filter((p, i, list) => list.indexOf(p) === i).sort((a, b) => a - b).join()

it('uses each exercise id once', () => expect(new Set(all.map((e) => e.id)).size).toBe(all.length))

describe.each(all)('$module: $title', (exercise) => {
  it('makes sound questions from every preset', () => {
    for (const preset of exercise.presets) {
      const rng = seeded(11)
      const asked = new Set<string>()
      const styles = exercise.styles.map((s) => s.id)
      for (let i = 0; i < 600; i++) {
        const q = exercise.generate({ ...exercise.defaults, items: preset.items, styles }, rng)
        asked.add(q.itemId)
        expect(judge(q, q.response === 'board' ? q.answers.slice(0, 1) : q.answers)).toBe(true)
        expect(new Set(q.options.map((o) => o.id)).size).toBe(q.options.length)
        expect(new Set(q.options.map((o) => o.label)).size).toBe(q.options.length)
        if (q.response === 'choice' || q.response === 'notes') for (const a of q.answers) expect(q.options.map((o) => o.id)).toContain(a)
        for (const name of q.notes ?? []) expect(name).not.toMatch(/##|bb/)
        for (const key of Object.keys(q.dimensions)) expect(exercise.dimensions.map((d) => d.id)).toContain(key)
        for (const e of q.events) expect(e.midi).toBeLessThanOrEqual(90)
      }
      expect([...asked].sort()).toEqual([...preset.items].sort())
    }
  })
  it('explains when nothing is selected', () => {
    expect(() => exercise.generate({ ...exercise.defaults, items: [] })).toThrow(/^Choose at least/)
  })
})

describe('fretboard', () => {
  it('knows standard tuning', () => {
    const at = (id: string) => pitchOf(midiAt(parsePosition(id))).id
    expect(['s6f0', 's5f0', 's4f0', 's3f0', 's2f0', 's1f0'].map(at)).toEqual(['E', 'A', 'D', 'G', 'B', 'E'])
    expect(at('s6f3')).toBe('G')
    expect(at('s5f3')).toBe('C')
    expect(at('s2f1')).toBe('C')
    expect(midiAt(parsePosition('s1f24'))).toBe(88)
  })
  it('stays inside the chosen strings and frets', () => {
    for (const id of ['fret-name', 'fret-find', 'fret-triad']) {
      for (const q of ask(id, { strings: [4, 3, 2], frets: [5, 12] })) {
        const spots = q.board!.marks.length ? q.board!.marks : q.answers
        for (const p of spots.map(parsePosition)) {
          expect([4, 3, 2]).toContain(p.string)
          expect(p.fret).toBeGreaterThanOrEqual(5)
          expect(p.fret).toBeLessThanOrEqual(12)
        }
      }
    }
  })
  it('accepts every matching place, and only those, when finding a note', () => {
    for (const q of ask('fret-find', { styles: ['string', 'anywhere'], frets: [0, 24] }, 3, 200)) {
      for (const p of positions(q.board!.clickable, q.board!.frets)) {
        expect(judge(q, [`s${p.string}f${p.fret}`])).toBe(pitchOf(midiAt(p)).id === q.itemId)
      }
    }
  })
  it('finds the familiar open G shape', () => {
    const shapes = triadShapes(7, [0, 4, 7], [4, 3, 2], [0, 4])
    expect(shapes).toContainEqual({ inversion: 2, positions: [{ string: 4, fret: 0 }, { string: 3, fret: 0 }, { string: 2, fret: 0 }] })
  })
  it('shows the notes of the triad it asks for, with one right choice', () => {
    for (const q of ask('fret-triad', { items: ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'] })) {
      const shown = q.board!.marks.map((m) => midiAt(parsePosition(m)) % 12).sort((a, b) => a - b).join()
      const matching = q.options.filter((o) => pitchSet(...(o.id.split(':') as [string, string])) === shown)
      expect(matching.map((o) => o.id)).toEqual(q.answers)
      expect(q.options).toHaveLength(8)
    }
  })
  it('explains impossible settings', () => {
    expect(() => ask('fret-triad', { strings: [6, 4, 2] })).toThrow('No triads fit')
    expect(() => ask('fret-name', { strings: [] })).toThrow('at least one string')
    expect(() => ask('fret-name', { frets: [9, 3] })).toThrow('first fret')
    expect(() => ask('fret-find', { items: ['C'], strings: [6], frets: [0, 2] })).toThrow('None of these notes')
  })
})

describe('theory', () => {
  const triads = (id: string) => [0, 1, 2, 3, 4, 5, 6].map((i) => triadInScale(SCALES.find((s) => s.id === id)!, i).id)
  it('knows the chords of common keys', () => {
    expect(triads('ionian')).toEqual(['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'])
    expect(triads('harmonicMinor')).toEqual(['min', 'dim', 'aug', 'min', 'maj', 'maj', 'dim'])
  })
  it('offers one right chord name', () => {
    const items = byId('theory-chord').catalogue().map((o) => o.id)
    for (const q of ask('theory-chord', { items, styles: ['root', 'mixed'] })) {
      const right = pitchSet(...(q.answers[0]!.split(':') as [string, string]))
      expect(q.options.filter((o) => pitchSet(...(o.id.split(':') as [string, string])) === right)).toHaveLength(1)
    }
  })
  it('separates a wrong root from a wrong type in statistics', () => {
    const q = ask('theory-chord', {}, 1, 1)[0]!
    const [root, type] = q.answers[0]!.split(':')
    expect(q.recordAs!([`${root}:${type}`])).toBe(type)
    expect(q.recordAs!([`${root === 'C' ? 'D' : 'C'}:${type}`])).toBe('wrongRoot')
  })
  it('hides exactly the note it asks for', () => {
    for (const q of ask('theory-missing', { items: ['mixolydian', 'blues'] })) {
      expect(q.notes!.filter((n) => n === '?')).toHaveLength(1)
      expect(q.notes).not.toContain(q.options.find((o) => o.id === q.answers[0])!.label)
    }
  })
  it('needs exactly the right notes when writing a scale', () => {
    const q = ask('theory-write-scale', {}, 1, 1)[0]!
    expect(judge(q, [...q.answers].reverse())).toBe(true)
    expect(judge(q, q.answers.slice(1))).toBe(false)
    expect(judge(q, q.options.map((o) => o.id))).toBe(false)
  })
})
