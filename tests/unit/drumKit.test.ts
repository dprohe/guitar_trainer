import { describe, expect, it } from 'vitest'
import type { DrumKind } from '../../src/core/events'
import { habits } from '../../src/core/technique/drumHabits'
import { DrumJudge, rate, type PassScore, type PlayedNote } from '../../src/core/technique/drumJudge'
import { USUAL_KEY } from '../../src/core/technique/drumKey'
import { drumPart } from '../../src/core/technique/drums'
import { drumsOf, learn, loudest, measureDelay, readStroke, targetOf, toLearn } from '../../src/core/technique/midiKit'

const usual = { notes: {} }

describe('signals of a kit', () => {
  it('are read on any channel, and only when something is hit', () => {
    expect(readStroke([0x99, 38, 100])).toEqual({ note: 38, velocity: 100 })
    expect(readStroke([0x90, 38, 1])).toEqual({ note: 38, velocity: 1 })
    for (const other of [[0x99, 38, 0], [0x89, 38, 64], [0xb9, 4, 90], [0xfe], []]) expect(readStroke(other)).toBeNull()
  })
  it('fit the table in the user guide of the Nitro Max', () => {
    const guide: Record<number, string> = {
      36: 'kick', 38: 'snare', 40: 'rim', 48: 'tom1', 50: 'tom1', 45: 'tom2', 47: 'tom2', 43: 'tom3', 58: 'tom3', 41: 'tom4', 39: 'tom4',
      51: 'ride', 49: 'crash', 57: 'crash2', 46: 'open', 23: 'half', 42: 'hat', 44: 'pedal', 21: 'pedal',
    }
    for (const [note, target] of Object.entries(guide)) expect(targetOf(usual, Number(note)), note).toBe(target)
  })
  it('can stand for something else, and a half-open hi-hat for either', () => {
    expect(targetOf({ notes: { 38: 'kick' } }, 38)).toBe('kick')
    expect(targetOf({ notes: { 38: 'none' } }, 38)).toBe('none')
    expect(targetOf(usual, 99)).toBe('none')
    expect(drumsOf('half')).toEqual(['hat', 'open'])
    expect(drumsOf('none')).toEqual([])
  })
  it('are learned one by one', () => {
    const hit = (note: number, velocity = 90) => ({ note, velocity })
    expect(learn({}, 'snare', hit(60))).toEqual({ learned: { 60: 'snare' } })
    expect(learn({ 60: 'snare' }, 'kick', hit(60))).toEqual({ taken: 'snare' })
    expect(learn({ 42: 'hat' }, 'open', hit(42))).toEqual({ learned: { 42: 'half' } })
    // The foot on the pedal is not the hi-hat that was asked for.
    expect(learn({}, 'hat', hit(44))).toBeNull()
    expect(learn({}, 'pedal', hit(44))).toEqual({ learned: { 44: 'pedal' } })
    expect(loudest([hit(38, 20), hit(48, 90), hit(45, 30)])).toEqual(hit(48))
    const order = toLearn({ ...USUAL_KEY, missing: ['china'] })
    expect(order).not.toContain('china')
    expect(order.indexOf('pedal')).toBeLessThan(order.indexOf('hat'))
    expect(new Set(toLearn({ ...USUAL_KEY, missing: [] })).size).toBe(16)
  })
})

describe('measuring the delay', () => {
  // At 60 BPM a beat is a second.
  const late = (ms: number, wobble = 0) => Array.from({ length: 16 }, (_, b) => b + (ms + (b % 2 ? wobble : -wobble)) / 1000)
  it('finds a steady delay, early or late', () => {
    expect(measureDelay(late(42), 60)).toEqual({ delay: 42, spread: 0 })
    expect(measureDelay(late(-15, 10), 60)).toEqual({ delay: -15, spread: 10 })
  })
  it('ignores double signals, a slip, and the first two beats', () => {
    expect(measureDelay([0.4, 1.3, ...late(30).slice(2), 5.09, 7.2], 60)).toEqual({ delay: 30, spread: 0 })
    expect(measureDelay([...late(30).filter((_, b) => b !== 8), 8.3], 60)!.delay).toBe(30)
  })
  it('needs enough strokes', () => {
    expect(measureDelay(late(30).slice(0, 8), 60)).toBeNull()
    expect(measureDelay([], 60)).toBeNull()
  })
})

