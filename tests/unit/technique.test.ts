import { describe, expect, it } from 'vitest'
import { LoopScheduler } from '../../src/audio/scheduler'
import { DEFAULT_AUTO, TempoCoach } from '../../src/core/technique/coach'
import { changeSteps, customToPattern, parseCell, type CustomPattern } from '../../src/core/technique/customPattern'
import { TECHNIQUE_EXERCISES } from '../../src/core/technique/exercises'
import { byDay, byTempo, scoresAtTempo } from '../../src/core/technique/history'
import { findPattern, sectionOf } from '../../src/core/technique/library'
import { patternPass, type Pattern } from '../../src/core/technique/patterns'
import {
  hasSevenNotes, positionNames, scalePattern, scalePatternId, scaleShape, SEQUENCES, SYSTEMS, type ScaleSpec,
} from '../../src/core/technique/scalePatterns'
import { midiAt } from '../../src/core/theory/fretboard'
import { COMMON_ROOTS, parseDegree, parseNote, toMidi } from '../../src/core/theory/notes'
import { SCALES } from '../../src/core/theory/scales'

const tab = (shape: { string: number; fret: number }[]) =>
  [6, 5, 4, 3, 2, 1].map((s) => shape.filter((p) => p.string === s).map((p) => p.fret).join(' ')).join(' | ')

describe('scale shapes', () => {
  const shape = (system: ScaleSpec['system'], position: number, root: string, scale: string) =>
    tab(scaleShape({ system, position, root, scale }))
  it.each([
    ['caged', 0, 'C', 'ionian', '7 8 10 | 7 8 10 | 7 9 10 | 7 9 10 | 8 10 | 7 8 10'],
    ['caged', 2, 'C', 'ionian', '0 1 3 | 0 2 3 | 0 2 3 | 0 2 | 0 1 3 | 0 1 3'],
    ['caged', 4, 'A', 'minorPentatonic', '5 8 | 5 7 | 5 7 | 5 7 | 5 8 | 5 8'],
    ['3nps', 0, 'G', 'ionian', '3 5 7 | 3 5 7 | 4 5 7 | 4 5 7 | 5 7 8 | 5 7 8'],
    ['3nps', 1, 'G', 'ionian', '5 7 8 | 5 7 9 | 5 7 9 | 5 7 9 | 7 8 10 | 7 8 10'],
    ['7pos', 0, 'C', 'ionian', '8 10 12 | 8 10 12 | 9 10 12 | 9 10 | 8 10 12 | 8 10 12'],
  ] as const)('%s %i in %s %s', (system, position, root, scale, frets) => {
    expect(shape(system, position, root, scale)).toBe(frets)
  })
  it('covers every scale note in order, within reach, for every choice', () => {
    for (const { id: system } of SYSTEMS) for (const scale of SCALES) {
      if (system !== 'caged' && !hasSevenNotes(scale.id)) continue
      for (const root of COMMON_ROOTS) positionNames(system, scale.id).forEach((_, position) => {
        const s = scaleShape({ system, position, root, scale: scale.id })
        const midi = s.map(midiAt)
        const pitches = new Set(scale.degrees.map((d) => (toMidi(parseNote(root)) + parseDegree(d).semitones) % 12))
        const expected = Array.from({ length: midi.at(-1)! - midi[0]! + 1 }, (_, i) => midi[0]! + i).filter((m) => pitches.has(m % 12))
        expect(midi).toEqual(expected)
        expect(Math.min(...s.map((p) => p.fret))).toBeGreaterThanOrEqual(0)
        expect(Math.max(...s.map((p) => p.fret))).toBeLessThanOrEqual(24)
      })
    }
  })
})

const everyPattern = (): Pattern[] => [
  ...TECHNIQUE_EXERCISES.flatMap((g) => g.patterns),
  ...SEQUENCES.flatMap((s) => [1, 2, 3, 4].flatMap((perBeat) => (['picked', 'legato'] as const).flatMap((articulation) => (['lowest', 'root'] as const).map((start) =>
    scalePattern({ system: '3nps', position: 2, root: 'Bb', scale: 'dorian', sequence: s.id, perBeat, articulation, start }))))),
]

