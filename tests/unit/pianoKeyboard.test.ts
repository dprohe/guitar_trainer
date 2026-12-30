import { describe, expect, it } from 'vitest'
import { BACKING_PROGRESSIONS } from '../../src/core/backing/backing'
import { findPattern, sectionOf } from '../../src/core/technique/library'
import { readRelease } from '../../src/core/technique/midiKit'
import { engraveHand } from '../../src/core/technique/piano'
import { PianoJudge, pianoHabits, type PlayedKey } from '../../src/core/technique/pianoJudge'
import {
  CHORD_STYLES, FIRST_PROGRESSION, parsePianoProgressionId, pianoProgressionId, pianoProgressionPattern, PROGRESSION_BEATS, PROGRESSION_HANDS, VOICINGS,
} from '../../src/core/technique/pianoProgressions'
import { COMMON_ROOTS, noteName, toMidi } from '../../src/core/theory/notes'
import { PROGRESSIONS } from '../../src/core/theory/progressions'

describe('keys that are let go', () => {
  it('are read from both kinds of message', () => {
    expect(readRelease([0x80, 60, 64])).toBe(60)
    expect(readRelease([0x93, 60, 0])).toBe(60)
    expect(readRelease([0x90, 60, 80])).toBeNull()
    expect(readRelease([0xb0, 64, 0])).toBeNull()
  })
})

describe('checking a piano part', () => {
  const { piano, bars } = findPattern('piano|scale|C|ionian|both|1|parallel|1', [])!
  const length = bars * 4
  // At 60 BPM a beat is a second.
  const play = (judge: PianoJudge, late: (hand: 'L' | 'R') => number, only?: 'L' | 'R') => {
    for (const n of piano!.notes) if (!only || n.hand === only) judge.press(1, n.beat + late(n.hand) / 1000, toMidi(n.note), 60, 80)
  }
  it('counts every key once, with its delay', () => {
    const judge = new PianoJudge(piano!, length)
    play(judge, () => 20)
    const score = judge.score(1)
    expect(score).toMatchObject({ hit: score.total, extra: 0 })
    expect(score.average).toBeCloseTo(20, 0)
  })
  it('notices wrong keys, but not in the count-in', () => {
    const judge = new PianoJudge(piano!, length)
    expect(judge.press(1, -2, 61, 60)).toBeNull()
    expect(judge.press(1, 1, 61, 60)).toBe('extra')
    expect(judge.press(1, 1, 62, 60)).toBe(0)
    expect(judge.press(1, 1.02, 62, 60)).toBe('extra')
    expect(judge.score(1)).toMatchObject({ hit: 1, extra: 2 })
  })
  it('can leave out one hand, whether or not it plays', () => {
    const judge = new PianoJudge(piano!, length, 'R')
    play(judge, () => 0)
    const score = judge.score(1)
    expect(score.total).toBe(piano!.notes.filter((n) => n.hand === 'R').length)
    expect(score).toMatchObject({ hit: score.total, extra: 0 })
  })
  it('finds a late hand and a weak finger', () => {
    const notes = Array.from({ length: 100 }, (_, i): PlayedKey => {
      const finger = ((i >> 1) % 5 + 1) as 1 | 2 | 3 | 4 | 5
      const hand = i % 2 ? 'L' : 'R'
      return { note: { beat: i, midi: 60, hand, finger }, late: (hand === 'L' ? 30 : 0) + (i % 3) * 2, force: hand === 'R' && finger === 4 ? 40 : 80 }
    })
    const many = [...notes, ...notes]
    const { findings } = pianoHabits(many)!
    expect(findings.some((f) => /left hand comes about 30 ms later/.test(f))).toBe(true)
    expect(findings.some((f) => f.startsWith('Right hand, finger 4 plays softer'))).toBe(true)
    expect(findings).toHaveLength(2)
    expect(pianoHabits(notes.slice(0, 10))).toBeNull()
  })
})

describe('chord progressions on piano', () => {
  const names = (part: Partial<typeof FIRST_PROGRESSION>, hand = 'R') => {
    const p = pianoProgressionPattern({ ...FIRST_PROGRESSION, ...part })
    return p.chords!.map((c) => p.piano!.notes.filter((n) => n.beat === c.beat && n.hand === hand).map((n) => noteName(n.note)).join(' '))
  }
  it('move to the nearest inversion, or stay in root position', () => {
    expect(names({ progression: 'I -> IV -> V -> I' })).toEqual(['C4 E4 G4', 'C4 F4 A4', 'B3 D4 G4', 'C4 E4 G4'])
    expect(names({ progression: 'I -> IV -> I', voicing: 'root' })[1]).toBe('F4 A4 C5')
    expect(names({ progression: 'I -> IV -> V -> I' }, 'L')).toEqual(['C2', 'F2', 'G2', 'C2'])
  })
  it('name the chords in the key', () => {
    const p = pianoProgressionPattern({ ...FIRST_PROGRESSION, progression: 'ii7 -> V7 -> Imaj7', root: 'Eb', beats: 2 })
    expect(p.chords!.map((c) => [c.beat, c.name])).toEqual([[0, 'Fm7'], [2, 'Bb7'], [4, 'Ebmaj7']])
    expect(p.bars).toBe(2)
    expect(p.piano!.fifths).toBe(-3)
    expect(pianoProgressionPattern({ ...FIRST_PROGRESSION, progression: 'i -> iv', root: 'Ab' }).name).toMatch(/^i → iv in G# minor/)
  })
  it('can be written, reached and saved in every key', () => {
    const all = [...BACKING_PROGRESSIONS.map((p) => p.text), ...PROGRESSIONS.map((p) => p.id), 'I13 -> IV9 -> V7#9 -> I6', 'I5 -> IVsus2 -> viio7 -> i']
    for (const progression of all) for (const root of COMMON_ROOTS) for (const voicing of VOICINGS) for (const hands of PROGRESSION_HANDS) {
      for (const style of CHORD_STYLES) for (const beats of PROGRESSION_BEATS) {
        const spec = { progression, root, voicing: voicing.id, hands: hands.id, style: style.id, beats: beats.id }
        const id = pianoProgressionId(spec)
        const p = pianoProgressionPattern(spec)
        if (pianoProgressionId(parsePianoProgressionId(id)!) !== id || p.id !== id) throw new Error(id)
        for (const hand of ['R', 'L'] as const) for (let bar = 0; bar < p.bars; bar++) engraveHand(p.piano!, hand, bar, 4)
        for (const c of p.chords!) for (const hand of ['R', 'L'] as const) {
          const held = p.piano!.notes.filter((n) => n.beat === c.beat && n.hand === hand).map((n) => toMidi(n.note)).sort((a, b) => a - b)
          if (held.length > 4 || new Set(held).size !== held.length || (held.length > 1 && held.at(-1)! - held[0]! > 12)) throw new Error(`${id}: ${held.join(' ')}`)
        }
      }
    }
    const id = pianoProgressionId(FIRST_PROGRESSION)
    expect(sectionOf(id)).toBe('progressions')
    expect(findPattern(id, [])!.id).toBe(id)
    for (const bad of ['piano|progression|C|I|4|near|held|both', 'piano|progression|C|I,V|3|near|held|both', 'piano|progression|H|I,V|4|near|held|both']) expect(parsePianoProgressionId(bad)).toBeUndefined()
  })
})
