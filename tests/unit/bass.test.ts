import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { renderNote } from '../../src/audio/tones'
import { playedOn, resultId, songIdOf } from '../../src/core/instrument'
import { isFor, setFor, trackOf, visibleRows, withTrack, type MediaItem } from '../../src/core/library/media'
import { findExercise, MODULES, quizModules } from '../../src/core/quiz/modules'
import { judge } from '../../src/core/quiz/common'
import { buildActivities, partOf, partsOf, SESSION_MODULES, type ActivityData } from '../../src/core/session/activities'
import { buildPlan } from '../../src/core/session/plan'
import { withStarters } from '../../src/core/session/template'
import { BASS_EXERCISES, bassLine } from '../../src/core/technique/bass'
import { customToPattern, emptyPattern } from '../../src/core/technique/customPattern'
import { TECHNIQUE_EXERCISES } from '../../src/core/technique/exercises'
import { findPattern, sectionOf, sectionsFor } from '../../src/core/technique/library'
import { patternPass } from '../../src/core/technique/patterns'
import {
  hasSevenNotes, parseScalePatternId, positionNames, scalePattern, scalePatternId, scaleShape, SEQUENCES, SYSTEMS, type ScaleSpec,
} from '../../src/core/technique/scalePatterns'
import { BASS, GUITAR, parsePosition, pitchAt } from '../../src/core/theory/fretboard'
import { COMMON_ROOTS, parseDegree, parseNote, toMidi } from '../../src/core/theory/notes'
import { SCALES } from '../../src/core/theory/scales'
import { detectPitch } from '../../src/core/tuner/pitch'
import { lowestHz, targetsOf, tuningsFor } from '../../src/core/tuner/tunings'
import { TrainerDb } from '../../src/data/db'
import { Repository } from '../../src/data/repository'

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const spec: ScaleSpec = {
  system: 'caged', position: 0, root: 'C', scale: 'ionian', sequence: 'straight', perBeat: 2, articulation: 'picked', start: 'lowest', instrument: 'bass',
}
const patterns = BASS_EXERCISES.flatMap((g) => g.patterns)

describe('bass scales', () => {
  it('are the guitar shapes on the four thick strings', () => {
    for (const { id: system } of SYSTEMS) positionNames(system, 'ionian').forEach((_, position) => {
      const shape = scaleShape({ ...spec, system, position })
      const guitar = scaleShape({ system, position, root: 'C', scale: 'ionian' }).filter((p) => p.string >= 3)
        .map((p) => ({ ...p, string: p.string - 2 }))
      // The highest string reaches one fret further, because no B string follows.
      expect(shape.filter((p) => guitar.some((g) => g.string === p.string && g.fret === p.fret))).toEqual(guitar)
      expect(shape.length - guitar.length).toBeLessThanOrEqual(1)
    })
  })
  it('hold every note in order, on the neck, for every choice', () => {
    for (const { id: system } of SYSTEMS) for (const scale of SCALES) {
      if (system !== 'caged' && !hasSevenNotes(scale.id)) continue
      const degrees = scale.degrees.map((d) => parseDegree(d).semitones)
      for (const root of COMMON_ROOTS) positionNames(system, scale.id).forEach((_, position) => {
        const shape = scaleShape({ system, position, root, scale: scale.id, instrument: 'bass' })
        const midi = shape.map((p) => pitchAt(p, BASS))
        const pitches = new Set(degrees.map((d) => (toMidi(parseNote(root)) + d) % 12))
        expect(midi).toEqual(Array.from({ length: midi.at(-1)! - midi[0]! + 1 }, (_, i) => midi[0]! + i).filter((m) => pitches.has(m % 12)))
        expect(shape.every((p) => p.fret >= 0 && p.fret <= 24)).toBe(true)
      })
    }
  })
  it('have ids of their own, which lead back to them', () => {
    for (const { id: sequence } of SEQUENCES) for (const articulation of ['picked', 'legato'] as const) {
      const one = { ...spec, sequence, articulation }
      const id = scalePatternId(one)
      expect(id).toBe(`bass|${scalePatternId({ ...one, instrument: undefined } as unknown as ScaleSpec)}`)
      expect(parseScalePatternId(id)).toEqual(one)
      expect(findPattern(id, [])).toEqual(scalePattern(one))
      expect(sectionOf(id)).toBe('scales')
    }
  })
  it('are plucked with two fingers in turn', () => {
    const { notes } = scalePattern(spec)
    expect(notes.slice(0, 4).map((n) => n.finger)).toEqual(['i', 'm', 'i', 'm'])
    expect(notes.some((n) => n.stroke)).toBe(false)
  })
})

