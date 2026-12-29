import { describe, expect, it } from 'vitest'
import { frequency, renderPluck } from '../../src/audio/pluck'
import { detectPitch, Steady } from '../../src/core/tuner/pitch'
import { advice, compare, lowestHz, targetsOf, TUNINGS } from '../../src/core/tuner/tunings'

const SIZE = 4096
const cents = (hz: number | null, want: number) => (hz === null ? NaN : 1200 * Math.log2(hz / want))
let seed = 1
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
/** A stiff string: overtones lie slightly too high, and the lowest may be weak. */
const stiff = (hz: number, rate: number, lowest = 1, stiffness = 0.00008) => Float32Array.from({ length: SIZE }, (_, i) => {
  let v = 0
  for (let n = 1; n <= 8; n++) {
    v += ((n === 1 ? lowest : 1) / n) * Math.sin(2 * Math.PI * hz * n * Math.sqrt((1 + stiffness * n * n) / (1 + stiffness)) * i / rate + n)
  }
  return 0.1 * v
})
const standard = targetsOf(TUNINGS[0]!)
const lowest = lowestHz(standard, 440)

describe('pitch detection', () => {
  it.each([44100, 48000])('is exact for every string, in and out of tune, at %i Hz', (rate) => {
    for (const { midi } of targetsOf(TUNINGS.find((t) => t.id === 'seven')!)) {
      for (const off of [-0.4, -0.07, 0, 0.03, 0.35]) {
        const sound = renderPluck(midi + off, rate, 2)
        for (const at of [0.15, 0.6, 1.2]) {
          const from = Math.floor(at * rate)
          const hz = detectPitch(sound.slice(from, from + SIZE), rate, 45)
          expect(Math.abs(cents(hz, frequency(midi + off))), `${midi + off} at ${at} s`).toBeLessThan(2)
        }
      }
    }
  })
  it('copes with a weak lowest overtone, stiff strings and some noise', () => {
    for (const { midi } of standard) {
      for (const level of [1, 0.1]) {
        const sound = stiff(frequency(midi), 48000, level).map((v) => v + 0.01 * noise())
        expect(Math.abs(cents(detectPitch(sound, 48000, lowest), frequency(midi))), `${midi} / ${level}`).toBeLessThan(5)
      }
    }
  })
  it('hears nothing in silence, noise and mains hum', () => {
    const make = (f: (i: number) => number) => Float32Array.from({ length: SIZE }, (_, i) => f(i))
    expect(detectPitch(make(() => 0), 48000, lowest)).toBeNull()
    expect(detectPitch(make(() => 0.2), 48000, lowest)).toBeNull()
    for (let i = 0; i < 20; i++) expect(detectPitch(make(() => 0.2 * noise()), 48000, lowest)).toBeNull()
    for (const hum of [50, 60]) {
      expect(detectPitch(make((i) => 0.05 * Math.sin((2 * Math.PI * hum * i) / 48000)), 48000, lowest), `${hum} Hz`).toBeNull()
    }
  })
  it('is quick enough to run many times a second', () => {
    const sound = renderPluck(40, 48000, 1).slice(0, SIZE)
    const start = performance.now()
    for (let i = 0; i < 20; i++) detectPitch(sound, 48000, lowest)
    expect((performance.now() - start) / 20).toBeLessThan(25)
  })
  it('ignores a single wrong reading but follows a new note at once', () => {
    const steady = new Steady()
    for (const hz of [110, 110.1, 112, 110, 110.1]) steady.add(hz)
    expect(steady.add(110)).toBeCloseTo(110, 0)
    expect(steady.add(146.8)).toBe(146.8)
  })
})

describe('tunings', () => {
  it('go from the thickest to the thinnest string', () => {
    expect(standard.map((t) => [t.string, t.name, t.midi])).toEqual(
      [[6, 'E', 40], [5, 'A', 45], [4, 'D', 50], [3, 'G', 55], [2, 'B', 59], [1, 'E', 64]])
    for (const t of TUNINGS.filter((t) => t.id !== 'any')) {
      const midis = targetsOf(t).map((x) => x.midi)
      expect(midis, t.name).toEqual([...midis].sort((a, b) => a - b))
      expect(midis).toHaveLength(t.id === 'seven' ? 7 : 6)
    }
  })
  it('find the nearest string and say what to do', () => {
    const low = compare(frequency(44.8), standard, 440)
    expect(low.target.string).toBe(5)
    expect(low.cents).toBeCloseTo(-20)
    expect(advice(low)).toBe('Too low: tighten the string')
    expect(advice(compare(frequency(64.1), standard, 440))).toBe('Too high: loosen the string')
    expect(advice(compare(frequency(59.02), standard, 440))).toBe('In tune')
    expect(compare(frequency(47), [standard[0]!], 440)).toMatchObject({ target: { string: 6 } })
  })
  it('work with any note and another reference pitch', () => {
    expect(compare(466.16, [], 440).target).toEqual({ string: null, name: 'A# / Bb', midi: 70 })
    expect(compare(442, [], 442).cents).toBeCloseTo(0)
    expect(compare(442, [], 440).cents).toBeCloseTo(7.85, 1)
    expect(advice(compare(445, [], 440))).toBe('Too high')
  })
})