describe('patterns', () => {
  it('fit whole bars, never overlap on a string, and can be found again by id', () => {
    const ids = everyPattern().map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const p of everyPattern()) {
      expect(findPattern(p.id, [])).toEqual(p)
      const length = p.bars * p.beatsPerBar
      p.notes.forEach((n, i) => {
        expect(n.beat + n.duration).toBeLessThanOrEqual(length + 1e-9)
        const next = p.notes[i + 1]
        // Only the strings of one chord may start together.
        if (p.id.startsWith('strum') && next?.beat === n.beat) expect(next.string).not.toBe(n.string)
        else if (p.chords && next?.beat === n.beat) expect(next.string).toBeLessThan(n.string)
        else expect(next?.beat ?? length).toBeGreaterThan(n.beat)
        const before = p.notes[i - 1]
        if (n.slur) {
          expect(before!.string).toBe(n.string)
          expect(Math.sign(n.fret - before!.fret)).toBe(n.slur === 'h' ? 1 : -1)
        }
      })
    }
  })
  it('returns nothing for ids that no longer make sense', () => {
    for (const id of ['', 'nope', 'custom|gone', 'scale|3nps|9|C|ionian|straight|4|picked', 'scale|3nps|0|C|blues|straight|4|picked']) {
      expect(findPattern(id, [])).toBeUndefined()
    }
  })
  it('plays thirds up and down', () => {
    const spec: ScaleSpec = { system: '7pos', position: 0, root: 'C', scale: 'ionian', sequence: 'thirds', perBeat: 2, articulation: 'picked', start: 'lowest' }
    const midi = scalePattern(spec).notes.map((n) => midiAt(n) - 48)
    expect(midi.slice(0, 6)).toEqual([0, 4, 2, 5, 4, 7])
    expect(midi.slice(-4)).toEqual([5, 2, 4, 0])
    expect(scalePatternId(spec)).toBe('scale|7pos|0|C|ionian|thirds|2|picked')
  })
  describe('starting on the root', () => {
    // A minor pentatonic with C as its lowest note: C D E G A C D E G A C D
    const spec: ScaleSpec = { system: 'caged', position: 0, root: 'A', scale: 'minorPentatonic', sequence: 'straight', perBeat: 2, articulation: 'picked', start: 'root' }
    const names = (s: ScaleSpec) => scalePattern(s).notes.map((n) => 'C D EF G A B'[midiAt(n) % 12]).join('')
    it('goes up, all the way down, and back to the root', () => {
      const shape = scaleShape(spec).map((p) => 'C D EF G A B'[midiAt(p) % 12]).join('')
      const r = shape.indexOf('A')
      expect(r).toBeGreaterThan(0)
      const down = [...shape].reverse().join('')
      expect(names(spec)).toBe(shape.slice(r) + down.slice(1) + shape.slice(1, r + 1))
      expect(names(spec)).toMatch(/^A.*A$/)
    })
    it('starts and ends every order on the same lowest root', () => {
      for (const { id: sequence } of SEQUENCES) for (const position of [0, 1, 2, 3, 4]) {
        const p = scalePattern({ ...spec, scale: 'dorian', sequence, position })
        const midi = p.notes.map((n) => midiAt(n))
        const lowest = Math.min(...midi)
        expect(midi[0]! % 12).toBe(9)
        expect(midi.at(-1)).toBe(midi[0])
        expect(midi[0]! - lowest).toBeLessThan(12)
        expect(new Set(midi).size).toBe(scaleShape({ ...spec, scale: 'dorian', position }).length)
      }
    })
    it('shares one history when the shape already starts on the root', () => {
      const already = { ...spec, position: 4 }
      expect(scalePattern(already)).toEqual(scalePattern({ ...already, start: 'lowest' }))
      expect(scalePatternId({ ...spec, start: 'lowest' })).toBe('scale|caged|0|A|minorPentatonic|straight|2|picked')
      expect(scalePatternId(spec)).toBe('scale|caged|0|A|minorPentatonic|straight|2|picked|root')
    })
  })
  it('sweeps diagonals of 1, 2, 3, 4, 4, 4, 3, 2 and 1 notes, up and back without a jump', () => {
    const { patterns } = TECHNIQUE_EXERCISES.find((g) => g.title === 'Diagonal spider')!
    const text = patterns.map((p) => p.notes.map((n) => `${n.string}:${n.fret}`))
    expect(text.map((n) => n.slice(0, 6).join(' '))).toEqual([
      '6:8 6:7 5:8 6:6 5:7 4:8', // up a string, up a fret
      '6:5 6:6 5:5 6:7 5:6 4:5', // up a string, down a fret
    ])
    patterns.forEach((p, k) => {
      const lengths = [1]
      p.notes.slice(1, 24).forEach((n, i) => {
        const before = p.notes[i]!
        const along = n.string - before.string === -1 && n.fret - before.fret === (k === 0 ? 1 : -1)
        if (along) lengths[lengths.length - 1]!++
        else lengths.push(1)
      })
      expect(lengths).toEqual([1, 2, 3, 4, 4, 4, 3, 2, 1])
      expect(new Set(text[k]!.slice(0, 24)).size).toBe(24)
      expect(text[k]!.slice(24)).toEqual(text[k]!.slice(0, 24).reverse())
      expect(p.bars * p.beatsPerBar * 2).toBe(48)
    })
  })
  it('alternates strokes, starting outside picking on the low string', () => {
    const [outside, inside] = TECHNIQUE_EXERCISES.find((g) => g.title === 'Alternate picking')!.patterns
    const start = (p: Pattern) => p.notes.slice(0, 2).map((n) => `${n.string}${n.stroke}`)
    expect(start(outside!)).toEqual(['6down', '5up'])
    expect(start(inside!)).toEqual(['5down', '6up'])
  })
  it('adds a bar of count-in only when asked', () => {
    const p = everyPattern()[0]!
    const plain = patternPass(p, 100, false)
    const counted = patternPass(p, 100, true)
    expect(plain.beats).toBe(p.bars * 4)
    expect(counted.beats).toBe(plain.beats + 4)
    expect(counted.events.filter((e) => 'countIn' in e)).toHaveLength(4)
    expect(Math.min(...counted.events.filter((e) => 'midi' in e).map((e) => e.beat))).toBe(4)
  })
})