describe('bass exercises', () => {
  it('fit the neck and whole bars, and are found again by id', () => {
    expect(new Set(patterns.map((p) => p.id)).size).toBe(patterns.length)
    for (const p of patterns) {
      expect(findPattern(p.id, []), p.name).toEqual(p)
      expect(playedOn(p.id)).toBe('bass')
      for (const n of p.notes) {
        expect(BASS.strings).toContain(n.string)
        expect(n.beat + n.duration, p.name).toBeLessThanOrEqual(p.bars * p.beatsPerBar + 1e-9)
        const next = p.notes.find((o) => o.string === n.string && o.beat > n.beat)
        if (next) expect(n.beat + n.duration, p.name).toBeLessThanOrEqual(next.beat + 1e-9)
      }
    }
  })
  it('slur up for a hammer-on and down for a pull-off, on the same string', () => {
    for (const p of patterns) p.notes.forEach((n, i) => {
      if (!n.slur) return
      const before = p.notes[i - 1]!
      expect(before.string, p.name).toBe(n.string)
      expect(Math.sign(n.fret - before.fret), p.name).toBe(n.slur === 'h' ? 1 : -1)
    })
  })
  const TONES: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], maj7: [0, 4, 7, 11], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10] }
  const chordAt = (p: (typeof patterns)[number], beat: number) => {
    const [, root, type] = /^([A-G]b?)(.*)$/.exec(p.chords!.findLast((c) => c.beat <= beat)!.name)!
    return TONES[type!]!.map((t) => (toMidi(parseNote(`${root}2`)) + t) % 12)
  }
  it('play the chords that they name', () => {
    for (const p of patterns.filter((x) => x.chords)) for (const n of p.notes) {
      const pitch = pitchAt(n, BASS) % 12
      const chord = chordAt(p, n.beat)
      if (sectionOf(p.id) === 'Arpeggios' && n.beat < p.bars * 4 - 1) expect(chord, `${p.name} at ${n.beat}`).toContain(pitch)
      // Whatever happens in between, each bar begins on a note of its chord.
      if (n.beat % 4 === 0) expect(chord, `${p.name} at ${n.beat}`).toContain(pitch)
    }
  })
  it('sound an octave below the same frets on a guitar', () => {
    const line = bassLine('x', 'X', 'E0 A0 D0 G0', { perBeat: 1 })
    expect(patternPass(line, 60, false).events.flatMap((e) => ('midi' in e ? [e.midi] : []))).toEqual([28, 33, 38, 43])
    expect([6, 5, 4, 3].map((string) => pitchAt({ string, fret: 0 }, GUITAR))).toEqual([40, 45, 50, 55])
  })
  it('says what is wrong with a line', () => {
    expect(() => bassLine('x', 'X', 'E0 A0 D0')).toThrow('whole bars')
    expect(() => bassLine('x', 'X', 'E0 B0 D0 G0', { perBeat: 1 })).toThrow('"B0"')
  })
  it('can be the user’s own', () => {
    const mine = { ...emptyPattern('bass'), name: 'Mine', cells: { '4/0': '3', '1/2': '5' } }
    const pattern = customToPattern(mine)
    expect(pattern.neck).toBe(BASS)
    expect(pattern.notes.map((n) => n.finger)).toEqual(['i', 'm'])
    expect(customToPattern({ ...emptyPattern('guitar'), name: 'Mine', cells: { '6/0': '3' } }).neck).toBeUndefined()
  })
})

