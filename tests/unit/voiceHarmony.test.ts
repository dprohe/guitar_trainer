import { describe, expect, it } from 'vitest'
import { judge } from '../../src/core/quiz/common'
import { SINGING_EXERCISES } from '../../src/core/quiz/singing'
import { halfSteps, harmonize, inChord, MELODIES, parseMelody, underNotes } from '../../src/core/voice/melodies'
import { describePart, hearsApp, judgePart, partHabits, partResponse, type PartReading, type SungPart } from '../../src/core/voice/part'

const exercise = SINGING_EXERCISES.find((e) => e.id === 'voice-harmony')!
const all = { ...exercise.defaults, items: ['still', '3up', '3down', '6up', '6down'], styles: ['steps', 'leaps', 'minor', 'tunes'] }
const EVERY = 0.03
/** Sings a part, with `off` telling how many half steps each note is off, or null for silence */
const sing = (part: SungPart, off: (i: number, t: number) => number | null): PartReading[] => {
  const out: PartReading[] = []
  part.own.forEach((n, i) => { for (let b = n.beat; b < n.beat + n.duration; b += EVERY) { const o = off(i, b - n.beat); out.push({ beat: b, midi: o === null ? null : n.midi + o }) } })
  return out
}
const results = (part: SungPart, off: (i: number, t: number) => number | null) => judgePart(part, sing(part, off), EVERY)

describe('melodies', () => {
  it('have full bars, except where they begin and end', () => {
    for (const m of Object.values(MELODIES).flat()) {
      const beats = m.notes.reduce((n, x) => n + x.beats, 0)
      expect(beats, m.name).toBeGreaterThanOrEqual(8)
      let at = -m.pickup
      const starts = m.notes.map((n) => { const s = at; at += n.beats; return s })
      expect(starts, m.name).toContain(0)
      for (let bar = 0; bar < at; bar += m.beatsPerBar) if (!starts.includes(bar)) expect(m.name).toMatch(/Saints/)
    }
  })
  it('fit their chords wherever a note stands out', () => {
    for (const m of Object.values(MELODIES).flat()) underNotes(m).forEach(({ chord, strong }, i) => {
      if (strong) expect(inChord(m.notes[i]!.step, chord), `${m.name} ${m.notes.map((n) => n.step).join(' ')}: note ${i + 1}`).toBe(true)
    })
  })
  it('count steps of the scale in both directions', () => {
    expect([1, 3, 8, 0, -2].map((s) => halfSteps(s, false))).toEqual([0, 4, 12, -1, -5])
    expect([3, 0].map((s) => halfSteps(s, true))).toEqual([3, -2])
  })
})

