import { describe, expect, it } from 'vitest'
import * as texts from '../../src/core/help/text'
import { comparison, KINDS, topic, topicsOf, type TopicKind } from '../../src/core/help/topics'
import { MODULES } from '../../src/core/quiz/modules'
import { BASS, GUITAR, pitchAt } from '../../src/core/theory/fretboard'
import { intervalPlaces, INTERVALS } from '../../src/core/theory/intervals'
import { COMMON_ROOTS } from '../../src/core/theory/notes'

const kinds = Object.keys(KINDS) as TopicKind[]
const all = kinds.flatMap(topicsOf)

describe('explanations', () => {
  it('cover everything a quiz can ask about', () => {
    for (const e of MODULES.flatMap((m) => m.exercises)) {
      if (e.itemHelp) for (const { id } of e.catalogue()) expect(topic({ kind: e.itemHelp, id })?.text, `${e.id} ${id}`).toBeTruthy()
      if (e.styleHelp) for (const { id } of e.styles) expect(topic({ kind: e.styleHelp, id })?.text, `${e.id} ${id}`).toBeTruthy()
    }
  })
  it('have a text for each topic and no texts left over', () => {
    const written = [texts.INTERVAL_TEXT, texts.CHORD_TEXT, texts.SCALE_TEXT, texts.PROGRESSION_TEXT, texts.SHAPE_TEXT, texts.FINGERING_TEXT, texts.PICKING_TEXT]
    expect(written.flatMap((t) => Object.keys(t)).sort()).toEqual(all.map((t) => t.id).sort())
    for (const t of all) expect(t.text, t.id).toBeTruthy()
  })
  it('only compare with other topics that exist', () => {
    for (const t of all) {
      const list = comparison(t)
      expect(list.every(Boolean), t.id).toBe(true)
      expect(new Set(list.map((o) => o.id)).size, t.id).toBe(list.length)
    }
  })
  it('can be heard, within the range of a guitar', () => {
    for (const t of all.filter((x) => x.kind !== 'shape' && x.kind !== 'fingering')) {
      expect(t.events.length, t.id).toBeGreaterThan(1)
      for (const e of t.events) {
        expect(e.midi).toBeGreaterThanOrEqual(40)
        expect(e.midi).toBeLessThanOrEqual(88)
      }
    }
  })
  it('spell the examples correctly', () => {
    const notes = (kind: TopicKind, id: string) => topic({ kind, id })!.parts.map((p) => p.note).join(' ')
    expect(['maj7', '7', 'm7', 'mMaj7'].map((id) => notes('chord', id)))
      .toEqual(['C E G B', 'C E G Bb', 'C Eb G Bb', 'C Eb G B'])
    expect(notes('scale', 'dorian')).toBe('C D Eb F G A Bb')
    expect(notes('progression', 'I -> V -> vi -> IV')).toBe('C G Am F')
    expect(notes('progression', 'i -> bVII -> bVI -> V7')).toBe('Am G F E7')
    expect(notes('progression', 'iiø7 -> V7 -> i7')).toBe('Bm7b5 E7 Am7')
  })
  it('put intervals in the right place on the neck', () => {
    const where = (id: string) => /higher note is (.*?)\./.exec(topic({ kind: 'interval', id })!.text)![1]
    expect(where('m2')).toBe('1 fret higher on the same string')
    expect(where('M3')).toBe('on the next thinner string, 1 fret lower')
    expect(where('P4')).toBe('on the next thinner string, at the same fret')
    expect(where('P5')).toBe('on the next thinner string, 2 frets higher')
    expect(where('P8')).toBe('two strings over, 2 frets higher')
  })
  it('draw intervals one and two strings up, with a place of their own across the B string', () => {
    const places = (id: string, neck = GUITAR) => intervalPlaces(INTERVALS.find((i) => i.id === id)!.semitones, neck)
      .map((p) => `${p.over}:${p.shift} from ${p.from.join('')}`)
    expect(places('P5')).toEqual(['1:2 from 6542', '1:3 from 3', '2:-3 from 65', '2:-2 from 43'])
    expect(places('P8')).toEqual(['2:2 from 65', '2:3 from 43'])
    expect(places('m2')).toEqual(['0:1 from 654321', '1:-4 from 6542', '1:-3 from 3'])
    expect(places('P5', BASS)).toEqual(['1:2 from 432', '2:-3 from 43'])
    for (const neck of [GUITAR, BASS]) {
      for (const { semitones } of INTERVALS) {
        for (const { over, shift, from } of intervalPlaces(semitones, neck)) {
          for (const string of from) {
            expect(pitchAt({ string: string - over, fret: 9 + shift }, neck) - pitchAt({ string, fret: 9 }, neck)).toBe(semitones)
          }
        }
      }
    }
  })
  it('explain a chord on any root', () => {
    expect(topic({ kind: 'chord', id: 'm7' }, 'Eb')!.parts.map((p) => p.note)).toEqual(['Eb', 'Gb', 'Bb', 'Db'])
    for (const root of COMMON_ROOTS) {
      for (const c of topicsOf('chord')) {
        for (const t of comparison(topic(c, root)!, root)) {
          expect(t.example, t.id).toMatch(new RegExp(`^${root} `))
          expect(Math.max(...t.events.map((e) => e.midi))).toBeLessThanOrEqual(88)
        }
      }
    }
  })
  it('include your own progressions, but not single notes or nonsense', () => {
    expect(topic({ kind: 'progression', id: 'I -> iii -> IV' })?.parts.map((p) => p.note)).toEqual(['C', 'Em', 'F'])
    expect(topic({ kind: 'progression', id: 'nonsense' })).toBeUndefined()
    expect(topic({ kind: 'chord', id: 'wrongRoot' })).toBeUndefined()
  })
})
