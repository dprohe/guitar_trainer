import { describe, expect, it } from 'vitest'
import { playedOn } from '../../src/core/instrument'
import { quizModules } from '../../src/core/quiz/modules'
import { buildActivities, modulesFor, partsOf } from '../../src/core/session/activities'
import { withStarters } from '../../src/core/session/template'
import { exercisesFor, findPattern, sectionOf } from '../../src/core/technique/library'
import { patternPass, type Pattern } from '../../src/core/technique/patterns'
import { beamGroups, engraveHand, handsOf, isBlack, parseHand, pianoPattern, signature, type Hand } from '../../src/core/technique/piano'
import { arpeggioFingers, CHORD_FORMS, formsFor, isMinorChord, PIANO_CHORDS, pianoChordId, pianoChordPattern } from '../../src/core/technique/pianoChords'
import { HANDS, isMinor, PIANO_SCALES, pianoScaleId, pianoScalePattern, rootName, scaleFingers } from '../../src/core/technique/pianoScales'
import { COMMON_ROOTS, noteName, parseNote, spell, toMidi } from '../../src/core/theory/notes'
import { scaleOf } from '../../src/core/technique/scalePatterns'
import { shifted } from '../../src/modules/technique/GrandStaff'
import { heldAt } from '../../src/modules/technique/PianoKeys'

const scales = COMMON_ROOTS.flatMap((root) => PIANO_SCALES.flatMap((scale) => HANDS.flatMap(({ id: hands }) => [1, 2].flatMap((octaves) =>
  (['parallel', 'contrary'] as const).flatMap((motion) => [1, 2, 3, 4].map((perBeat) => ({ root, scale, hands, octaves, motion, perBeat })))))))
const chords = COMMON_ROOTS.flatMap((root) => PIANO_CHORDS.flatMap((chord) => formsFor(chord).flatMap(({ id: form }) => HANDS.map(({ id: hands }) => ({ root, chord, form, hands })))))
const ready = exercisesFor('piano').flatMap((g) => g.patterns)
const all: Pattern[] = [...ready, ...scales.map(pianoScalePattern), ...chords.map(pianoChordPattern)]

describe('piano patterns', () => {
  it('can be found again by their id, and belong to a section of piano', () => {
    const titles = partsOf('technique', 'piano').map((p) => p.id)
    for (const p of all) {
      expect(playedOn(p.id)).toBe('piano')
      expect(findPattern(p.id, [])).toEqual(p)
      expect(titles).toContain(`technique/${sectionOf(p.id)}`)
    }
    expect(new Set(ready.map((p) => p.id)).size).toBe(ready.length)
    expect(findPattern('piano|scale|H|ionian|R|1|parallel|2', [])).toBeUndefined()
    expect(findPattern('piano|chord|C|7|arpeggio|R', [])).toBeUndefined()
  })

  it('can be played with the fingers that are written', () => {
    for (const p of all) for (const hand of handsOf(p.piano!)) {
      const own = p.piano!.notes.filter((n) => n.hand === hand)
      for (const beat of new Set(own.map((n) => n.beat))) {
        const together = own.filter((n) => n.beat === beat)
        const keys = together.map((n) => toMidi(n.note))
        // One hand reaches an octave, with fingers in order.
        expect(Math.max(...keys) - Math.min(...keys), p.id).toBeLessThanOrEqual(12)
        const fingers = together.map((n) => n.finger!)
        expect(fingers, p.id).toEqual([...new Set(fingers)].sort((a, b) => (hand === 'R' ? a - b : b - a)))
        expect(new Set(together.map((n) => n.duration)).size, p.id).toBe(1)
      }
      const times = [...new Set(own.map((n) => n.beat))]
      times.slice(1).forEach((t, i) => {
        for (const n of own) if (n.beat === times[i]) expect(n.beat + n.duration, p.id).toBeLessThanOrEqual(t + 1e-6)
      })
    }
  })

  it('writes every bar completely, for both hands', () => {
    for (const p of all) for (const hand of handsOf(p.piano!)) for (let bar = 0; bar < p.bars; bar++) {
      const figures = engraveHand(p.piano!, hand, bar, p.beatsPerBar)
      let at = 0
      for (const f of figures) {
        expect(f.beat, `${p.id} ${hand} ${bar}`).toBeCloseTo(at)
        at += f.duration
      }
      expect(at, p.id).toBeCloseTo(p.beatsPerBar)
      for (const g of beamGroups(figures, p.beatsPerBar)) expect(g.every((f) => f.value >= 8 && f.notes.length > 0)).toBe(true)
    }
  })

  it('sounds each hand as written, after the count-in', () => {
    const p = findPattern('piano|two-one', [])!
    const { events, lead } = patternPass(p, 60, true)
    const heard = events.filter((e) => 'midi' in e)
    expect(heard.length).toBe(p.piano!.notes.length)
    expect(heard.filter((e) => e.beat === lead).map((e) => [e.midi, e.part])).toEqual([[48, 'left'], [60, undefined]])
  })
})

