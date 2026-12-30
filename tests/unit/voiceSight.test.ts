import { describe, expect, it } from 'vitest'
import { SINGING_EXERCISES } from '../../src/core/quiz/singing'
import { toMidi } from '../../src/core/theory/notes'
import { signature } from '../../src/core/technique/piano'
import { describeKey, judgePart, lower, ownKey, partResponse, type PartReading } from '../../src/core/voice/part'
import { sightMelody } from '../../src/core/voice/sight'

const EVERY = 0.05
/** Sings each note, some half steps off */
const singing = (own: readonly { beat: number; duration: number; midi: number }[], off: (i: number) => number | null): PartReading[] =>
  own.flatMap((n, i) => Array.from({ length: Math.round(n.duration / EVERY) }, (_, k) => {
    const by = off(i)
    return { beat: n.beat + k * EVERY, midi: by === null ? null : n.midi + by }
  }))

describe('sight-singing', () => {
  const sight = SINGING_EXERCISES.find((e) => e.id === 'voice-sight')!
  const range = [50, 67] as const
  it('writes melodies that begin on the home chord and end on the key note', () => {
    for (const kind of ['steps', 'thirds', 'leaps'] as const) for (const window of [[-2, 6], [0, 8], [1, 5]] as const) for (let i = 0; i < 60; i++) {
      const bars = i % 2 ? 2 : 4
      const m = sightMelody(kind, bars, i % 3 === 0, window, Math.random)
      expect(m.reduce((n, x) => n + x.duration, 0)).toBe(4 * bars)
      expect([1, 3, 5, 8, -2]).toContain(m[0]!.step)
      expect(m.at(-1)!.step).toBe(1)
      m.forEach((n, k) => {
        expect(n.step).toBeGreaterThanOrEqual(window[0]); expect(n.step).toBeLessThanOrEqual(window[1])
        if (k > 0) expect(Math.abs(n.step - m[k - 1]!.step)).toBeLessThanOrEqual({ steps: 1, thirds: 2, leaps: 7 }[kind])
      })
    }
  })
  it('fits the range, is written near the staff, and needs no sharps or flats of its own', () => {
    for (let i = 0; i < 300; i++) {
      const startNote = i % 2 === 0
      const q = sight.generate({ ...sight.defaults, items: ['steps', 'thirds', 'leaps'], styles: sight.styles.map((s) => s.id), range, startNote, eighths: true, bars: 4 })
      const { own, sheet } = q.part!
      own.forEach((n, k) => {
        expect(n.midi).toBeGreaterThanOrEqual(range[0]); expect(n.midi).toBeLessThanOrEqual(range[1])
        const { note } = sheet!.notes[k]!
        expect(Math.abs(toMidi(note) - n.midi) % 12).toBe(0)
        expect(note.accidental).toBe(signature(sheet!.fifths).includes(note.letter) ? Math.sign(sheet!.fifths) : 0)
        const place = note.letter + 7 * note.octave - (sheet!.notes[0]!.hand === 'R' ? 30 : 18)
        expect(place).toBeGreaterThanOrEqual(-6); expect(place).toBeLessThanOrEqual(14)
      })
      expect(q.listen).toBe(startNote)
      if (startNote) expect(q.events).toEqual([{ beat: 0, duration: 2, midi: own[0]!.midi }])
      else expect(q.events.length).toBe(own.length)
    }
  })
  const answer = (startNote: boolean, off: (i: number) => number) => {
    const part = sight.generate({ ...sight.defaults, range, startNote }, () => 0.3).part!
    const readings = singing(part.own, off)
    const moved = ownKey(part, readings)
    const [count, right] = partResponse(judgePart(part, lower(readings, moved), EVERY)).map(Number)
    return { share: right! / count!, key: describeKey(part, moved) }
  }
  it('accepts another octave with a first note, but not another key', () => {
    expect(answer(true, () => 0.1)).toEqual({ share: 1, key: undefined })
    expect(answer(true, () => -12).share).toBe(1)
    expect(answer(true, () => 2).share).toBe(0)
  })
  it('accepts any key without a first note, as long as the notes fit together', () => {
    expect(answer(false, () => 2.4).share).toBe(1)
    expect(answer(false, () => 2).key).toMatch(/^You sang it in about .* any key is right\.$/)
    expect(answer(false, () => 12).key).toMatch(/^You found the written key/)
    expect(answer(false, (i) => (i % 2 ? 1 : 0)).share).toBeLessThan(0.8)
  })
})
