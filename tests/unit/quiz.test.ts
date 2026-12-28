import { describe, expect, it } from 'vitest'
import { catalogue, EAR_EXERCISES, generateQuestion } from '../../src/core/quiz/ear'
import type { EarExercise } from '../../src/core/quiz/types'
import { INTERVALS } from '../../src/core/theory/intervals'

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}
const all = Object.keys(EAR_EXERCISES) as EarExercise[]

describe.each(all)('%s questions', (exercise) => {
  const definition = EAR_EXERCISES[exercise]
  it('only asks and offers selected items, and eventually asks each', () => {
    for (const preset of definition.presets) {
      const settings = { ...definition.defaults, items: preset.items, styles: [...definition.styles] }
      const rng = seeded(42)
      const asked = new Set<string>()
      for (let i = 0; i < 1000; i++) {
        const q = generateQuestion(exercise, settings, rng)
        asked.add(q.answerId)
        expect(q.options.map((o) => o.id).sort()).toEqual([...preset.items].sort())
        for (const e of q.events) {
          expect(Number.isInteger(e.midi)).toBe(true)
          expect(e.midi).toBeGreaterThanOrEqual(36)
          expect(e.midi).toBeLessThanOrEqual(88)
          expect(e.duration).toBeGreaterThan(0)
        }
      }
      expect([...asked].sort()).toEqual([...preset.items].sort())
    }
  })
  it('has presets that only name known items', () => {
    const known = catalogue(exercise).map((o) => o.id)
    for (const p of definition.presets) expect(known).toEqual(expect.arrayContaining(p.items))
  })
  it('needs at least two items', () => {
    expect(() => generateQuestion(exercise, { ...definition.defaults, items: definition.defaults.items.slice(0, 1) })).toThrow()
  })
})

it('plays intervals of the right size, direction and timing', () => {
  for (const style of ['ascending', 'descending', 'together'] as const) {
    const rng = seeded(7)
    for (let i = 0; i < 200; i++) {
      const q = generateQuestion('interval', { items: INTERVALS.map((x) => x.id), styles: [style], tempo: 80 }, rng)
      const [a, b] = q.events
      const size = INTERVALS.find((x) => x.id === q.answerId)!.semitones
      expect(b!.midi - a!.midi).toBe(style === 'descending' ? -size : size)
      expect(b!.beat).toBe(style === 'together' ? 0 : 1)
      expect(q.dimensions).toEqual({ style })
    }
  }
})

it('plays the pitch it names', () => {
  const q = generateQuestion('pitch', { items: ['A', 'B'], styles: ['ascending'], tempo: 60 }, () => 0)
  expect(q.answerId).toBe('A')
  expect(q.events[0]!.midi).toBe(57) // A3
  expect(q.reveal).toBe('A, octave 3')
})

it('supports user-defined progressions', () => {
  const custom = ['I -> iii -> IV']
  const q = generateQuestion('progression', { items: ['I -> IV', ...custom], styles: ['together'], tempo: 100 }, () => 0.99, custom)
  expect(q.answerId).toBe(custom[0])
})
