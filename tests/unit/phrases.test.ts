import { describe, expect, it } from 'vitest'
import { judge } from '../../src/core/quiz/common'
import { findExercise, playedQuizzes } from '../../src/core/quiz/modules'
import { CALLS, GOT_IT, NOT_YET, patience, phraseResponse, phraseSounds } from '../../src/core/quiz/phrases'
import type { QuizSettings } from '../../src/core/quiz/types'
import { StringJudge } from '../../src/core/listen/stringJudge'
import { INSTRUMENTS } from '../../src/core/instrument'
import { buildActivities, moduleTitle, partOf, partsOf } from '../../src/core/session/activities'
import { practiceByDay } from '../../src/core/session/calendar'

const RANGE = { guitar: [45, 72], bass: [28, 48], piano: [57, 79], voice: [50, 64] } as const
const all = (on: keyof typeof RANGE, more: Partial<QuizSettings> = {}) => {
  const e = CALLS[on]
  return e.generate({ ...e.defaults, items: e.catalogue().map((o) => o.id), styles: e.styles.map((s) => s.id), ...(on === 'voice' && { range: RANGE.voice }), ...more })
}

describe('call and response', () => {
  it('is there for every instrument, as a part of Technique', () => {
    for (const { id } of INSTRUMENTS) {
      expect(playedQuizzes(id)).toContain(CALLS[id])
      expect(findExercise(`call-${id}`)).toBe(CALLS[id])
      const activities = buildActivities({ instrument: id, attempts: new Map(), ratings: [], plays: [], media: [], custom: [], speeds: new Map(), sessions: [] }, () => 0.4)
      const own = activities.filter((a) => a.module === 'calls')
      expect(own.map((a) => a.id)).toEqual([`calls/call-${id}`])
      expect(partsOf('technique', id).map((p) => p.id)).toContain(partOf(own[0]!))
    }
    expect(moduleTitle('calls')).toBe('Technique')
    const at = new Date(2026, 5, 1, 12).getTime()
    expect([...practiceByDay({ sessions: [], plays: [], answers: [{ module: 'calls', at, responseMs: 5000 }] }).values()]).toEqual([{ technique: 5 }])
  })

  it('makes phrases of the right length that are in range and in time', () => {
    for (const on of ['guitar', 'bass', 'piano', 'voice'] as const) for (const eighths of [false, true]) for (let i = 0; i < 200; i++) {
      const q = all(on, { eighths })
      const { notes, length } = q.phrase!
      expect(notes.length).toBe(Number(q.itemId.slice(1)))
      expect(notes[0]!.beat).toBe(0)
      expect(length % 4).toBe(0)
      notes.forEach((n, k) => {
        expect(n.midi).toBeGreaterThanOrEqual(RANGE[on][0]); expect(n.midi).toBeLessThanOrEqual(RANGE[on][1])
        expect(n.beat + n.duration).toBeLessThanOrEqual(notes[k + 1]?.beat ?? length)
        if (!eighths) expect(n.beat).toBe(k)
      })
    }
  })

  it('names the first note and the key only if wanted', () => {
    for (const [showFirst, showKey] of [[true, true], [true, false], [false, true], [false, false]] as const) {
      const { phrase, reveal } = all('guitar', { showFirst, showKey })
      expect(phrase!.firstNote).toBe(showFirst ? reveal.split(/[ ,]/)[0] : undefined)
      expect(phrase!.key).toBe(showKey ? reveal.split(', in ')[1]!.slice(0, -1) : undefined)
    }
  })

  it('says so if the settings leave nothing to play', () => {
    const { guitar, drums, voice } = CALLS
    expect(() => guitar.generate({ ...guitar.defaults, items: [] })).toThrow('at least one item')
    expect(() => guitar.generate({ ...guitar.defaults, styles: [] })).toThrow('at least one scale')
    expect(() => drums.generate({ ...drums.defaults, items: ['.'] })).toThrow('besides rests')
    expect(() => drums.generate({ ...drums.defaults, styles: [] })).toThrow('which drums')
    expect(() => voice.generate({ ...voice.defaults, range: [60, 63] })).toThrow('at least a fifth')
  })

  it('plays the phrase after a bar of clicks, and only clicks during the answer', () => {
    const { phrase } = all('piano')
    const first = phraseSounds(phrase!, 60, true)
    expect(first.turn).toBe(4 + phrase!.length)
    const notes = (events: typeof first.events) => events.filter((e) => !('click' in e)).map((e) => e.beat)
    expect(notes(first.events)).toEqual(phrase!.notes.map((n) => n.beat + 4))
    expect(notes(phraseSounds(phrase!, 60, false).events)).toEqual(phrase!.notes.map((n) => n.beat))
    expect(Math.max(...first.events.map((e) => e.beat))).toBe(first.turn + phrase!.length - 1)
  })

  it('makes drum phrases from the chosen beats and drums', () => {
    const { drums } = CALLS
    for (let i = 0; i < 100; i++) {
      const q = drums.generate({ ...drums.defaults, items: ['.', 'x', 'xxxx', 'xxx'], styles: ['toms'] })
      const { drums: part, pads } = q.phrase!
      expect(part!.hits.length).toBeGreaterThan(0)
      expect(part!.perBeat.length).toBe(4)
      for (const h of part!.hits) expect(pads).toContain(h.drum)
      expect(q.itemId).not.toBe('.')
    }
  })

  it('is right if every note is there and nothing else, in any octave', () => {
    const q = all('guitar', { eighths: true, tempo: 100 })
    const { notes, length } = q.phrase!
    const play = (change: (midi: number, i: number) => number | null, late = 0) => {
      const j = new StringJudge(notes, length, patience(notes, 100))
      notes.forEach((n, i) => { const midi = change(n.midi, i); if (midi !== null) j.hear(1, n.beat + late, { midi, picked: true }, 100) })
      const { total, hit, extra } = j.score(1)
      return judge(q, phraseResponse(total, hit, extra))
    }
    expect(play((m) => m)).toBe(true)
    expect(play((m) => m + 12)).toBe(true)
    expect(play((m) => m, 0.15)).toBe(true)
    expect(play((m, i) => (i === 1 ? m + 1 : m))).toBe(false)
    expect(play((m, i) => (i === 0 ? null : m))).toBe(false)
    expect([judge(q, [GOT_IT]), judge(q, [NOT_YET])]).toEqual([true, false])
  })

  it('is patient, but never so much that two notes could be mixed up', () => {
    expect(patience([{ beat: 0 }, { beat: 1 }], 60)).toBe(0.25)
    expect(patience([{ beat: 0 }, { beat: 0.5 }], 120)).toBeCloseTo(0.1125)
  })

  it('adds longer phrases until there are none, if wanted', () => {
    const { guitar } = CALLS
    let settings: QuizSettings = guitar.defaults
    const lengths: string[] = []
    for (let more = guitar.longer!(settings); more; more = guitar.longer!(settings)) { settings = more.settings; lengths.push(settings.items.at(-1)!) }
    expect(lengths).toEqual(['n4', 'n5', 'n6'])
    expect(guitar.longer!({ ...guitar.defaults, grow: false })).toBeUndefined()
  })
})
