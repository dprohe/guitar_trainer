import { describe, expect, it } from 'vitest'
import { judge } from '../../src/core/quiz/common'
import { SINGING_EXERCISES } from '../../src/core/quiz/singing'
import { describeMove, isClean, MoveFinder, moveHabits, moveResponse, type Moved } from '../../src/core/voice/move'
import { voicePitch } from '../../src/core/voice/voice'
import { RATE, sing } from './singer'

/** Listens the way the app does: every 40 ms, and at the sound of 20 ms before */
function listen(sound: Float32Array, finder = new MoveFinder()): Moved | null {
  for (let end = 4096; end < sound.length; end += RATE * 0.04) for (const back of [0.02, 0]) {
    const at = end - back * RATE
    const found = finder.add((at / RATE) * 1000, voicePitch(sound.slice(Math.max(0, at - 3000), at), RATE))
    if (found) return found
  }
  return null
}
/** Holds one note, moves for some seconds, and holds the other. `way` bends the move, from 0 to 1. */
const move = (from: number, to: number, seconds: number, { vibrato = 0, way = (x: number) => x } = {}) => {
  const pitch = (t: number) => from + (to - from) * way(Math.min(1, Math.max(0, (t - 1.1) / seconds))) + vibrato * Math.sin(2 * Math.PI * 5.5 * t)
  return listen(sing({ seconds: 2.3 + seconds, pitch }))
}
const travel = (m: Moved) => m.travel
const clean = (m: Moved | null) => { expect(m).not.toBeNull(); return isClean(travel(m!), m!.short, 200) }

describe('moving from one note to another', () => {
  it('calls quick moves clean, up and down, near and far', () => {
    for (const [from, to] of [[55, 56], [55, 57], [60, 57], [50, 57], [62, 50], [60, 72]] as const) for (const seconds of [0.01, 0.1]) {
      const m = move(from, to, seconds)
      expect(clean(m), `${from} ${to} ${seconds}: ${travel(m!)} ms, ${m!.short} short`).toBe(true)
      expect(m!.first.midi).toBeCloseTo(from, 0)
      expect(Math.abs(m!.second.midi - to)).toBeLessThan(0.1)
    }
  }, 40_000)
  it('hears slides, and how long they take', () => {
    for (const [from, to] of [[55, 56], [55, 57], [60, 57], [50, 57], [60, 72]] as const) {
      const m = move(from, to, 0.45)
      expect(clean(m), `${from} ${to}`).toBe(false)
      expect(travel(m!)).toBeGreaterThan(330)
      expect(travel(m!)).toBeLessThan(570)
      // The slide does not make the notes themselves look out of tune.
      expect(Math.abs(m!.first.midi - from), `first of ${from} ${to}`).toBeLessThan(0.06)
      expect(Math.abs(m!.second.midi - to), `second of ${from} ${to}`).toBeLessThan(0.06)
    }
  }, 40_000)
  it('hears a scoop: a jump that lands too low and slides the rest of the way', () => {
    // Jumps to two half steps below the second note
    const m = move(50, 57, 0.4, { way: (x) => (x === 0 ? 0 : (5 + 2 * x) / 7) })
    expect(clean(m)).toBe(false)
    expect(travel(m!)).toBeGreaterThan(200)
    // Too close for a slide, but it creeps up.
    const close = move(50, 57, 0.4, { way: (x) => (x === 0 ? 0 : (6.55 + 0.45 * x) / 7) })!
    expect(close.short).toBeGreaterThan(20)
  }, 20_000)
  it('is not confused by vibrato', () => {
    for (const [from, to] of [[55, 56], [55, 57], [57, 50]] as const) {
      expect(clean(move(from, to, 0.05, { vibrato: 0.4 })), `${from} ${to}`).toBe(true)
    }
    expect(clean(move(50, 57, 0.5, { vibrato: 0.4 }))).toBe(false)
  }, 30_000)
})