describe('piano fingering', () => {
  const spec = { hands: 'both', octaves: 2, motion: 'parallel', perBeat: 2 } as const
  const first = (root: string, scale: string, hand: Hand) => scaleFingers(root, scale, hand, 1).join('')
  it('is the usual one for well-known scales', () => {
    expect([first('C', 'ionian', 'R'), first('C', 'ionian', 'L')]).toEqual(['12312345', '54321321'])
    expect([first('F', 'ionian', 'R'), first('B', 'ionian', 'L')]).toEqual(['12341234', '43214321'])
    expect([first('Bb', 'ionian', 'R'), first('Eb', 'ionian', 'R'), first('F#', 'ionian', 'L')]).toEqual(['21231234', '31234123', '43213214'])
    expect(scaleFingers('C', 'ionian', 'R', 2).join('')).toBe('123123412312345')
  })

  it('never puts the thumb on a black key of a scale, and always turns over the thumb', () => {
    for (const root of COMMON_ROOTS) for (const scale of PIANO_SCALES) for (const hand of ['R', 'L'] as const) {
      const name = rootName(root, isMinor(scale))
      const keys = spell(parseNote(name), scaleOf(scale).degrees)
      const fingers = scaleFingers(name, scale, hand, 2)
      const at = `${name} ${scale} ${hand} ${fingers.join('')}`
      fingers.forEach((f, i) => { if (f === 1) expect(isBlack(keys[i % 7]!), at).toBe(false) })
      // Going outwards the next finger follows, or the thumb passes under. Inwards it is the reverse.
      const outwards = hand === 'R' ? fingers : [...fingers].reverse()
      outwards.slice(1).forEach((f, i) => { if (f !== 1) expect(f, at).toBe(outwards[i]! + 1) })
    }
  })

  it('keeps the thumb on white keys in arpeggios that have one', () => {
    for (const root of COMMON_ROOTS) for (const minor of [false, true]) for (const hand of ['R', 'L'] as const) {
      const note = parseNote(rootName(root, minor))
      const keys = spell(note, minor ? ['1', 'b3', '5'] : ['1', '3', '5'])
      const fingers = arpeggioFingers(note, minor, hand)
      expect(fingers).toHaveLength(7)
      if (keys.every(isBlack)) continue
      fingers.forEach((f, i) => { if (f === 1) expect(isBlack(keys[i % 3]!), `${root} ${minor} ${hand}`).toBe(false) })
    }
  })

  it('starts contrary motion on the same key', () => {
    const { notes } = pianoScalePattern({ ...spec, root: 'C', scale: 'ionian', octaves: 1, motion: 'contrary' }).piano!
    expect(notes.filter((n) => n.beat === 0).map((n) => [noteName(n.note), n.finger])).toEqual([['C4', 1], ['C4', 1]])
    expect(notes.filter((n) => n.beat === 0.5).map((n) => noteName(n.note))).toEqual(['B3', 'D4'])
  })
})