describe('a harmony', () => {
  const above = { likes: 2, near: 2, far: 4, moving: 0 }
  const below = { likes: -2, near: -2, far: -4, moving: 0 }
  it('leaves its distance where the chord asks for it', () => {
    // A 3rd above the 5th step would be the 7th, which is not in the first chord.
    expect(harmonize(parseMelody('1 3 5 3 1:4', '1:8'), above)).toEqual([3, 5, 8, 5, 3])
    // A 3rd below the key note would be the 6th.
    expect(harmonize(parseMelody('1 3 5 3 1:4', '1:8'), below)).toEqual([-2, 1, 3, 1, -2])
    // Passing notes move along.
    expect(harmonize(parseMelody('1 2 3 2 1:4', '1:8'), above)).toEqual([3, 4, 5, 4, 3])
  })
  it('fits the chords in every melody', () => {
    for (const m of Object.values(MELODIES).flat()) for (const v of [above, below, { likes: 5, near: 4, far: 7, moving: 0 }, { likes: -5, near: -4, far: -7, moving: 0 }, { likes: -4, near: -2, far: -8, moving: 3 }]) {
      const steps = harmonize(m, v)
      underNotes(m).forEach(({ chord, strong }, i) => {
        if (strong || inChord(m.notes[i]!.step, chord)) expect(inChord(steps[i]!, chord), `${m.name} ${m.notes.map((n) => n.step).join(' ')} with ${steps.join(' ')}`).toBe(true)
      })
      // Nothing that is hard to find
      steps.slice(1).forEach((s, i) => expect(Math.abs(s - steps[i]!), `${m.name} ${steps.join(' ')}`).toBeLessThanOrEqual(5))
    }
  })
  it('can move little', () => {
    for (const m of MELODIES.steps) {
      const steps = harmonize(m, { likes: -4, near: -2, far: -8, moving: 3 })
      expect(Math.max(...steps) - Math.min(...steps), steps.join(' ')).toBeLessThanOrEqual(2)
    }
  })
  it('comes with chords that are named and stay in the key', () => {
    const q = exercise.generate({ ...all, styles: ['tunes'], range: [48, 72] })
    const { chords } = q.part!
    expect(chords.at(-1)!.beat + chords.at(-1)!.duration).toBe(q.part!.own.at(-1)!.beat + q.part!.own.at(-1)!.duration)
    for (const c of chords) expect(c.name).toMatch(/^[A-G][#b]?(m|dim)?7?$/)
    expect(q.events.length).toBeGreaterThan(2 * q.part!.own.length)
    expect(exercise.generate({ ...all, playChords: false }).events.every((e) => e.part === undefined)).toBe(true)
  })
})

describe('singing a harmony', () => {
  it('fits the range, stays in the key, and keeps its distance from the melody', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 1500; i++) {
      const q = exercise.generate({ ...all, range: [50, 67] })
      const { melody, own, lead, beatsPerBar } = q.part!
      expect(own).toHaveLength(melody.length)
      own.forEach((n, k) => {
        expect(n.midi).toBeGreaterThanOrEqual(50)
        expect(n.midi).toBeLessThanOrEqual(67)
        const [d, m] = [n.midi - melody[k]!.midi, melody[k]!]
        expect(n.beat).toBe(m.beat)
        // Never closer than a 3rd, which would rub
        const [least, most] = { '3up': [3, 7], '3down': [-7, -3], '6up': [6, 12], '6down': [-12, -6], still: [-15, -3] }[q.itemId]!
        expect(d).toBeGreaterThanOrEqual(least!)
        expect(d).toBeLessThanOrEqual(most!)
      })
      expect(lead).toBeGreaterThanOrEqual(beatsPerBar)
      seen.add(`${q.itemId} ${q.dimensions.melody}`)
    }
    expect(seen.size).toBe(20)
    expect(() => exercise.generate({ ...all, styles: [] })).toThrow(/kind of melody/)
  })
  const q = exercise.generate({ ...all, items: ['3up'], styles: ['steps'] })
  const part = q.part!
  it('is right if most notes are in tune, even with slides and vibrato', () => {
    const good = results(part, (_, t) => (t < 0.2 ? -1 + 5 * t : 0.1 + 0.4 * Math.sin(2 * Math.PI * 4 * t)))
    expect(good.every((r) => r.right)).toBe(true)
    expect(judge(q, partResponse(good))).toBe(true)
    expect(describePart(good)[0]).toBe(`${part.own.length} of ${part.own.length} notes in tune.`)
    const flat = results(part, () => -0.55)
    expect(judge(q, partResponse(flat))).toBe(false)
    expect(describePart(flat)).toContain('You were about 55 cents flat on average.')
  })
  it('tells slips to the melody from silence', () => {
    const slipped = results(part, (i) => (i < 2 ? part.melody[i]!.midi - part.own[i]!.midi : i === 2 ? null : 0))
    expect(slipped.slice(0, 4).map((r) => [r.right, r.slipped, r.cents === null])).toEqual([[false, true, false], [false, true, false], [false, false, true], [true, false, false]])
    expect(describePart(slipped)).toEqual([`${part.own.length - 3} of ${part.own.length} notes in tune.`, 'You slipped to the melody on 2 notes.', 'I did not hear you on one note.'])
  })
  it('accepts another octave only if wanted', () => {
    expect(results(part, () => -12).some((r) => r.right)).toBe(false)
    expect(results({ ...part, anyOctave: true }, () => -12).every((r) => r.right)).toBe(true)
  })
  it('notices that the microphone hears the app', () => {
    const played = sing({ ...part, own: part.melody }, () => 0)
    expect(hearsApp(played, part.melody)).toBe(true)
    expect(hearsApp(sing(part, () => 0), part.melody)).toBe(false)
  })
  it('points out what goes wrong again and again', () => {
    const some = (name: string, response: string) => Array.from({ length: 6 }, () => ({ name, response }))
    expect(partHabits([...some('A 3rd above', '8 5 2 0'), ...some('A 3rd below', '8 8 0 -20')])).toEqual([
      'A 3rd above: you slipped to the melody on 12 of 48 notes.', 'A 3rd below: you are about 20 cents flat on average.'])
    expect(partHabits(some('A 3rd above', '8 5 2 0').slice(0, 3))).toEqual([])
  })
})