describe('two notes in a row', () => {
  const run = (finder: MoveFinder, from: number, to: number, midi: (t: number) => number | null) => {
    for (let t = from; t <= to; t += 20) { const found = finder.add(t, midi(t)); if (found) return found }
    return null
  }
  it('may have a breath in between, which is no slide', () => {
    const m = run(new MoveFinder(), 0, 3500, (t) => (t < 1000 ? 60 : t < 1500 ? null : 64))!
    expect(travel(m)).toBe(0)
    // But starting low after it is.
    const low = run(new MoveFinder(), 0, 3500, (t) => (t < 1000 ? 60 : t < 1500 ? null : Math.min(64, 61.5 + (t - 1500) / 160)))!
    expect(travel(low)).toBeGreaterThan(250)
  })
  it('wait for another note, and start over after a long silence', () => {
    const finder = new MoveFinder()
    expect(run(finder, 0, 4000, () => 60)).toBeNull()
    expect(finder.first!.midi).toBe(60)
    expect(run(finder, 4020, 7100, () => null)).toBeNull()
    expect(run(finder, 7120, 9000, () => 64)).toBeNull()
    expect(finder.first!.midi).toBe(64)
    expect(run(finder, 9020, 11000, () => 60)!.second.midi).toBe(60)
    // One try gives one answer.
    expect(run(finder, 11020, 13000, () => 64)).toBeNull()
  })
  it('are right if both are in tune and the move is clean', () => {
    const exercise = SINGING_EXERCISES.find((e) => e.id === 'voice-move')!
    for (let i = 0; i < 40; i++) {
      const q = exercise.generate({ ...exercise.defaults, range: [48, 60] })
      const { from, target, move: limit } = q.sing!
      expect(q.events.map((e) => e.midi)).toEqual([from, target])
      const answer = (a: number, b: number, ms: number, short = 0) => judge(q, moveResponse({
        first: { midi: from! + a, start: from! + a, drift: 0 }, second: { midi: target + b, start: target + b, drift: 0 }, left: 0, reached: ms, travel: ms, short, line: [],
      }, from!, target, limit!))
      expect([answer(0.2, -0.2, 100), answer(0.4, 0, 100), answer(0, 0.4, 100), answer(0, 0, 260), answer(0, 0, 100, 45)]).toEqual([true, false, false, false, false])
    }
  })
  it('are described in words', () => {
    const held = (midi: number) => ({ midi, start: midi, drift: 0 })
    const m = (more: Partial<Moved> = {}): Moved => ({ first: held(60), second: held(63.9), left: 0, reached: 80, travel: 80, short: 0, line: [], ...more })
    expect(describeMove(m(), 60, 64, 200)).toEqual(['A clean move, without sliding. It took 80 ms.', 'First note: exactly on the note.', 'Second note: 10 cents flat.'])
    expect(describeMove(m({ travel: 340 }), 60, 64, 200)[0]).toBe('You slid into the second note. The move took 340 ms.')
    expect(describeMove(m({ short: 45 }), 60, 64, 200)[0]).toBe('You landed about 45 cents too low and slid the rest of the way.')
    expect(describeMove(m({ short: -60 }), 60, 64, 200)[1]).toBe('At first you went past the second note, by about 60 cents.')
  })
  it('show where someone keeps sliding', () => {
    const some = (interval: string, up: boolean, ms: number, n = 10) => Array.from({ length: n }, () => ({ interval, up, response: `0 0 ${ms} 0 200` }))
    expect(moveHabits([...some('P5', true, 300), ...some('M2', true, 90), ...some('P5', false, 90)])).toEqual(['Perfect 5ths going up: you slid into 10 of 10.'])
    expect(moveHabits([...some('P5', false, 300, 5), ...some('M2', false, 300, 5)])).toEqual(['Notes going down: you slid into 10 of 10.'])
    expect(moveHabits(some('P5', true, 300, 5))).toEqual([])
  })
})
