import * as alphaTab from '@coderline/alphatab'
import { describe, expect, it } from 'vitest'
import { INSTRUMENTS, playedOn } from '../../src/core/instrument'
import { findExercise } from '../../src/core/quiz/modules'
import { BEATS, DRUM_RHYTHM_EXERCISES, RHYTHM_EXERCISES } from '../../src/core/quiz/rhythm'
import { modulesFor, partsOf } from '../../src/core/session/activities'
import { withStarters } from '../../src/core/session/template'
import { customToPattern, emptyPattern } from '../../src/core/technique/customPattern'
import { DRUM_EXERCISES } from '../../src/core/technique/drumExercises'
import { DrumJudge } from '../../src/core/technique/drumJudge'
import { DRUM_KINDS, forKit, HIGHEST_LINE, lineName, LOWEST_LINE, placeOf, sameLooking, setPlace, USUAL_KEY, type DrumKey } from '../../src/core/technique/drumKey'
import { drumPart, engrave, tupletOf } from '../../src/core/technique/drums'
import { findPattern, sectionOf } from '../../src/core/technique/library'
import { patternPass } from '../../src/core/technique/patterns'
import { barWidth, openings } from '../../src/modules/technique/DrumStaff'
import { applyDrumKey, bestTrack } from '../../src/modules/library/tabFile'

const all = DRUM_EXERCISES.flatMap((g) => g.patterns)
const written = (steps: string) => {
  const figures = engrave(drumPart([[steps.length, { SD: steps }]]), 0)
  return figures.map((f) => `${f.hits.length ? '' : 'r'}${f.value}${f.dotted ? '.' : ''}`).join(' ') + (tupletOf(figures, steps.length) ? ` (${tupletOf(figures, steps.length)})` : '')
}

describe('writing drums', () => {
  it.each([
    ['x', '4'], ['.', 'r4'], ['xx', '8 8'], ['.x', 'r8 8'], ['x.xx', '8 16 16'], ['xxx.', '16 16 8'], ['xx.x', '16 8 16'], ['x..x', '8. 16'], ['xx..', '16 8.'],
    ['...x', 'r8. 16'], ['.x.x', 'r16 8 16'], ['x.x.', '8 8'], ['x...', '4'], ['xxx', '8 8 8 (3)'], ['x.x', '4 8 (3)'], ['xx.', '8 4 (3)'], ['.xx', 'r8 8 8 (3)'],
    ['x.x.x.', '8 8 8 (3)'], ['xxxxxx', '16 16 16 16 16 16 (6)'], ['x.xxx.', '8 16 16 8 (6)'], ['xxxxx...', '32 32 32 32 8'], ['x.......', '4'],
  ])('%s as %s', (steps, expected) => expect(written(steps)).toBe(expected))
  it('can write every beat of every exercise, without losing time', () => {
    for (const p of all) for (let beat = 0; beat < p.bars * p.beatsPerBar; beat++) {
      const figures = engrave(p.drums!, beat)
      expect(figures[0]!.step, p.name).toBe(0)
      expect(figures.flatMap((f) => f.hits).length, p.name).toBe(p.drums!.hits.filter((h) => Math.floor(h.beat + 1e-9) === beat).length)
    }
  })
})

describe('lines of music', () => {
  const { drums, bars, beatsPerBar } = all.find((p) => p.id === 'drums|crash-four')!
  const at = (width: number) => openings(bars, width, (opening) => barWidth(drums!, beatsPerBar, opening))
  it('have the time signature once, and a clef at the start of each line only', () => {
    expect(at(5000)).toEqual(['time', 'none', 'none', 'none'])
    expect(at(0)).toEqual(['time', 'clef', 'clef', 'clef'])
    expect(at(barWidth(drums!, 4, 'time') + barWidth(drums!, 4, 'none'))).toEqual(['time', 'none', 'clef', 'none'])
  })
  it('write 6/8 without triplets', () => {
    const part = all.find((p) => p.id === 'drums|six-eight')!.drums!
    expect(part.compound).toBe(true)
    expect(engrave(part, 0).map((f) => f.value)).toEqual([8, 8, 8])
    expect(engrave({ ...part, hits: [] }, 0)).toEqual([{ step: 0, value: 4, dotted: true, hits: [] }])
  })
})