describe('sections', () => {
  it('has one for every exercise', () => {
    for (const { title, patterns } of TECHNIQUE_EXERCISES) {
      const expected = { 'Common chord changes': 'chords', Strumming: 'strumming', Fingerpicking: 'picking' }[title] ?? title
      for (const p of patterns) expect(sectionOf(p.id), p.name).toBe(expected)
    }
    expect(sectionOf('custom|abc')).toBe('custom')
    expect(sectionOf('gone')).toBeUndefined()
  })
})

describe('custom patterns', () => {
  const base: CustomPattern = {
    id: 'x', name: 'Riff', beatsPerBar: 4, bars: 1, stepsPerBeat: 2, updatedAt: 0,
    cells: { '6/0': '0', '5/0': '2', '6/1': '3', '6/2': 'h5', '6/6': 'P3' },
  }
  it('reads cells', () => {
    expect(parseCell('h7')).toEqual({ fret: 7, slur: 'h' })
    expect(parseCell(' 12 ')).toEqual({ fret: 12 })
    for (const bad of ['', '25', 'x', '7h', '-1']) expect(parseCell(bad)).toBeUndefined()
  })
  it('turns the grid into notes', () => {
    const p = customToPattern(base)
    expect(p.notes.map((n) => [n.string, n.fret, n.beat, n.duration, n.slur ?? n.stroke])).toEqual([
      [6, 0, 0, 0.5, 'down'], [5, 2, 0, 0.5, 'down'], [6, 3, 0.5, 0.5, 'up'], [6, 5, 1, 2, 'h'], [6, 3, 3, 1, 'p'],
    ])
    expect(findPattern('custom|x', [base])).toEqual(p)
    expect(findPattern('custom|x', [{ ...base, deleted: true }])).toBeUndefined()
  })
  it('explains problems', () => {
    expect(() => customToPattern({ ...base, name: ' ' })).toThrow('name')
    expect(() => customToPattern({ ...base, cells: {} })).toThrow('at least one note')
    expect(() => customToPattern({ ...base, cells: { '6/0': '99' } })).toThrow('"99" is not a fret')
  })
  it('keeps notes in time when the grid changes', () => {
    const finer = changeSteps(base, 4)
    expect(customToPattern(finer).notes.map((n) => n.beat)).toEqual([0, 0, 0.5, 1, 3])
  })
})