describe('bass quizzes', () => {
  const fretboard = quizModules('bass').find((m) => m.id === 'fretboard')!
  it('keep their results apart on the neck, but share the rest', () => {
    const guitar = new Set(MODULES.flatMap((m) => m.exercises.map((e) => e.id)))
    for (const m of quizModules('bass')) for (const e of m.exercises) {
      expect(guitar.has(e.id), e.id).toBe(m.id !== 'fretboard')
      expect(findExercise(e.id)).toBe(e)
    }
    expect(quizModules('bass').find((m) => m.id === 'theory')!.exercises.some((e) => e.id.includes('shape'))).toBe(false)
  })
  it('ask only for what is on four strings, and know the right answer', () => {
    const rng = seeded(7)
    for (const e of fretboard.exercises) for (let i = 0; i < 300; i++) {
      const q = e.generate(e.defaults, rng, [])
      expect(q.board!.strings).toEqual([4, 3, 2, 1])
      for (const id of [...q.board!.marks, ...(q.response === 'board' ? q.answers : [])]) expect(BASS.strings).toContain(parsePosition(id).string)
      expect(judge(q, [q.answers[0]!])).toBe(true)
    }
  })
  it('find a chord note at the right distance from the root', () => {
    const degree = fretboard.exercises.find((e) => e.id === 'bass-fret-degree')!
    const rng = seeded(3)
    for (let i = 0; i < 300; i++) {
      const q = degree.generate({ ...degree.defaults, items: ['b3', '5', 'b7', '8'] }, rng, [])
      const root = pitchAt(parsePosition(q.board!.marks[0]!), BASS)
      for (const id of q.answers) {
        expect(pitchAt(parsePosition(id), BASS) - root).toBe({ b3: 3, 5: 7, b7: 10, 8: 12 }[q.itemId])
        expect(q.recordAs!([id])).toBe(q.itemId)
      }
    }
  })
})

const song = (id: string, part: Partial<MediaItem> = {}): MediaItem => ({
  id, kind: 'song', title: id, artist: '', genre: '', tags: [], folder: '', bpm: null, source: { type: 'youtube', videoId: 'x' },
  start: null, end: null, createdAt: 0, updatedAt: 0, ...part,
})