describe('automatic scores', () => {
  const pass = (p: Partial<PassScore>): PassScore => ({ hit: 16, total: 16, extra: 0, average: 0, spread: 8, force: {}, ...p })
  it('are high only without mistakes', () => {
    expect(rate(pass({}))).toBe(10)
    expect(rate(pass({ average: 15, spread: 18 }))).toBe(9)
    expect(rate(pass({ hit: 15 }))).toBe(8)
    expect(rate(pass({ extra: 1 }))).toBeLessThan(9)
    expect(rate(pass({ hit: 8 }))).toBeLessThan(5)
    expect(rate(pass({ average: 50, spread: 40 }))).toBeLessThan(7)
    expect(rate(pass({ hit: 0, average: null, spread: null }))).toBe(1)
    for (let hit = 1; hit <= 16; hit++) expect(rate(pass({ hit, extra: 40, spread: 90 }))).toBeGreaterThanOrEqual(1)
  })
})

describe('strokes from a kit', () => {
  it('can be meant for more than one drum, and keep their force', () => {
    const judge = new DrumJudge(drumPart([[1, { HH: 'xoxo', SD: 'Xg..' }]]), 4)
    expect(judge.strike(1, 0, ['hat', 'open'], 60, 80)).toBe(0)
    expect(judge.strike(1, 1, ['hat', 'open'], 60, 90)).toBe(0)
    expect(judge.strike(1, 0, 'snare', 60, 120)).toBe(0)
    expect(judge.strike(1, 1, ['rim', 'snare'], 60, 30)).toBe(0)
    expect(judge.score(1)).toMatchObject({ hit: 4, extra: 0, force: { accent: 120, normal: 85, ghost: 30 } })
    expect(judge.played(1)).toHaveLength(4)
  })
  it('allow keeping time with the foot where that is not written', () => {
    const judge = new DrumJudge(drumPart([[1, { SD: 'xxxx' }]]), 4)
    expect(judge.strike(1, 0.5, 'pedal', 60)).toBeNull()
    expect(judge.score(1).extra).toBe(0)
  })
})

describe('habits', () => {
  const notes = (count: number, late: (i: number) => number, more: { hand?: 'L' | 'R'; drum?: DrumKind; force?: number; from?: number; step?: number } = {}): PlayedNote[] =>
    Array.from({ length: count }, (_, i) => ({
      hit: { beat: (more.from ?? 0) + i * (more.step ?? 1), drum: more.drum ?? 'snare', touch: 'normal', ...(more.hand && { hand: more.hand }) },
      late: late(i), ...(more.force && { force: more.force }),
    }))
  const wobble = (size: number, around = 0) => (i: number) => around + (i % 2 ? size : -size)
  it('find a hand that is late, uneven or soft', () => {
    expect(habits([...notes(20, wobble(5), { hand: 'R', force: 90 }), ...notes(20, wobble(5, 18), { hand: 'L', force: 88 })])!.findings)
      .toEqual(['Your left hand comes about 18 ms later than your right.'])
    expect(habits([...notes(20, wobble(6), { hand: 'R', force: 60 }), ...notes(20, wobble(25), { hand: 'L', force: 90 })])!.findings).toEqual([
      'Your left hand is less even: ±25 ms, against ±6 ms for the right.', 'Your right hand plays about 33% softer than the other.'])
  })
  it('say nothing about small differences or too few notes', () => {
    const even = habits([...notes(20, wobble(8), { hand: 'R' }), ...notes(20, wobble(9, 4), { hand: 'L' })])!
    expect(even.findings).toEqual([])
    expect(even.groups.map((g) => [g.name, g.count, g.force])).toEqual([['Right hand', 20, null], ['Left hand', 20, null]])
    expect(habits(notes(6, wobble(5)))).toBeNull()
    // Uneven playing can look like a difference by chance.
    expect(habits([...notes(12, wobble(40), { hand: 'R' }), ...notes(12, wobble(40, 15), { hand: 'L' })])!.findings).toEqual([])
  })
  it('compare drums where no hands are written', () => {
    expect(habits([...notes(32, wobble(5), { drum: 'hat', step: 0.5 }), ...notes(12, wobble(5, -20), { drum: 'kick' })])!.findings[0])
      .toBe('Bass drum comes about 20 ms earlier than closed hi-hat.')
  })
  it('notice when notes between the beats are late', () => {
    expect(habits([...notes(16, wobble(4)), ...notes(16, wobble(4, 15), { from: 0.5 })])!.findings).toEqual(['Notes between the beats come about 15 ms later than those on the beat.'])
  })
})