describe('tempo coach', () => {
  const run = (coach: TempoCoach, scores: number[]) => scores.map((s) => { coach.rate(s); return coach.settle().change })
  it('speeds up after five high scores in a row, and starts counting again', () => {
    const coach = new TempoCoach(80, DEFAULT_AUTO)
    expect(run(coach, [10, 9, 10, 9]).every((c) => !c)).toBe(true)
    expect(run(coach, [8, 10, 10, 10, 10])).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(run(coach, [9])).toEqual(['up'])
    expect(coach.tempo).toBe(85)
    expect(coach.upStreak).toBe(0)
  })
  it('does not bounce back after a few poor passes', () => {
    const coach = new TempoCoach(85, DEFAULT_AUTO)
    run(coach, Array(9).fill(2))
    expect(coach.tempo).toBe(85)
    expect(run(coach, [3])).toEqual(['down'])
    expect(coach.tempo).toBe(80)
  })
  it('keeps the rules for up and down separate', () => {
    const auto = { enabled: true, up: { score: 7, streak: 2, step: 10 }, down: { score: 2, streak: 3, step: 1 } }
    const coach = new TempoCoach(100, auto)
    run(coach, [7, 8])
    expect(coach.tempo).toBe(110)
    run(coach, [1, 2, 1])
    expect(coach.tempo).toBe(109)
  })
  it('records but never changes the tempo when turned off', () => {
    const coach = new TempoCoach(80, { ...DEFAULT_AUTO, enabled: false })
    run(coach, Array(20).fill(10))
    expect(coach.tempo).toBe(80)
  })
  it('uses the last key pressed in a pass, and nothing for unrated passes', () => {
    const coach = new TempoCoach(80, DEFAULT_AUTO)
    coach.rate(1)
    coach.rate(10)
    expect(coach.settle()).toEqual({ rating: { score: 10, tempo: 80 } })
    expect(coach.settle()).toEqual({})
  })
  it('hands back a held rating at its own tempo when the tempo is changed by hand', () => {
    const coach = new TempoCoach(80, DEFAULT_AUTO, [10, 10, 10, 10])
    coach.rate(10)
    expect(coach.setTempo(999)).toEqual({ rating: { score: 10, tempo: 80 } })
    expect(coach.tempo).toBe(300)
    expect(coach.upStreak).toBe(0)
  })
})

describe('rating history', () => {
  const at = new Date(2026, 0, 5, 12).getTime()
  const day = 86_400_000
  const list = [
    { tempo: 80, score: 10, at }, { tempo: 80, score: 4, at: at + 1 },
    { tempo: 85, score: 7, at: at + day }, { tempo: 85, score: 9, at: at + day + 1 },
  ]
  it('summarizes by tempo and day', () => {
    expect(byTempo(list)).toMatchObject([{ key: '85', average: 8, bands: [0, 1, 1, 0] }, { key: '80', average: 7, bands: [1, 0, 0, 1] }])
    expect(byDay(list).map((d) => [d.key, d.fastest])).toEqual([['2026-01-05', 80], ['2026-01-06', 85]])
  })
  it('picks up the current run at a tempo', () => {
    expect(scoresAtTempo(list, 85)).toEqual([7, 9])
    expect(scoresAtTempo(list, 80)).toEqual([])
    expect(scoresAtTempo([], 80)).toEqual([])
  })
})

describe('loop scheduler', () => {
  it('joins passes without gaps, drift or drops, through tempo changes and stalls', () => {
    let clock = 0
    let asked = 0
    const heard: number[] = []
    const events = Array.from({ length: 16 }, (_, i) => ({ beat: i / 4 }))
    const loop = new LoopScheduler<{ beat: number }>(() => clock, (_, when) => heard.push(when),
      () => ({ events, beats: 4, lead: 0, tempo: ++asked > 100 ? 150 : 120 }))
    loop.start(0.1)
    for (let i = 0; heard.length < 16 * 200; i++) {
      clock += i % 10 === 9 ? 0.9 : 0.1
      loop.tick()
    }
    expect(loop.late).toBe(0)
    for (let i = 0; i < 16 * 200; i++) {
      const expected = i < 1600 ? 0.1 + i * 0.125 : 0.1 + 200 + (i - 1600) * 0.1
      expect(heard[i]).toBeCloseTo(expected, 7)
    }
  })
  it('reports the pass and beat being heard', () => {
    let clock = 0
    const loop = new LoopScheduler<{ beat: number }>(() => clock, () => {}, () => ({ events: [], beats: 1, lead: 0, tempo: 300 }))
    loop.start(0.1)
    expect(loop.at(0)).toBeNull()
    // Five passes fit into the look-ahead; the one heard now must still be known.
    for (; clock < 10; clock += 0.1) loop.tick()
    // Half a beat past a boundary, so rounding cannot decide the answer.
    expect(loop.at(clock + 0.1)!.number).toBe(Math.round((clock - 0.1) / 0.2) + 1)
    expect(loop.at(0.1 + 0.2 * 49.5)).toMatchObject({ number: 50 })
    expect(loop.at(0.1 + 0.2 * 49.5)!.beat).toBeCloseTo(0.5)
  })
})