describe('results', () => {
  it('of a song are filed for each instrument', () => {
    expect(resultId('guitar', 'abc')).toBe('abc')
    expect(resultId('bass', 'abc')).toBe('bass:abc')
    expect(['abc', 'bass:abc'].map(songIdOf)).toEqual(['abc', 'abc'])
  })
  it('do not mix in sessions', () => {
    const data: ActivityData = {
      attempts: new Map(), plays: [], custom: [{ ...emptyPattern('bass'), id: 'b', name: 'B', cells: { '4/0': '1' } }, { ...emptyPattern('guitar'), id: 'g', name: 'G', cells: { '6/0': '1' } }],
      speeds: new Map([['s', 100], ['bass:s', 50]]), sessions: [],
      media: [song('s', { instruments: ['guitar', 'bass'] }), song('old'), song('l', { kind: 'lick' }), song('m', { kind: 'lick', instruments: ['bass'] })],
      ratings: [
        { module: 'song', itemId: 's', tempo: 100, score: 10, at: 1 }, { module: 'song', itemId: 'bass:s', tempo: 50, score: 4, at: 2 },
        { module: 'technique', itemId: 'spider-1234', tempo: 60, score: 5, at: 3 }, { module: 'technique', itemId: patterns[0]!.id, tempo: 60, score: 5, at: 4 },
      ],
    }
    const guitar = buildActivities(data, seeded(1))
    const bass = buildActivities({ ...data, instrument: 'bass' }, seeded(1))
    const ids = (all: typeof bass, module: string) => all.filter((a) => a.module === module).map((a) => a.itemId)
    expect([ids(guitar, 'song'), ids(bass, 'song')]).toEqual([['s', 'old'], ['bass:s']])
    expect([ids(guitar, 'lick'), ids(bass, 'lick')]).toEqual([['l'], ['bass:m']])
    expect(guitar.find((a) => a.module === 'song')!.skillText).toBe('average score 10.0 lately')
    expect(bass.find((a) => a.module === 'song')!.skillText).toBe('average score 4.0 at 50% lately')
    expect(ids(guitar, 'technique').filter((id) => id.startsWith('bass|') || id === 'custom|b')).toEqual([])
    expect(ids(bass, 'technique').filter((id) => !id.startsWith('bass|'))).toEqual(['custom|b'])
    // Each kind of thing can be switched off.
    const parts = SESSION_MODULES.flatMap((m) => partsOf(m.id, 'bass').map((p) => p.id))
    for (const a of bass.filter((x) => !['song', 'lick', 'improv'].includes(x.module))) expect(parts, a.title).toContain(partOf(a))
    for (const starter of withStarters([], 'bass')) {
      const { steps } = buildPlan({ ...starter, blocks: starter.blocks.map((b) => ({ ...b, includeNew: true })) }, bass, 10, seeded(2))
      expect(steps.length).toBeGreaterThan(0)
    }
  })
  it('can be listed and sorted by instrument', () => {
    const items = [song('Both', { instruments: ['guitar', 'bass'] }), song('Low', { instruments: ['bass'] }), song('Old')]
    const rows = items.map((item) => ({ item, lastPlayed: null, speed: 100, score: null }))
    const view = { folder: '', search: '', tag: '', sort: 'title' as const, descending: false }
    const titles = (part: object) => visibleRows(rows, { ...view, ...part }).map((r) => r.item.title)
    expect(titles({})).toEqual(['Both', 'Low', 'Old'])
    expect(titles({ instrument: 'guitar' })).toEqual(['Both', 'Old'])
    expect(titles({ instrument: 'bass', search: 'o' })).toEqual(['Both', 'Low'])
    expect(titles({ sort: 'instrument' })).toEqual(['Both', 'Old', 'Low'])
    expect(titles({ sort: 'instrument', descending: true })).toEqual(['Low', 'Old', 'Both'])
  })
  it('always belong to some instrument', () => {
    const both = setFor(song('s'), 'bass', true)
    expect(both.instruments).toEqual(['guitar', 'bass'])
    const low = setFor(both, 'guitar', false)
    expect([isFor(low, 'guitar'), isFor(low, 'bass')]).toEqual([false, true])
    expect(setFor(low, 'bass', false)).toBe(low)
  })
  it('show another track of a tab', () => {
    const both = withTrack(withTrack(song('s'), 'guitar', 0), 'bass', 3)
    expect([trackOf(both, 'guitar'), trackOf(both, 'bass'), trackOf(song('s'), 'bass')]).toEqual([0, 3, undefined])
  })
  it('are kept apart in storage, with sessions of their own', async () => {
    const repo = new Repository(new TrainerDb('bass-test'))
    await repo.saveMedia(song('m', { kind: 'lick', instruments: ['bass'] }))
    const [first] = await repo.templates('bass')
    await repo.saveTemplate({ ...first!, name: 'Low' })
    expect((await repo.templates('bass'))[0]!.name).toBe('Low')
    expect((await repo.templates()).map((t) => t.name)).not.toContain('Low')
    expect((await repo.templates()).every((t) => t.id.startsWith('starter-'))).toBe(true)
    const take = { profileId: 'p', module: 'song', unit: '%' as const, at: 1, scores: {}, kept: true, shift: 0, seconds: 5, marks: [], itemId: 'bass:m', id: 't' }
    await repo.addTake(take as never, new Blob(['x']))
    await repo.deleteMedia('m')
    expect(await repo.takes('p', 'bass:m')).toEqual([])
  })
})

it('names every section once', () => {
  expect(new Set(sectionsFor('bass').map((s) => s.id)).size).toBe(sectionsFor('bass').length)
  expect(sectionsFor('guitar').map((s) => s.id)).toEqual(expect.arrayContaining(TECHNIQUE_EXERCISES.filter((g) => sectionOf(g.patterns[0]!.id) === g.title).map((g) => g.title)))
})

describe('tuning a bass', () => {
  it.each([44_100, 48_000])('hears every string of every tuning at %i Hz', (rate) => {
    for (const tuning of tuningsFor('bass')) for (const t of targetsOf(tuning)) {
      const sound = renderNote('bass', t.midi, rate, 1).slice(rate / 5, rate / 5 + 4096)
      const hz = detectPitch(sound, rate, lowestHz(targetsOf(tuning), 440))
      expect(hz, `${tuning.name} ${t.name}`).not.toBeNull()
      expect(Math.abs(1200 * Math.log2(hz! / (440 * 2 ** ((t.midi - 69) / 12)))), `${tuning.name} ${t.name}`).toBeLessThan(3)
    }
  })
})
