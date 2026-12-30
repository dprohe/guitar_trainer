import { expect, it } from 'vitest'
import { repeatsOf } from '../../src/core/recording/take'
import { VOICE_EXERCISES } from '../../src/core/voice/patterns'
import { missesOf, rangeOf, STEP, sungRound, type TakePitch } from '../../src/core/voice/recorded'
import { pitchAt } from '../../src/core/voice/voice'
import { RATE, sing } from './singer'

const part = VOICE_EXERCISES.flatMap((g) => g.patterns).find((p) => p.id === 'voice|five-down')!.voice!

it('finds each note of a recorded round, and where to listen to the ones that were off', () => {
  // At 60 BPM each note lasts half a second. The listening round comes first; singing starts after 6 seconds.
  const steps = [7, 5, 4, 2, 0]
  const start = 6
  const samples = sing({ seconds: 12, pitch: (t) => {
    const i = Math.max(0, Math.min(4, Math.floor((t - start) / 0.5)))
    return 55 + steps[i]! - (i === 2 ? 0.7 : 0)
  } })
  const pitches: TakePitch[] = Array.from({ length: Math.floor(12 / STEP) }, (_, i) => ({ at: i * STEP, midi: pitchAt(samples, RATE, i * STEP) }))
  const [demo, sung] = repeatsOf({ marks: [{ at: 1, tempo: 60 }, { at: 5.9, tempo: 60, key: 55 }], shift: 0.1, seconds: 12 })
  expect(sungRound(part, demo!, pitches, 40)).toBeUndefined()
  const round = sungRound(part, sung!, pitches, 40)!
  expect(round.results.map((r) => r.right)).toEqual([true, true, false, true, true])
  const [miss, ...others] = missesOf(round, sung!)
  expect(others).toEqual([])
  expect(miss!.text).toMatch(/^B3: (6|7)\d cents flat$/)
  expect(miss!.at).toBeCloseTo(6.7)
  // An octave higher is just as good, and silence is told apart.
  const high = pitches.map((p) => ({ ...p, midi: p.midi === null ? null : p.midi + 12 }))
  expect(sungRound(part, sung!, high, 40)!.results.filter((r) => r.right)).toHaveLength(4)
  expect(missesOf(sungRound(part, sung!, pitches.map((p) => ({ ...p, midi: null })), 40)!, sung!).map((m) => m.text)).toContain('D4: not heard')
}, 20_000)

it('has no pitch before the beginning or after the end', () => {
  const samples = sing({ seconds: 0.5, pitch: () => 60 })
  expect(pitchAt(samples, RATE, 0)).toBeNull()
  expect(pitchAt(samples, RATE, 0.5)).toBeNull()
  expect(pitchAt(samples, RATE, 0.25)).toBeCloseTo(60, 0)
})

it('shows at least an octave, without single wrong readings', () => {
  const line = (all: number[]) => all.map((midi, i) => ({ at: i * STEP, midi }))
  expect(rangeOf([])).toEqual([54, 66])
  const [low, high] = rangeOf(line([...Array.from({ length: 200 }, () => 60), 96]))
  expect(high - low).toBe(12)
  expect(low).toBeLessThan(60)
  expect(rangeOf(line([...Array.from({ length: 50 }, () => 50), ...Array.from({ length: 50 }, () => 70)]))).toEqual([49, 71])
})