describe('piano notation', () => {
  it('marks only what the key signature does not say, once in each bar', () => {
    const p = pianoScalePattern({ root: 'A', scale: 'harmonicMinor', hands: 'R', octaves: 1, motion: 'parallel', perBeat: 2 })
    expect(p.piano!.fifths).toBe(0)
    const marked = Array.from({ length: p.bars }, (_, b) => engraveHand(p.piano!, 'R', b, 4).flatMap((f) => f.notes.map((n) => n.accidental)).filter((a) => a !== undefined))
    expect(marked).toEqual([[1], [1]])
    const natural = pianoPattern('x', 'X', parseHand('R', '4: Bb4.1 B4.2 B4.3 Bb4.4').notes, { fifths: -2 })
    expect(engraveHand(natural.piano!, 'R', 0, 4).map((f) => f.notes[0]!.accidental)).toEqual([undefined, 0, undefined, -1])
  })

  it('has the usual key signatures', () => {
    const fifths = (root: string, scale: string) => pianoScalePattern({ root, scale, hands: 'R', octaves: 1, motion: 'parallel', perBeat: 2 }).piano!.fifths
    expect([fifths('D', 'ionian'), fifths('Eb', 'ionian'), fifths('F#', 'ionian'), fifths('E', 'aeolian'), fifths('Ab', 'aeolian')]).toEqual([2, -3, 6, 1, 5])
    expect(signature(-2)).toEqual([6, 2])
    for (const p of all) expect(Math.abs(p.piano!.fifths), p.id).toBeLessThanOrEqual(7)
  })

  it('beams four eighths in half a bar, and beats with sixteenths by themselves', () => {
    const groups = (text: string) => {
      const { notes } = parseHand('R', text)
      return beamGroups(engraveHand({ fifths: 0, notes }, 'R', 0, 4), 4).map((g) => g.length)
    }
    expect(groups('8: C4.1 D4.2 E4.3 F4.4 G4.5 F4.4 E4.3 D4.2')).toEqual([4, 4])
    expect(groups('8: C4.1 D4.2 16: E4.3 F4.4 E4.3 F4.4 2: G4.5')).toEqual([2, 4])
    expect(groups('8: - D4.2 4: E4.3 8: C4.1 D4.2 4: E4.3')).toEqual([2])
  })

  it('moves a note aside when the one next to it is in the same chord', () => {
    expect(shifted([10, 9, 7], true)).toEqual([false, true, false])
    expect(shifted([3, 2, 0], false)).toEqual([true, false, false])
    expect(shifted([4, 2, 0], true)).toEqual([false, false, false])
  })

  it('refuses mistakes in written exercises', () => {
    expect(() => parseHand('R', '4: C4.1 | D4.2')).toThrow('bar')
    expect(() => parseHand('R', 'C4')).toThrow('finger')
    expect(() => parseHand('R', '5: C4.1')).toThrow('length')
  })
})

describe('piano keys', () => {
  it('show the first notes before the start, and then what is held', () => {
    const { piano } = findPattern('piano|canon', [])!
    const names = (beat: number) => heldAt(piano!, beat).map((n) => noteName(n.note))
    expect(names(-1)).toEqual(['C4', 'C3'])
    expect(names(0)).toEqual(['C4'])
    expect(names(4.5).sort()).toEqual(['C3', 'F4'])
  })
})

describe('piano sessions', () => {
  it('share ear training and theory, without anything about necks', () => {
    expect(quizModules('piano').map((m) => m.id)).toEqual(['ear', 'theory'])
    const activities = buildActivities({ instrument: 'piano', attempts: new Map(), ratings: [], plays: [], media: [], custom: [], speeds: new Map(), sessions: [] }, () => 0.4)
    expect(activities.filter((a) => a.module === 'technique').every((a) => a.itemId.startsWith('piano|'))).toBe(true)
    expect(activities.some((a) => a.itemId.startsWith('piano|scale|'))).toBe(true)
    for (const t of withStarters([], 'piano')) for (const b of t.blocks) {
      if (b.source.type === 'modules') for (const m of b.source.modules) expect(modulesFor('piano').map((x) => x.id)).toContain(m)
    }
  })

  it('has ids that hold every choice', () => {
    expect(pianoScaleId({ root: 'Db', scale: 'aeolian', hands: 'L', octaves: 2, motion: 'contrary', perBeat: 3 })).toBe('piano|scale|C#|aeolian|L|2|parallel|3')
    expect(new Set(chords.map(pianoChordId)).size).toBe(chords.length)
    expect(CHORD_FORMS).toHaveLength(3)
    expect(isMinorChord('dim')).toBe(true)
  })
})
