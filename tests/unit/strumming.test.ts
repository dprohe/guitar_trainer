import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { renderMuted, renderPluck } from '../../src/audio/pluck'
import { findPattern } from '../../src/core/technique/library'
import { patternPass } from '../../src/core/technique/patterns'
import {
  barsOf, checkStrum, countName, findStrum, handGoes, nextStroke, parseStrumId, reshape, stepBeat, STRUMS_READY, strumId, strumPattern,
  toggleAccent, type StrumSpec,
} from '../../src/core/technique/strumming'
import { Repository } from '../../src/data/repository'
import { TrainerDb } from '../../src/data/db'

const spec = (part: Partial<StrumSpec> = {}): StrumSpec =>
  ({ steps: 'd.du.udu', beatsPerBar: 4, perBeat: 2, swing: false, chords: ['E:min:open'], barsEach: 1, ...part })
const strokes = (s: StrumSpec) => strumPattern(s).notes.filter((n) => n.stroke).map((n) => [n.beat, n.stroke])

describe('strumming', () => {
  it('comes with patterns that a steadily moving hand can play', () => {
    for (const s of STRUMS_READY) {
      checkStrum(s)
      ;[...s.steps].forEach((c, i) => { if ('duDU'.includes(c)) expect(c.toLowerCase(), `${s.name} ${i}`).toBe(handGoes(i, s.perBeat)) })
      expect(findStrum(STRUMS_READY, s)).toBe(s)
    }
  })
  it('plays downstrokes from the low strings and upstrokes on the high ones', () => {
    const p = strumPattern(spec())
    expect(strokes(spec())).toEqual([[0, 'down'], [1, 'down'], [1.5, 'up'], [2.5, 'up'], [3, 'down'], [3.5, 'up']])
    expect(p.notes.filter((n) => n.beat === 0).map((n) => n.string)).toEqual([6, 5, 4, 3, 2, 1])
    expect(p.notes.filter((n) => n.beat === 1.5).map((n) => n.string)).toEqual([1, 2, 3, 4])
    // The low strings ring on through the upstroke.
    expect(p.notes.find((n) => n.beat === 1 && n.string === 6)!.duration).toBe(2)
    expect(p.notes.find((n) => n.beat === 1 && n.string === 1)!.duration).toBe(0.5)
  })
  it('spreads a strum by the same time at every tempo', () => {
    const gap = (tempo: number) => {
      const beats = patternPass(strumPattern(spec()), tempo, false).events.filter((e) => 'midi' in e).slice(0, 2).map((e) => e.beat)
      return ((beats[1]! - beats[0]!) * 60) / tempo
    }
    expect(gap(60)).toBeCloseTo(0.006)
    expect(gap(200)).toBeCloseTo(0.006)
  })
  it('makes accents louder and lets mutes stop the chord', () => {
    const { notes } = strumPattern(spec({ steps: 'd.X.D.d.' }))
    const at = (beat: number) => notes.filter((n) => n.beat === beat)
    expect(at(2)[0]!.gain).toBeGreaterThan(at(0)[0]!.gain!)
    expect(at(1).every((n) => n.muted)).toBe(true)
    expect(at(0).every((n) => n.duration === 1)).toBe(true)
    expect(strumPattern(spec({ chords: [] })).notes.every((n) => n.muted)).toBe(true)
  })
  it('changes chords on time, and repeats until everything comes out even', () => {
    const two = strumPattern(spec({ chords: ['G:maj:open', 'D:maj:open'], barsEach: 2 }))
    expect(two.bars).toBe(4)
    expect(two.chords).toEqual([{ beat: 0, name: 'G' }, { beat: 8, name: 'D' }])
    for (const n of two.notes.filter((n) => n.beat < 8)) expect(n.beat + n.duration).toBeLessThanOrEqual(8)
    const long = reshape(spec(), { bars: 2 })
    expect(strumPattern({ ...long, chords: ['G:maj:open', 'D:maj:open', 'C:maj:open'], barsEach: 1 }).bars).toBe(6)
  })
  it('swings the second half of the beat', () => {
    const at = (perBeat: number, swing = true) => Array.from({ length: perBeat }, (_, i) => stepBeat(i, { ...spec(), perBeat, swing }))
    expect(at(2)).toEqual([0, 2 / 3])
    expect(at(4)).toEqual([0, 1 / 3, 1 / 2, 5 / 6])
    expect(at(3)).toEqual([0, 1 / 3, 2 / 3])
    expect(at(2, false)).toEqual([0, 0.5])
  })
  it('is found again by an id that only it has', () => {
    for (const s of STRUMS_READY) {
      const p = strumPattern({ ...s, chords: ['A:min:open'], barsEach: 1 })
      expect(findPattern(p.id, [])).toEqual(p)
    }
    expect(strumId(spec({ barsEach: 2 }))).toBe(strumId(spec()))
    expect(strumPattern(spec()).name).toBe('Folk strum · Em')
    expect(strumPattern(spec({ steps: 'd...X.u.', swing: true })).name).toBe('Strum ↓···✕·↑· swing · Em')
    for (const id of ['strum|........|4|2|even|1|muted', 'strum|dud|4|2|even|1|muted', 'strum|dudududu|4|2|even|2|muted',
      'strum|dudududu|4|2|even|1|H:maj:open', 'strum|dudududu|04|2|even|1|muted', 'strum|DudDud|2|3|swing|1|muted', 'strum', 'strum|dq......|4|2|even|1|muted']) {
      expect(parseStrumId(id), id).toBeUndefined()
    }
  })
  it('can be edited step by step', () => {
    let steps = '....'
    const seen = Array.from({ length: 4 }, () => (steps = nextStroke(steps, 1, 2)))
    expect(seen).toEqual(['.u..', '.d..', '.x..', '....'])
    expect(toggleAccent('d.', 0)).toBe('D.')
    expect(nextStroke('D.', 0, 2)).toBe('U.')
    expect(['1', 'e', '&', 'a', '2']).toEqual([0, 1, 2, 3, 4].map((i) => countName(i, { ...spec(), perBeat: 4 })))
  })
  it('keeps its strums when the grid changes', () => {
    const fine = reshape(spec(), { perBeat: 4 })
    expect(fine.steps).toBe('d...d.u...u.d.u.')
    expect(reshape(fine, { perBeat: 2 }).steps).toBe('d.du.udu')
    expect(reshape(spec(), { beatsPerBar: 3 }).steps).toBe('d.du.u')
    const two = reshape(spec(), { bars: 2 })
    expect([two.steps, barsOf(two)]).toEqual(['d.du.udud.du.udu', 2])
    expect(reshape(two, { beatsPerBar: 5 }).steps).toBe('d.du.udu..d.du.udu..')
  })
  it('has a muted sound that dies away at once', () => {
    const energy = (s: Float32Array, from: number, to: number) => s.slice(from, to).reduce((sum, v) => sum + v * v, 0)
    const muted = renderMuted(40, 48000)
    expect(muted.every((v) => Math.abs(v) <= 1)).toBe(true)
    expect(energy(muted, 0, 2400)).toBeGreaterThan(1)
    expect(energy(muted, 2400, 4800)).toBeLessThan(0.02 * energy(renderPluck(40, 48000, 1), 2400, 4800))
  })
})

it('saved strums sync, also when one is deleted', async () => {
  const [a, b] = [new Repository(new TrainerDb(crypto.randomUUID())), new Repository(new TrainerDb(crypto.randomUUID()))]
  const strum = { steps: 'dudu', beatsPerBar: 2, perBeat: 2, swing: false, id: 's', name: ' Mine ', updatedAt: 0 }
  await a.saveStrum(strum)
  await b.receive(await a.allTables())
  expect((await b.strums()).map((s) => s.name)).toEqual(['Mine'])
  await new Promise((resolve) => setTimeout(resolve, 5))
  await b.deleteStrum('s')
  await a.receive(await b.allTables())
  expect(await a.strums()).toEqual([])
  await expect(a.saveStrum({ ...strum, steps: '....' })).rejects.toThrow('at least one')
})
