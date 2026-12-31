import { describe, expect, it } from 'vitest'
import { renderBass, renderNote } from '../../src/audio/tones'
import { BASS_HEARING, GUITAR_HEARING, NoteFinder, type HeardNote } from '../../src/core/listen/noteFinder'
import { canListen, judgePattern, stringHabits, type PlayedNote } from '../../src/core/listen/stringJudge'
import { findPattern, plainExercisesFor } from '../../src/core/technique/library'
import { buildPattern, type Pattern } from '../../src/core/technique/patterns'

const RATE = 48_000
interface Played { at: number; midi: number; slur?: boolean; until?: number }

/** Each note is cut off `ring` seconds after the next begins. There is always some hum and noise. */
function record(notes: readonly Played[], bass: boolean, ring = 0): Float32Array {
  const out = new Float32Array(Math.ceil((notes.at(-1)!.at + 0.6) * RATE))
  let seed = 7
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  notes.forEach(({ at, midi, slur, until }, k) => {
    const sound = bass ? renderBass(midi, RATE) : renderNote('pluck', midi, RATE, 1)
    // A hammer-on has no pick, so it begins where the string already rings.
    const skip = slur ? Math.round(0.06 * RATE) : 0
    const from = Math.round(at * RATE)
    const end = ((until ?? (notes[k + 1]?.at ?? Infinity) + ring) - at) * RATE
    const loud = 0.6 + 0.6 * random()
    for (let i = 0; i + skip < sound.length && from + i < out.length && i < end + 600; i++) {
      out[from + i]! += loud * sound[i + skip]! * (i < end ? 1 : 1 - (i - end) / 600) * (slur ? Math.min(1, i / 200) : 1)
    }
  })
  return out.map((v, i) => v + 0.004 * (random() - 0.5) + 0.002 * Math.sin((2 * Math.PI * 60 * i) / RATE))
}

function listen(sound: Float32Array, bass: boolean): HeardNote[] {
  const finder = new NoteFinder(RATE, bass ? BASS_HEARING : GUITAR_HEARING)
  const heard: HeardNote[] = []
  for (let i = 0; i < sound.length; i += 1024) heard.push(...finder.push(sound.subarray(i, i + 1024)))
  return heard.filter((n) => n.at > 0.2)
}

const run = (low: number, count: number, gap: number): Played[] =>
  Array.from({ length: count }, (_, i) => ({ at: 0.3 + i * gap, midi: low + [0, 3, 5, 7, 10, 12, 15, 17, 19, 22][i % 10]! }))

function expectHeard(notes: readonly Played[], heard: readonly HeardNote[], within: number) {
  expect(heard.map((n) => Math.round(n.midi))).toEqual(notes.map((n) => n.midi))
  heard.forEach((n, i) => expect(Math.abs(n.at - notes[i]!.at), `note ${i}`).toBeLessThan(within))
}

describe('finding notes in the sound of a guitar or bass', () => {
  it('hears a fast run on guitar', () => {
    const notes = run(40, 20, 15 / 160)
    expectHeard(notes, listen(record(notes, false), false), 0.012)
  })
  it('hears notes while the one before still rings', () => {
    const notes = run(40, 12, 0.2)
    expectHeard(notes, listen(record(notes, false, 0.08), false), 0.012)
  })
  it('hears the same note again', () => {
    const notes = Array.from({ length: 12 }, (_, i) => ({ at: 0.3 + i * 0.15, midi: 45 }))
    expectHeard(notes, listen(record(notes, false), false), 0.012)
  })
  it('hears hammer-ons', () => {
    const notes = run(45, 12, 0.15).map((n, i) => ({ ...n, slur: i % 2 === 1 }))
    expectHeard(notes, listen(record(notes, false), false), 0.02)
  })
  it('hears a bass down to its lowest note', () => {
    const notes = run(28, 16, 0.25)
    expectHeard(notes, listen(record(notes, true), true), 0.03)
  })
  it('does not take a finger that lands on the fret for a stroke', () => {
    const notes = run(45, 10, 0.5)
    const sound = record(notes.map((n) => ({ ...n, until: n.at + 0.38 })), false)
    // The finger sounds the next note a tenth of a second before the pick, much more quietly.
    const touches = record(notes.slice(1).map((n) => ({ ...n, at: n.at - 0.1, until: n.at - 0.02 })), false)
    expectHeard(notes, listen(sound.map((v, i) => v + 0.13 * (touches[i] ?? 0)), false), 0.012)
  })
  it('hears a soft stroke right after a string that is let go', () => {
    const notes = run(45, 10, 0.4)
    const [firm, soft] = [record(notes.filter((_, i) => i !== 6), false), record([{ at: notes[5]!.at, midi: 40, until: 0 }, notes[6]!, { at: notes[7]!.at, midi: 40, until: 0 }], false)]
    const heard = listen(firm.map((v, i) => v + 0.2 * (soft[i] ?? 0)), false)
    expect(heard.some((n) => Math.round(n.midi) === notes[6]!.midi && Math.abs(n.at - notes[6]!.at) < 0.02)).toBe(true)
  })
  it('hears a very quiet input just as well', () => {
    const notes = run(52, 16, 0.25)
    expectHeard(notes, listen(record(notes, false).map((v) => v * 0.01), false), 0.012)
  })
  it('hears nothing in hum and noise', () => {
    expect(listen(record([{ at: 0.3, midi: 60 }], false).map((v, i) => (i < 0.29 * RATE ? v : 0)), false)).toEqual([])
  })
})

