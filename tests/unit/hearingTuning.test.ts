import { describe, expect, it } from 'vitest'
import { renderBass, renderNote } from '../../src/audio/tones'
import { BASS_HEARING, GUITAR_HEARING, type HeardNote } from '../../src/core/listen/noteFinder'
import { compare, TestTake, testPhrase, wantedOf, wavFile, type Wanted } from '../../src/core/listen/testTake'
import { limitsOf, MOST, readTuning, TUNING_KEYS, USUAL_TUNING } from '../../src/core/listen/tuning'

const RATE = 48_000
function finish<T>(work: Generator<number, T>): T {
  let step = work.next()
  while (!step.done) step = work.next()
  return step.value
}

/** The test phrase as a guitar or bass would sound, a bit late */
function play(instrument: 'guitar' | 'bass', late = 0.05) {
  const phrase = testPhrase(instrument)
  const wanted = wantedOf(phrase, 1)
  const out = new Float32Array(Math.round((wanted.at(-1)!.at + 1.2) * RATE))
  wanted.forEach(({ at, midi }, k) => {
    const sound = instrument === 'bass' ? renderBass(midi, RATE) : renderNote('pluck', midi, RATE, 1)
    const slur = phrase.notes[k]!.slur !== undefined
    const [from, skip] = [Math.round((at + late) * RATE), slur ? Math.round(0.06 * RATE) : 0]
    const end = ((wanted[k + 1]?.at ?? at + 1) - at) * RATE
    for (let i = 0; i + skip < sound.length && from + i < out.length && i < end + 600; i++) {
      out[from + i]! += sound[i + skip]! * (i < end ? 1 : 1 - (i - end) / 600) * (slur ? Math.min(1, i / 200) : 1)
    }
  })
  return { wanted, sound: out.map((v, i) => v + 0.003 * Math.sin(i * 12.9898) * Math.cos(i * 78.233)) }
}

describe('tuning how the app listens', () => {
  it('fills whole bars with the test phrase', () => {
    for (const id of ['guitar', 'bass'] as const) {
      const p = testPhrase(id)
      expect(p.bars).toBe(4)
      expect(p.notes.every((n) => n.fret <= 8)).toBe(true)
      expect(p.notes.filter((n) => n.slur).length).toBeGreaterThan(3)
      p.notes.forEach((n, i) => { if (n.slur) expect(Math.sign(n.fret - p.notes[i - 1]!.fret), `${id} ${i}`).toBe(n.slur === 'h' ? 1 : -1) })
    }
  })
  it('hears the test phrase with the usual settings, and keeps them', () => {
    for (const id of ['guitar', 'bass'] as const) {
      const { wanted, sound } = play(id)
      const take = new TestTake(sound, RATE, id === 'bass' ? BASS_HEARING : GUITAR_HEARING, wanted)
      const heard = finish(take.listen(USUAL_TUNING))
      const result = compare(wanted, heard)
      expect(result, id).toMatchObject({ missed: 0, twice: 0, extra: 0 })
      expect(Math.abs(result.delay - 0.05)).toBeLessThan(0.025)
      // What was remembered must not change what is heard.
      expect(finish(take.listen(USUAL_TUNING))).toEqual(heard)
    }
  })
  it('finds settings for a sound with a loud echo', () => {
    const { wanted, sound } = play('guitar')
    const echo = Math.round(0.33 * RATE)
    const take = new TestTake(sound.map((v, i) => v + 0.65 * (sound[i - echo] ?? 0)), RATE, GUITAR_HEARING, wanted)
    const mistakes = (t: typeof USUAL_TUNING) => { const c = compare(wanted, finish(take.listen(t))); return c.missed + c.twice + c.extra }
    const before = mistakes(USUAL_TUNING)
    const found = finish(take.search())
    expect(before).toBeGreaterThan(0)
    expect(mistakes(found)).toBeLessThan(before)
  }, 60_000)
  it('tells missed, double, extra and faint notes apart', () => {
    const wanted: Wanted[] = [{ at: 1, midi: 60 }, { at: 1.5, midi: 62 }, { at: 2, midi: 64 }]
    const note = (at: number, midi: number, more: Partial<HeardNote> = {}): HeardNote => ({ at, midi, picked: true, ...more })
    const c = compare(wanted, [note(1.2, 60.1), note(1.26, 60), note(1.7, 74), note(1.9, 67), note(1.95, 55, { unsure: true })])
    expect(c.hit).toEqual([true, true, false])
    expect(c.verdicts).toEqual(['right', 'twice', 'right', 'extra', 'faint'])
    expect(c).toMatchObject({ missed: 1, twice: 1, extra: 1 })
  })
  it('only takes settings that make sense', () => {
    expect(readTuning({ strokes: 99, faint: -2.2, echoes: 'x', slurs: NaN })).toEqual({ strokes: MOST, faint: -2, echoes: 0, slurs: 0, noise: 0 })
    expect(readTuning(undefined)).toEqual(USUAL_TUNING)
    for (const key of TUNING_KEYS) for (const value of [-MOST, MOST]) {
      const l = limitsOf({ ...USUAL_TUNING, [key]: value })
      expect(l.change).toBeLessThan(0.95)
      expect(l.echo).toBeLessThan(1)
      expect(l.echo).toBeGreaterThanOrEqual(0)
      expect(l.touch).toBeLessThanOrEqual(l.soft)
    }
  })
  it('writes a sound file', () => {
    const file = new DataView(wavFile(new Float32Array([0, 1, -2]), RATE))
    expect(file.byteLength).toBe(50)
    expect([file.getUint32(24, true), file.getInt16(46, true), file.getInt16(48, true)]).toEqual([RATE, 32767, -32767])
  })
})
