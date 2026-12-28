import { describe, expect, it } from 'vitest'
import { CHORDS, chordType } from '../../src/core/theory/chords'
import { INTERVALS } from '../../src/core/theory/intervals'
import { noteName, parseNote, pitchName, spell, toMidi, transpose } from '../../src/core/theory/notes'
import { parseProgression, realize, soundSignature } from '../../src/core/theory/numerals'
import { PROGRESSIONS } from '../../src/core/theory/progressions'
import { SCALES } from '../../src/core/theory/scales'

const spelled = (root: string, degrees: readonly string[]) => spell(parseNote(root), degrees).map(pitchName).join(' ')
const scale = (id: string) => SCALES.find((s) => s.id === id)!.degrees

describe('notes', () => {
  it('maps names to MIDI numbers', () => {
    expect(toMidi(parseNote('C4'))).toBe(60)
    expect(toMidi(parseNote('A4'))).toBe(69)
    expect(toMidi(parseNote('E2'))).toBe(40)
    expect(toMidi(parseNote('Cb4'))).toBe(59)
    expect(toMidi(parseNote('B#3'))).toBe(60)
  })
  it('rejects bad names', () => expect(() => parseNote('H')).toThrow())
  it('transposes both ways with the right spelling', () => {
    const m3 = INTERVALS.find((i) => i.id === 'm3')!
    expect(noteName(transpose(parseNote('C4'), m3))).toBe('Eb4')
    expect(noteName(transpose(parseNote('C4'), m3, -1))).toBe('A3')
  })
  it('gives every interval the size it claims', () => {
    for (const i of INTERVALS) expect(toMidi(transpose(parseNote('F#3'), i)) - 54).toBe(i.semitones)
  })
})

describe('chords and scales', () => {
  it.each([
    ['C', 'dim7', 'C Eb Gb Bbb'], ['D', '7', 'D F# A C'], ['E', 'aug', 'E G# B#'],
    ['A', 'm7b5', 'A C Eb G'], ['E', '7#9', 'E G# B D F##'], ['G', '13', 'G B D F A E'],
  ])('spells %s %s', (root, id, notes) => expect(spelled(root, chordType(id).degrees)).toBe(notes))
  it.each([
    ['C', 'dorian', 'C D Eb F G A Bb'], ['F', 'lydian', 'F G A B C D E'],
    ['A', 'harmonicMinor', 'A B C D E F G#'], ['A', 'blues', 'A C D Eb E G'],
    ['F#', 'ionian', 'F# G# A# B C# D# E#'], ['E', 'phrygianDominant', 'E F G# A B C D'],
  ])('spells %s %s', (root, id, notes) => expect(spelled(root, scale(id))).toBe(notes))
  it('has no two entries that sound alike', () => {
    for (const list of [CHORDS, SCALES]) {
      const sounds = list.map((x) => spell(parseNote('C'), x.degrees).map(toMidi).join())
      expect(new Set(sounds).size).toBe(list.length)
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length)
    }
  })
  it('steps the symmetric scales correctly', () => {
    const midi = (id: string) => spell(parseNote('C'), scale(id)).map((n) => toMidi(n) - 60)
    expect(midi('chromatic')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(midi('wholeTone')).toEqual([0, 2, 4, 6, 8, 10])
    expect(midi('diminished')).toEqual([0, 2, 3, 5, 6, 8, 9, 11])
  })
})

describe('progressions', () => {
  it.each(['I -> IV -> ii -> V7', 'I IV ii V7', 'I, IV, ii, V7', 'I-IV-ii-V7', 'I → IV → ii → V7'])('parses %s', (t) => {
    expect(parseProgression(t).map((c) => c.chord.id)).toEqual(['maj', 'maj', 'min', '7'])
  })
  it('realizes chords in a key', () => {
    const names = realize(parseProgression('i -> bVII -> bVI -> V7'), parseNote('A3')).map((c) => c.map(pitchName).join(' '))
    expect(names).toEqual(['A C E', 'G B D', 'F A C', 'E G# B D'])
  })
  it.each(['I', '', 'I -> H', 'I -> Vfoo', 'I -> VIII'])('rejects "%s"', (t) => expect(() => parseProgression(t)).toThrow())
  it('has no two built-in entries that sound alike without a key', () => {
    const signatures = PROGRESSIONS.map((p) => soundSignature(parseProgression(p.id)))
    expect(new Set(signatures).size).toBe(PROGRESSIONS.length)
  })
})