describe('comparing what is heard with a pattern', () => {
  const steps = [{ string: 1, fret: 0 }, { string: 1, fret: 3 }, { string: 1, fret: 5 }, { string: 1, fret: 7 }]
  const pattern: Pattern = buildPattern('test', 'Test', steps, 1)
  const midis = (() => { const found: number[] = []; for (let m = 30; m < 90; m++) if (typeof judgePattern(pattern).hear(1, 0, { midi: m, picked: true }, 60) === 'number') found.push(m); return found })()

  it('counts notes in time, also an octave off, and wrong ones as extra', () => {
    // The first note and its octaves
    expect(new Set(midis.map((m) => m % 12)).size).toBe(1)
    const first = midis[0]!
    const judge = judgePattern(pattern)
    expect(judge.hear(1, 0.02, { midi: first, picked: true }, 60)).toBe(20)
    expect(judge.hear(1, 1, { midi: first + 3.1, picked: true }, 60)).toBe(0)
    expect(judge.hear(1, 2, { midi: first + 6, picked: true }, 60)).toBe('extra')
    expect(judge.score(1)).toMatchObject({ hit: 2, total: 4, extra: 1 })
  })
  it('counts one stroke that sounds twice only once, where it is closest', () => {
    const judge = judgePattern(pattern)
    expect(judge.hear(1, -0.1, { midi: midis[0]!, picked: true }, 60)).toBe(-100)
    expect(judge.hear(1, 0.01, { midi: midis[0]!, picked: true }, 60)).toBe(10)
    expect(judge.hear(1, 0.09, { midi: midis[0]!, picked: true }, 60)).toBeNull()
    expect(judge.score(1)).toMatchObject({ hit: 1, extra: 0, average: 10 })
  })
  it('ignores the count-in and strings that are let go', () => {
    const judge = judgePattern(pattern)
    expect(judge.hear(1, -2, { midi: 61, picked: true }, 60)).toBeNull()
    expect(judge.hear(1, 2, { midi: 61, picked: false }, 60)).toBeNull()
    expect(judge.hear(1, 2, { midi: 61, picked: true, unsure: true }, 60)).toBeNull()
    expect(judge.score(1).extra).toBe(0)
  })
  it('only listens to one note at a time', () => {
    expect(canListen(pattern)).toBe(true)
    expect(canListen({ ...pattern, notes: [...pattern.notes, { ...pattern.notes[0]!, string: 2 }] })).toBe(false)
    expect(canListen({ ...pattern, notes: [] })).toBe(false)
    for (const id of ['guitar', 'bass'] as const) {
      const all = plainExercisesFor(id).flatMap((g) => g.patterns)
      expect(all.filter(canListen).length, id).toBeGreaterThan(all.length / 2)
      expect(findPattern(all[0]!.id, [])).toBeDefined()
    }
  })
  it('notices late upstrokes', () => {
    const notes = Array.from({ length: 32 }, (_, i): PlayedNote => ({
      late: (i % 2 ? 30 : 0) + (i % 3), note: { beat: i, midi: 60, note: { beat: i, duration: 1, string: 0, fret: 0, stroke: i % 2 ? 'up' : 'down' } },
    }))
    expect(stringHabits(notes)?.findings).toEqual(['Upstrokes: about 30 ms later than downstrokes.'])
    expect(stringHabits(notes.slice(0, 8))).toBeNull()
  })
})
