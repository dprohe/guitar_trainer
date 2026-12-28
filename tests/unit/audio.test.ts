import { describe, expect, it } from 'vitest'
import { LoopScheduler, Scheduler } from '../../src/audio/scheduler'
import { renderNote, TONES } from '../../src/audio/tones'

describe.each(TONES)('$name', ({ id }) => {
  it('is about equally loud across the range', () => {
    for (let midi = 36; midi <= 88; midi++) {
      const half = renderNote(id, midi, 48000, 0.5)
      const loudness = Math.sqrt(half.reduce((sum, v) => sum + v * v, 0) / half.length)
      expect(loudness, `MIDI ${midi}`).toBeGreaterThan(0.055)
      expect(loudness, `MIDI ${midi}`).toBeLessThan(0.061)
    }
  })
})

describe('scheduler', () => {
  const beats = Array.from({ length: 600 }, (_, beat) => ({ beat }))
  function run(stall: number) {
    let clock = 0
    const heard: number[] = []
    const s = new Scheduler<{ beat: number }>(() => clock, (_, when) => heard.push(when), 1)
    s.start(beats, 120, 0.1)
    for (let i = 0; s.tick(); i++) clock += i % 10 === 9 ? stall : 0.1
    return { heard, late: s.late }
  }
  it('drops nothing and does not drift, even with 0.9 s stalls', () => {
    const { heard, late } = run(0.9)
    expect(late).toBe(0)
    expect(heard).toHaveLength(600)
    heard.forEach((when, i) => expect(when).toBeCloseTo(0.1 + i * 0.5, 9))
  })
  it('reports late events when a stall exceeds the look-ahead', () => expect(run(3).late).toBeGreaterThan(0))
  it('rejects a bad tempo', () => {
    expect(() => new Scheduler(() => 0, () => {}).start([], 0, 0)).toThrow()
  })
})
it('ends a loop after the current pass when there is no next one', () => {
  let time = 0
  let passes = 0
  const heard: number[] = []
  const looper = new LoopScheduler<{ beat: number }>(() => time, (_, when) => heard.push(when),
    () => (passes++ < 2 ? { events: [{ beat: 0 }, { beat: 1 }], beats: 2, lead: 0, tempo: 60 } : null))
  looper.start(0)
  const running: boolean[] = []
  for (; time < 5; time += 0.5) running.push(looper.tick())
  expect(heard).toEqual([0, 1, 2, 3])
  expect(running.indexOf(false) * 0.5).toBe(4)
  expect(passes).toBe(3)
})
