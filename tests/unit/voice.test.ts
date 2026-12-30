import { describe, expect, it } from 'vitest'
import { findExercise, quizModules } from '../../src/core/quiz/modules'
import { judge } from '../../src/core/quiz/common'
import { responseFor, SINGING_EXERCISES } from '../../src/core/quiz/singing'
import { INTERVALS } from '../../src/core/theory/intervals'
import { buildActivities, modulesFor } from '../../src/core/session/activities'
import { withStarters } from '../../src/core/session/template'
import { centsOff, describeHeld, HoldFinder, intervalHabits, offBy, sungInterval, sungName, voiceHabits, voicePitch, type Held } from '../../src/core/voice/voice'

const RATE = 48000
let seed = 7
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
/** The strength of each overtone in two vowels, from the resonances of the mouth */
const VOWELS = { ah: [[700, 130], [1100, 160], [2500, 250]], oo: [[320, 80], [800, 120], [2300, 250]] } as const
const colour = (hz: number, vowel: keyof typeof VOWELS) => VOWELS[vowel].reduce((sum, [at, wide], i) => sum + 1 / (1 + ((hz - at) / wide) ** 2) / (i + 1), 0.05)

interface Voice { seconds: number; vowel?: keyof typeof VOWELS; breath?: number; pitch: (t: number) => number }
/** A generated voice: many overtones, shaped by the mouth, with breath and small irregularities */
function sing({ seconds, vowel = 'ah', breath = 0.05, pitch }: Voice): Float32Array {
  let phase = 0
  let wobble = 0
  const out = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < out.length; i++) {
    wobble = 0.9995 * wobble + 0.0004 * noise()
    const hz = 440 * 2 ** ((pitch(i / RATE) + wobble - 69) / 12)
    phase += hz / RATE
    let v = breath * noise()
    for (let n = 1; n * hz < 4000; n++) v += (colour(n * hz, vowel) / n) * Math.sin(2 * Math.PI * n * phase)
    out[i] = 0.15 * v
  }
  return out
}
/** Listens the way the app does, every 40 ms */
function listen(sound: Float32Array, finder = new HoldFinder()): Held | null {
  for (let end = 4096; end < sound.length; end += RATE * 0.04) {
    const held = finder.add((end / RATE) * 1000, voicePitch(sound.slice(end - 4096, end), RATE))
    if (held) return held
  }
  return null
}

describe('hearing a voice', () => {
  it('finds the pitch from a low bass to a high soprano, on open and closed vowels, with breath', () => {
    for (const vowel of ['ah', 'oo'] as const) for (const breath of [0.02, 0.12]) for (let midi = 40; midi <= 84; midi += 4) {
      const held = listen(sing({ seconds: 1.4, vowel, breath, pitch: () => midi + 0.2 }))
      expect(held, `${vowel} ${midi}`).not.toBeNull()
      expect(Math.abs(centsOff(held!.midi, midi + 0.2, false)), `${vowel} ${midi}`).toBeLessThan(6)
    }
  }, 30_000)
  it('takes the middle of a vibrato', () => {
    for (const rate of [5, 6, 7]) for (const depth of [0.3, 0.7]) {
      const held = listen(sing({ seconds: 2, pitch: (t) => 62 + depth * Math.sin(2 * Math.PI * rate * t) }))
      expect(held, `${rate} ${depth}`).not.toBeNull()
      expect(Math.abs(100 * (held!.midi - 62))).toBeLessThan(10)
      expect(Math.abs(100 * held!.drift)).toBeLessThan(20)
    }
  }, 30_000)
  it('waits for a slide to end, and tells where it began', () => {
    expect(listen(sing({ seconds: 3, pitch: (t) => 55 + 4 * t }))).toBeNull()
    const held = listen(sing({ seconds: 2.2, pitch: (t) => 60 - 3 * Math.max(0, 1 - t / 0.5) }))!
    expect(held.midi).toBeCloseTo(60, 0)
    expect(describeHeld(held, 60, true).join(' ')).toMatch(/slid up to it from [23] half steps below/)
  }, 30_000)
  it('hears nobody in noise or silence', () => {
    expect(listen(new Float32Array(RATE * 2))).toBeNull()
    expect(listen(Float32Array.from({ length: RATE * 2 }, () => 0.1 * noise()))).toBeNull()
  })
})

describe('a held note', () => {
  const run = (finder: HoldFinder, from: number, to: number, midi: (t: number) => number | null) => {
    for (let t = from; t <= to; t += 40) { const held = finder.add(t, midi(t)); if (held) return held }
    return null
  }
  it('has to last, and starts again after a breath', () => {
    const finder = new HoldFinder()
    expect(run(finder, 0, 800, () => 60)).toBeNull()
    expect(finder.progress).toBeGreaterThan(0.6)
    expect(run(finder, 840, 1200, () => null)).toBeNull()
    expect(run(finder, 1240, 2040, () => 60)).toBeNull()
    expect(run(finder, 2080, 2400, () => 60)!.midi).toBe(60)
  })
  it('ignores single readings in another octave', () => {
    expect(run(new HoldFinder(), 0, 1400, (t) => (t % 400 === 200 ? 72 : 60))!.midi).toBeCloseTo(60)
  })
  it('is described in words', () => {
    const held = (midi: number, more: Partial<Held> = {}): Held => ({ midi, start: midi, drift: 0, ...more })
    expect(describeHeld(held(59.88), 60, true)).toEqual(['12 cents flat.'])
    expect(describeHeld(held(48.2), 60, true)).toEqual(['20 cents sharp, an octave lower.'])
    expect(describeHeld(held(62), 60, true)).toEqual(['About 2 half steps too high.'])
    expect(describeHeld(held(60, { drift: -0.3 }), 60, true)).toEqual(['Exactly on the note.', 'It sank by 30 cents while you held it.'])
    expect(sungName(61)).toBe('C#4')
  })
})

