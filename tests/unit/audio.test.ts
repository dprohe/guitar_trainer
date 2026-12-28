import { describe, expect, it } from 'vitest'
import { frequency, renderPluck } from '../../src/audio/pluck'
import { Scheduler } from '../../src/audio/scheduler'

/** Error in cents, from the strongest frequency within a semitone of the target. */
function tuningError(samples: Float32Array, rate: number, target: number): number {
  const from = Math.floor(rate * 0.1)
  const size = Math.floor(rate * 0.8)
  let best = { cents: 0, power: 0 }
  for (let cents = -100; cents <= 100; cents++) {
    const w = (2 * Math.PI * target * 2 ** (cents / 1200)) / rate
    let re = 0
    let im = 0
    for (let i = 0; i < size; i++) {
      const v = samples[from + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
      re += v * Math.cos(w * i)
      im += v * Math.sin(w * i)
    }
    const power = re * re + im * im
    if (power > best.power) best = { cents, power }
  }
  return best.cents
}

describe('plucked string', () => {
  it.each([[36, 48000], [45, 44100], [57, 48000], [69, 44100], [81, 48000], [88, 48000]])(
    'is in tune at MIDI %i, %i Hz', (midi, rate) => {
      const samples = renderPluck(midi, rate, 1)
      expect(Math.abs(tuningError(samples, rate, frequency(midi)))).toBeLessThanOrEqual(3)
      expect(samples.every((s) => Math.abs(s) <= 1)).toBe(true)
    }, 30_000)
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
