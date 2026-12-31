import * as alphaTab from '@coderline/alphatab'
import { describe, expect, it } from 'vitest'
import { songHits, weakBars } from '../../src/core/listen/songNotes'
import { SongClock } from '../../src/core/listen/songClock'
import { StringJudge } from '../../src/core/listen/stringJudge'
import { USUAL_KEY } from '../../src/core/technique/drumKey'
import { DrumJudge } from '../../src/core/technique/drumJudge'
import { PianoJudge } from '../../src/core/technique/pianoJudge'
import { bestTrack, isTab, songPart } from '../../src/modules/library/tabFile'

const read = (tex: string) => alphaTab.importer.ScoreLoader.loadAlphaTex(tex)
const brief = (notes: readonly { beat: number; midi: number; muted?: boolean; bar?: number }[]) => notes.map((n) => [Math.round(n.beat * 1000), n.midi, n.bar, n.muted ? 'x' : ''].join(' ').trim())

describe('the notes of a tab file', () => {
  it('follow the tempo, and leave out chords, muted strings and other tracks', () => {
    const score = read('\\tempo 120 \\track "Bass" \\instrument 33 . 3.3.4 | r.1 \\track "G" \\instrument 27 . :4 0.6 (0.6 2.5) x.6 3.6 | \\tempo 60 :2 5.6 -.6')
    const { notes, length, secondsAt } = songPart(alphaTab, score, 1, null)
    expect(brief(notes)).toEqual(['0 40 1', '500 40 1 x', '500 47 1 x', '1000 40 1 x', '1500 43 1', '2000 45 2'])
    expect(length).toBeCloseTo(6)
    expect(secondsAt(960)).toBeCloseTo(0.5)
  })
  it('begin at the chosen bars, and are played again in repeats', () => {
    const score = read('\\tempo 120 . :1 0.6 | \\ro 1.6 | \\rc 2 2.6 | 3.6')
    expect(brief(songPart(alphaTab, score, 0, null).notes).map((n) => n.split(' ')[1])).toEqual(['40', '41', '42', '41', '42', '43'])
    const part = songPart(alphaTab, score, 0, { from: 2, to: 3 })
    expect(brief(part.notes)).toEqual(['0 41 2', '2000 42 3'])
    expect(part.length).toBeCloseTo(4)
  })
})

describe('the notes of a song for drums and piano', () => {
  const near = (n: number) => expect.closeTo(n, 2) as number
  it('are all drums that are hit, on the kit that is there', () => {
    const score = read('\\tempo 120 \\track "Kit" \\instrument percussion . :4 (49 36) 42 (57 36) 54 | :2 38 52')
    const part = songPart(alphaTab, score, 0, null)
    expect(part.isDrums).toBe(true)
    // There is no second crash and no china in the usual kit, and a tambourine is no drum.
    const hits = songHits(part.all, USUAL_KEY)
    expect(hits.map((h) => [h.beat, h.drum, h.bar])).toEqual([[0, 'crash', 1], [0, 'kick', 1], [0.5, 'hat', 1], [1, 'crash', 1], [1, 'kick', 1], [2, 'snare', 2], [3, 'crash', 2]]
      .map(([beat, ...rest]) => [near(beat as number), ...rest]))
    const judge = new DrumJudge({ perBeat: [], hits }, part.length)
    for (const [at, drum] of [[0.02, 'crash'], [0.01, 'kick'], [0.5, 'hat'], [1, 'kick']] as const) judge.strike(1, at, drum, 60)
    expect(judge.strike(1, 1.5, 'snare', 60)).toBe('extra')
    expect(judge.score(1)).toMatchObject({ hit: 4, total: 7, extra: 1 })
    expect(weakBars(hits, (pass) => judge.played(pass).map((p) => p.hit as (typeof hits)[number]), [1]).map((b) => [b.bar, b.missed, b.of])).toEqual([[2, 2, 2]])
  })
  it('take the soft note of a flam together with the main one', () => {
    const note = (beat: number, midi: number) => ({ beat, midi, bar: 1 })
    expect(songHits([note(0.98, 38), note(1, 38), note(1.1, 38)], USUAL_KEY)).toMatchObject([{ beat: 1, grace: 1 }, { beat: 1.1 }])
  })
  it('are whole chords for piano, and tell the hands apart', () => {
    const score = read('\\tempo 60 \\track "Piano" \\staff {score} \\instrument 0 . (C4 E4 G4).2 (C4 F4 A4).2 | r.1 \\staff {score} C3.1 | C3.1')
    const part = songPart(alphaTab, score, 0, null)
    expect(part.all.map((n) => [n.beat, n.midi, n.bar, n.hand].join(' ')).sort()).toEqual(
      ['0 48 1 L', '0 60 1 R', '0 64 1 R', '0 67 1 R', '2 60 1 R', '2 65 1 R', '2 69 1 R', '4 48 2 L'])
    const judge = new PianoJudge(part.all.map((n) => ({ hand: 'R' as const, ...n })), part.length, 'R')
    for (const key of [60, 64, 67]) expect(judge.press(1, 0.03, key, 60)).toBe(30)
    expect(judge.press(1, 0, 48, 60)).toBeNull()
    expect(judge.press(1, 2, 61, 60)).toBe('extra')
    expect(judge.score(1)).toMatchObject({ hit: 3, total: 6, extra: 1 })
    expect(judge.weakBars([1])).toEqual([{ bar: 1, missed: 3, of: 6 }])
  })
})