describe('drum exercises', () => {
  it('have ids of their own that are found again, and full bars', () => {
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
    for (const p of all) {
      expect(findPattern(p.id, [])).toBe(p)
      expect(playedOn(p.id)).toBe('drums')
      expect(partsOf('technique', 'drums').map((s) => s.title)).toContain(sectionOf(p.id))
      expect(p.drums!.perBeat).toHaveLength(p.bars * p.beatsPerBar)
    }
  })
  it('never ask a hand or a drum for two things at once', () => {
    for (const p of all) {
      const at = new Map<string, number>()
      for (const h of p.drums!.hits) {
        const key = `${h.beat}/${h.drum}`
        at.set(key, (at.get(key) ?? 0) + 1)
        // Two hands and two feet
        const hands = p.drums!.hits.filter((o) => o.beat === h.beat && o.drum !== 'kick' && o.drum !== 'pedal')
        expect(hands.length, `${p.name} at ${h.beat}`).toBeLessThanOrEqual(2)
      }
      expect(Math.max(...at.values()), p.name).toBe(1)
    }
  })
  it('sound where they are written, with flams just before', () => {
    const flams = all.find((p) => p.id === 'drums|flam')!
    const { events, lead, beats } = patternPass(flams, 60, 1)
    const drums = events.filter((e) => 'drum' in e)
    expect(drums.every((e) => e.beat >= lead && e.beat < beats)).toBe(true)
    expect(drums.filter((e) => Number.isInteger(e.beat))).toHaveLength(4)
    expect(drums.map((e) => e.beat)).toContainEqual(expect.closeTo(lead + 0.965))
  })
  it('can be written by the user', () => {
    const own = { ...emptyPattern('drums'), id: 'a', name: 'Mine', stepsPerBeat: 4, cells: { 'snare/4': 'X', 'kick/0': 'x', 'hat/0': 'g' } }
    expect(customToPattern(own).drums!.hits).toEqual([
      { beat: 0, drum: 'hat', touch: 'ghost' }, { beat: 0, drum: 'kick', touch: 'normal' }, { beat: 1, drum: 'snare', touch: 'accent' }])
    expect(() => customToPattern({ ...own, cells: {} })).toThrow('at least one')
  })
})

describe('drum key', () => {
  it('starts without two drums that look the same', () => {
    expect(sameLooking({ ...USUAL_KEY, missing: [] })).toEqual([])
    const names = Array.from({ length: LOWEST_LINE - HIGHEST_LINE + 1 }, (_, i) => lineName(HIGHEST_LINE + i))
    expect(new Set(names).size).toBe(names.length)
    expect([0, 1, 8, -1, -2, -3, 9, 10].map(lineName)).toEqual([
      'Line 5', 'Space 4', 'Line 1', 'Just above the staff', 'Extra line 1 above', 'Above extra line 1 above', 'Just below the staff', 'Extra line 1 below'])
  })
  it('keeps only what was changed', () => {
    const moved = setPlace(USUAL_KEY, 'crash', { line: -1, head: 'x' })
    expect(placeOf(moved, 'crash')).toEqual({ line: -1, head: 'x' })
    expect(sameLooking(moved)).toEqual([['crash', 'hat']])
    expect(setPlace(moved, 'crash', { line: -2, head: 'x' })).toEqual(USUAL_KEY)
  })
  it('replaces drums that are not in the kit', () => {
    const small: DrumKey = { places: {}, missing: DRUM_KINDS.map((d) => d.id).filter((d) => !['snare', 'kick', 'hat'].includes(d)) }
    for (const p of all) {
      const { hits } = forKit(p.drums!, small)
      expect(hits.every((h) => ['snare', 'kick', 'hat'].includes(h.drum)), p.name).toBe(true)
      expect(new Set(hits.map((h) => `${h.beat}/${h.drum}`)).size).toBe(hits.length)
    }
    for (const p of all) expect(forKit(p.drums!, USUAL_KEY)).toEqual(p.drums)
  })
  it('moves drums in tab files, and leaves the others alone', () => {
    const read = () => alphaTab.importer.ScoreLoader.loadAlphaTex('\\track "Lead" \\instrument 27 . 5.3.1 | \\track "Kit" \\instrument percussion . :4 49 42 38 36')
    const places = (score: alphaTab.model.Score) => score.tracks[1]!.staves[0]!.bars[0]!.voices[0]!.beats.map((b) => {
      const n = b.notes[0]!
      const own = score.tracks[1]!.percussionArticulations[n.percussionArticulation]
      return [n.realValue, own?.staffLine, own?.noteHeadDefault]
    })
    const plain = read()
    expect(bestTrack(plain, 'drums')).toBe(1)
    const before = places(plain)
    applyDrumKey(alphaTab, plain, USUAL_KEY)
    expect(places(plain)).toEqual(before)
    applyDrumKey(alphaTab, plain, setPlace(USUAL_KEY, 'crash', { line: -4, head: 'diamond' }))
    const after = places(plain)
    expect(after[0]).toEqual([49, -4, alphaTab.model.MusicFontSymbol.NoteheadDiamondBlack])
    expect(after.slice(1)).toEqual(before.slice(1))
  })
})