describe('singing', () => {
  const [match, interval] = SINGING_EXERCISES as [(typeof SINGING_EXERCISES)[number], (typeof SINGING_EXERCISES)[number]]
  it('stays in the range, and in the chosen parts of it', () => {
    for (const [part, low, high] of [['low', 45, 50], ['middle', 51, 56], ['high', 57, 62]] as const) for (let i = 0; i < 60; i++) {
      const q = match.generate({ ...match.defaults, items: [part], range: [45, 62] })
      expect(q.sing!.target).toBeGreaterThanOrEqual(low)
      expect(q.sing!.target).toBeLessThanOrEqual(high)
      expect(q.itemId).toBe(part)
    }
    expect(() => match.generate({ ...match.defaults, range: [60, 64] })).toThrow(/at least a fifth/)
  })
  it('accepts what is close enough, in any octave if wanted', () => {
    const q = match.generate({ ...match.defaults, tolerance: 25 })
    const { target } = q.sing!
    const answer = (midi: number, anyOctave = true) => judge(q, [responseFor(midi, { target, anyOctave })])
    expect([answer(target + 0.2), answer(target - 0.3), answer(target - 12.1), answer(target - 12.1, false)]).toEqual([true, false, true, false])
  })
  it('points out what is flat or sharp again and again', () => {
    const notes = (part: string, cents: number) => Array.from({ length: 12 }, (_, i) => ({ part, cents: cents + (i % 3) * 4 - 4 }))
    expect(voiceHabits([...notes('low', 0), ...notes('middle', 1), ...notes('high', -20)])).toEqual(['Your high notes are about 20 cents flat on average.'])
    expect(voiceHabits([...notes('low', 15), ...notes('high', 15)])).toEqual(['You sing about 15 cents sharp on average.'])
    expect(voiceHabits([...notes('low', 0), { part: 'low', cents: -500 }])).toEqual([])
    expect(voiceHabits(notes('low', -20).slice(0, 5))).toEqual([])
  })
  it('asks for intervals with both notes in the range', () => {
    const settings = { ...interval.defaults, items: INTERVALS.map((i) => i.id), styles: ['ascending', 'descending'], range: [50, 60] as const }
    const seen = new Set<string>()
    for (let i = 0; i < 600; i++) {
      const q = interval.generate(settings)
      const { from, target, anyOctave } = q.sing!
      const half = INTERVALS.find((x) => x.id === q.itemId)!.semitones
      expect(target - from!).toBe(q.dimensions.direction === 'ascending' ? half : -half)
      for (const n of [from!, target]) { expect(n).toBeGreaterThanOrEqual(50); expect(n).toBeLessThanOrEqual(60) }
      expect(anyOctave).toBe(false)
      expect(q.events[0]!.midi).toBe(from)
      expect(q.after!.map((e) => e.midi)).toEqual([from, target])
      seen.add(q.itemId)
    }
    // Wider ones than the range are left out.
    expect(seen.size).toBe(10)
    expect(() => interval.generate({ ...settings, items: ['P8'] })).toThrow(/wider than your range/)
    expect(() => interval.generate({ ...settings, styles: [] })).toThrow(/up, down or both/)
  })
  it('says which interval was sung instead', () => {
    expect(sungInterval(65.1, 60, 67)).toBe('That was a perfect 4th up.')
    expect(sungInterval(53, 60, 67)).toBe('That was a perfect 5th down.')
    expect(sungInterval(60.2, 60, 67)).toBe('You sang the note that was played.')
    expect(sungInterval(66.7, 60, 67)).toBeUndefined()
    expect(offBy(-1190)).toBe('An octave too low')
  })
  it('points out intervals that are too small or too large', () => {
    const some = (id: string, up: boolean, cents: number) => Array.from({ length: 10 }, (_, i) => ({ interval: id, up, cents: cents + (i % 3) * 4 - 4 }))
    expect(intervalHabits([...some('P5', true, 0), ...some('P4', false, 18), ...some('M3', true, 14), ...some('m2', false, -12)])).toEqual([
      expect.stringMatching(/^Going up, your major 3rds are about 1[34] cents too large/),
      expect.stringMatching(/^Going down, your minor 2nds are about 1[23] cents too large/),
      expect.stringMatching(/^Going down, your perfect 4ths are about 1[78] cents too small/),
    ])
  })
  it('has sessions without technique', () => {
    expect(quizModules('voice').map((m) => m.id)).toEqual(['ear', 'singing', 'theory'])
    expect(findExercise('voice-match')).toBe(match)
    const activities = buildActivities({ instrument: 'voice', attempts: new Map(), ratings: [], plays: [], media: [], custom: [], speeds: new Map(), sessions: [] }, () => 0.4)
    expect(activities.some((a) => a.module === 'technique')).toBe(false)
    const own = modulesFor('voice').map((m) => m.id)
    for (const t of withStarters([], 'voice')) for (const b of t.blocks) {
      if (b.source.type === 'modules') { expect(b.source.modules.length).toBeGreaterThan(0); for (const m of b.source.modules) expect(own).toContain(m) }
    }
  })
})