it('finds drums and piano in a Guitar Pro file, where both have strings', () => {
  const score = read('\\track "Kit" \\instrument percussion . 42 38 | \\track "Lead" \\instrument 27 . 5.3 | \\track "Keys" \\staff {score} \\instrument 0 . (C4 E4).1 | \\staff {score} C3.1')
  const saved = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new alphaTab.exporter.Gp7Exporter().export(score, null))
  expect(saved.tracks.map((t) => t.staves[0]!.isStringed)).toEqual([true, true, true])
  expect(saved.tracks.map((t) => isTab(t.staves[0]!))).toEqual([false, true, true])
  expect((['drums', 'guitar', 'piano'] as const).map((i) => bestTrack(saved, i))).toEqual([0, 1, 2])
})

describe('where a song was at any moment', () => {
  /** Plays from one position to another in steps of 10 ms, each reported up to 30 ms too late. Returns the time at the end. */
  const play = (clock: SongClock, start: number, from: number, to: number, speed = 1) => {
    let now = start
    for (let k = 0; from + (k / 100) * speed <= to; k++) clock.update((now = start + k * 10) + (k % 4) * 10, from + (k / 100) * speed, speed)
    return now
  }
  it('is known in spite of late reports, a count-in and another speed', () => {
    const clock = new SongClock()
    for (let k = 0; k < 100; k++) clock.update(1000 + k * 20, 0, 0.5)
    play(clock, 5000, 0, 2, 0.5)
    expect(clock.at(6000)!.position).toBeCloseTo(0.5, 2)
    expect(clock.at(4950)!.position).toBeCloseTo(-0.025, 2)
    expect(clock.at(3000)).toBeNull()
    expect(clock.wholePass).toBe(1)
  })
  it('counts repeats and remembers the one before', () => {
    const clock = new SongClock()
    play(clock, 1000, 0, 2)
    play(clock, 3000, 0, 2)
    expect(clock.at(2500)).toMatchObject({ pass: 1 })
    expect(clock.at(3500)).toMatchObject({ pass: 2 })
    expect(clock.at(3500)!.position).toBeCloseTo(0.5, 2)
    expect(clock.wholePass).toBe(2)
  })
  it('stays in the same time through after a pause, but not after a jump', () => {
    const clock = new SongClock()
    clock.stop(play(clock, 1000, 0, 1))
    expect(clock.at(2500)).toBeNull()
    play(clock, 4000, 1, 2)
    expect(clock.at(4500)).toMatchObject({ pass: 1 })
    expect(clock.at(4500)!.position).toBeCloseTo(1.5, 2)
    expect(clock.wholePass).toBe(1)
    play(clock, 5010, 8, 9)
    expect(clock.wholePass).toBeNull()
  })
})

it('names the bars where notes were missed, the worst first', () => {
  const notes = [1, 1, 2, 2, 3, 3].map((bar, i) => ({ beat: i, midi: 60 + i, bar }))
  const judge = new StringJudge(notes, 6)
  for (const [at, midi] of [[0, 60], [1, 61], [2, 62]] as const) judge.hear(1, at, { midi, picked: true }, 60)
  expect(judge.weakBars([1])).toEqual([{ bar: 3, missed: 2, of: 2 }, { bar: 2, missed: 1, of: 2 }])
})