describe('checking the timing', () => {
  const part = drumPart([[2, { HH: 'xxxxxxxx', SD: '..x...x.' }]])
  it('knows early, late, missed and extra strokes', () => {
    const judge = new DrumJudge(part, 4)
    expect(judge.strike(1, 0.02, 'hat', 60)).toBe(20)
    expect(judge.strike(1, 0.47, 'hat', 60)).toBe(-30)
    expect(judge.strike(1, 1, 'snare', 60)).toBe(0)
    expect(judge.strike(1, 1.02, 'snare', 60)).toBe('extra')
    expect(judge.strike(1, 2, 'kick', 60)).toBe('extra')
    expect(judge.score(1)).toMatchObject({ hit: 3, total: 10, extra: 2 })
    expect(judge.score(1).average).toBeCloseTo(-10 / 3)
  })
  it('counts strokes around the repeat for the right time through', () => {
    const judge = new DrumJudge(part, 4)
    expect(judge.strike(1, 3.95, 'hat', 60)).toBe(-50)
    expect(judge.score(1).hit).toBe(0)
    expect(judge.score(2).hit).toBe(1)
    expect(judge.strike(2, 0.01, 'hat', 60)).toBe('extra')
    const late = new DrumJudge(drumPart([[4, { SD: '...............x' }]]), 4)
    // At 240 BPM a sixteenth lasts 62 ms, so 70 ms late is already the next time through.
    expect(late.strike(2, 0.03, 'snare', 240)).toBe(70)
    expect(late.score(1).hit).toBe(1)
  })
  it('says nothing during a count-in, and accepts both strokes of a flam', () => {
    const judge = new DrumJudge(drumPart([[1, { SD: 'ffff' }]]), 4)
    expect(judge.strike(1, -2, 'snare', 60)).toBeNull()
    expect(judge.strike(1, 0.965, 'snare', 60)).toBe(-35)
    expect(judge.strike(1, 1.005, 'snare', 60)).toBe(5)
    expect(judge.score(1)).toMatchObject({ hit: 1, extra: 0, average: 5 })
  })
})

describe('rhythm quizzes', () => {
  it('always have one right answer among different rhythms', () => {
    for (const e of [...DRUM_RHYTHM_EXERCISES, ...RHYTHM_EXERCISES]) {
      expect(findExercise(e.id)).toBe(e)
      for (const preset of [...e.presets.map((p) => p.items), ['x', '.']]) for (let i = 0; i < 60; i++) {
        const q = e.generate({ ...e.defaults, items: preset }, Math.random)
        expect(q.options.filter((o) => o.id === q.answers[0])).toHaveLength(1)
        expect(new Set(q.options.map((o) => o.label)).size).toBe(q.options.length)
        const heard = q.sounds!.filter((s) => ('drum' in s) || ('midi' in s)).map((s) => s.beat - 4)
        const shown = q.options.find((o) => o.id === q.answers[0])!.rhythm ?? undefined
        if (shown) expect(heard).toEqual(shown.hits.map((h) => expect.closeTo(h.beat)))
      }
    }
    expect(new Set(BEATS.map((b) => b.id)).size).toBe(BEATS.length)
  })
  it('use the snare on drums and notes as long as written elsewhere, with results of their own', () => {
    const heard = (e: (typeof RHYTHM_EXERCISES)[number], id: string) => {
      const q = e.generate({ ...e.defaults, items: [id, id === 'x' ? 'xx' : 'x'] }, () => (id === 'x' || id === '.' ? 0 : 0.99))
      return { q, notes: q.sounds!.filter((s) => !('click' in s)).slice(0, 3) }
    }
    const [drums, notes] = [DRUM_RHYTHM_EXERCISES[1]!, RHYTHM_EXERCISES[1]!]
    expect(heard(drums, 'x..x').notes.every((s) => 'drum' in s && s.drum === 'snare')).toBe(true)
    const { q, notes: played } = heard(notes, 'x..x')
    expect(q.itemId).toBe('x..x')
    expect(played.map((s) => ('duration' in s ? s.duration / 0.9 : 0))).toEqual([0.75, 0.25, 0.75].map((n) => expect.closeTo(n)))
    const ids = [...DRUM_RHYTHM_EXERCISES, ...RHYTHM_EXERCISES].map((e) => e.id)
    expect(ids).toEqual(['rhythm-hear', 'rhythm-count', 'rhythm-notes-hear', 'rhythm-notes-count'])
  })
})

describe('drum sessions', () => {
  it('only offer what there is for drums, and leave those of guitar and bass as they were', () => {
    expect(INSTRUMENTS.map((i) => modulesFor(i.id).map((m) => m.id).join())).toEqual([
      'ear,fretboard,theory,rhythm,technique,song,lick,improv', 'ear,fretboard,theory,rhythm,technique,song,lick,improv', 'rhythm,technique,song,lick,improv', 'ear,reading,theory,rhythm,technique,song,lick,improv', 'ear,reading,theory,rhythm,technique,song,lick,improv'])
    for (const t of withStarters([], 'drums')) for (const b of t.blocks) {
      if (b.source.type === 'modules') for (const m of b.source.modules) expect(modulesFor('drums').map((x) => x.id)).toContain(m)
    }
    expect(withStarters([], 'guitar')[0]!.blocks[0]!.source).toEqual({ type: 'modules', modules: ['ear', 'fretboard', 'theory', 'rhythm'] })
  })
})
