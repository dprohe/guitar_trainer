import { describe, expect, it } from 'vitest'
import { DRUM_GAIN, renderDrum } from '../../src/audio/drums'
import { renderMuted } from '../../src/audio/pluck'
import { renderBass, renderNote } from '../../src/audio/tones'
import { scalesFor } from '../../src/core/backing/advice'
import {
  arrange, backingPass, backingTitle, BACKING_PROGRESSIONS, BASSES, checkBacking, DRUMS, firstBacking, STYLES, voicing, type Backing,
} from '../../src/core/backing/backing'
import { DRUM_KINDS } from '../../src/core/technique/drumKey'
import type { DrumEvent, NoteEvent } from '../../src/core/events'
import { STRUMS_READY } from '../../src/core/technique/strumming'
import { CHORDS } from '../../src/core/theory/chords'
import { shapePositions } from '../../src/core/theory/chordShapes'
import { midiAt } from '../../src/core/theory/fretboard'
import { COMMON_ROOTS, parseDegree } from '../../src/core/theory/notes'
import { PROGRESSIONS } from '../../src/core/theory/progressions'

const make = (part: Partial<Backing> = {}): Backing => ({ ...firstBacking(), ...part })
const style = (id: string) => { const { strum, bass, drums } = STYLES.find((s) => s.id === id)!; return { strum, bass, drums } }
const bassOf = (b: Backing) => arrange(b).band.filter((e): e is NoteEvent => 'midi' in e)
const drumsOf = (b: Backing) => arrange(b).band.filter((e): e is DrumEvent => 'drum' in e)

describe('chord voicings', () => {
  it('exist for every chord in every key, with only the right notes', () => {
    COMMON_ROOTS.forEach((_, pitch) => {
      for (const type of CHORDS) {
        const allowed = type.degrees.map((d) => (pitch + parseDegree(d).semitones) % 12)
        const played = shapePositions(voicing(pitch, type.id)).map((p) => midiAt(p) % 12)
        expect(played[0], type.id).toBe(pitch)
        for (const p of played) expect(allowed, `${pitch} ${type.id}`).toContain(p)
      }
    })
  })
  it('prefer open chords, then low ones', () => {
    expect(voicing(7, 'maj').form).toBe('open')
    expect(voicing(5, 'maj').id).toBe('F:maj:E')
    expect(voicing(11, 'min').id).toBe('B:min:A')
    // The G shape would be lower, but is awkward to play.
    expect(voicing(8, 'm7').id).toBe('Ab:m7:E')
  })
})

describe('arranging', () => {
  it('names chords in the key, with the right spelling', () => {
    const names = (progression: string, key: string) => arrange(make({ progression, key })).chords.map((c) => c.name)
    expect(names('I -> V -> vi -> IV', 'G')).toEqual(['G', 'D', 'Em', 'C'])
    expect(names('i -> bVII -> bVI -> V7', 'A')).toEqual(['Am', 'G', 'F', 'E7'])
    expect(names('I -> bVII', 'Eb')).toEqual(['Eb', 'Db'])
    expect(arrange(make({ progression: 'I7 -> IV', key: 'E' })).chords[0]!.tones.map((t) => t.name)).toEqual(['E', 'G#', 'B', 'D'])
  })
  it('holds together for every style, progression and rhythm', () => {
    const texts = [...BACKING_PROGRESSIONS.map((p) => p.text), ...PROGRESSIONS.map((p) => p.id)]
    const cases = [
      ...texts.flatMap((progression) => STYLES.map((s) => make({ progression, ...style(s.id) }))),
      ...STRUMS_READY.flatMap((strum) => BASSES.flatMap((bass) => DRUMS.flatMap((drums) => [0.5, 1, 2].map((bars) => make({ strum, bass: bass.id, drums: drums.id, bars }))))),
      make({ progression: 'I -> IV -> V', strum: { steps: 'dudududu'.repeat(2), beatsPerBar: 4, perBeat: 2, swing: false } }),
    ]
    for (const b of cases) {
      if (!Number.isInteger(b.bars * b.strum.beatsPerBar)) { expect(() => checkBacking(b)).toThrow('half a bar'); continue }
      const a = arrange(b)
      const beats = a.pattern.bars * a.pattern.beatsPerBar
      expect(Number.isInteger(a.pattern.bars)).toBe(true)
      expect(a.chords.length * b.bars * b.strum.beatsPerBar).toBe(beats)
      for (const e of a.band) {
        expect(e.beat).toBeGreaterThanOrEqual(0)
        expect(e.beat).toBeLessThan(beats)
        if ('midi' in e) {
          expect(e.duration).toBeGreaterThan(0)
          expect(e.midi).toBeGreaterThanOrEqual(28)
          expect(e.midi).toBeLessThanOrEqual(52)
        }
      }
      for (const n of a.pattern.notes) expect(n.duration).toBeGreaterThan(0)
    }
  })
  it('puts the root in the bass when a chord begins', () => {
    for (const s of STYLES) {
      const a = arrange(make(style(s.id)))
      const bass = bassOf(make(style(s.id)))
      for (const c of a.chords) expect(bass.find((n) => n.beat === c.beat)!.midi % 12, s.id).toBe(c.tones[0]!.pitch)
    }
  })
  it('walks into the next chord by a half step', () => {
    const bass = bassOf(make({ progression: 'I7 -> IV7', key: 'A', bass: 'walking' }))
    expect(bass.map((n) => n.midi)).toEqual([33, 37, 40, 37, 38, 42, 45, 34])
  })
  it('swings bass and drums together with the guitar', () => {
    const shuffle = make({ ...style('blues'), bass: 'drive' })
    const parts = (beats: number[]) => [...new Set(beats.map((b) => Math.round((b % 1) * 1000) / 1000))].sort()
    expect(parts(arrange(shuffle).pattern.notes.map((n) => n.beat))).toEqual([0, 0.667])
    expect(parts(bassOf(shuffle).map((n) => n.beat))).toEqual([0, 0.667])
    expect(parts(drumsOf(shuffle).map((n) => n.beat))).toEqual([0, 0.667])
    const sixteenths = make({ ...style('funk'), strum: { ...style('funk').strum, swing: true } })
    expect(parts(bassOf(sixteenths).map((n) => n.beat))).toEqual([0, 0.5])
    expect(parts(drumsOf(sixteenths).map((n) => n.beat))).toEqual([0, 0.333, 0.5, 0.833])
  })
  it('counts in once and moves everything along', () => {
    const a = arrange(make())
    const [first, later] = [backingPass(a, 100, 1), backingPass(a, 100, 0)]
    expect([first.lead, first.beats, later.beats]).toEqual([4, 20, 16])
    expect(first.events.filter((e) => 'drum' in e && e.beat < 4)).toEqual([])
    expect(later.events).toHaveLength(first.events.length - 4)
  })
  it('explains what is wrong', () => {
    expect(() => checkBacking(make({ progression: 'I -> H' }))).toThrow('"H" is not a roman numeral')
    expect(() => checkBacking(make({ progression: 'I' }))).toThrow('at least two')
    expect(() => checkBacking(make({ key: 'H' }))).toThrow('key')
  })
  it('gets a name from its chords', () => {
    expect(backingTitle(make({ progression: 'I, V, vi, IV' }))).toBe('Four-chord pop in G')
    expect(backingTitle(make({ progression: 'I -> ii', key: 'Bb' }))).toBe('I → ii in Bb')
  })
})

describe('scale advice', () => {
  const ids = (text: string) => scalesFor(text).scales.map((s) => s.id)
  it('finds scales that hold every chord', () => {
    expect(scalesFor('I -> V -> vi -> IV')).toMatchObject({ exact: true })
    expect(ids('I -> V -> vi -> IV')).toEqual(['majorPentatonic', 'ionian'])
    expect(ids('i -> bVI -> bIII -> bVII')).toEqual(['minorPentatonic', 'blues', 'aeolian'])
    expect(ids('i7 -> IV7')).toEqual(['minorPentatonic', 'blues', 'dorian'])
    expect(ids('I -> bVII -> IV -> I')).toEqual(['majorPentatonic', 'mixolydian'])
  })
  it('knows the blues, and says when nothing fits exactly', () => {
    expect(scalesFor(BACKING_PROGRESSIONS[0]!.text)).toMatchObject({ exact: false })
    expect(ids(BACKING_PROGRESSIONS[0]!.text)[0]).toBe('blues')
    for (const p of [...BACKING_PROGRESSIONS.map((b) => b.text), ...PROGRESSIONS.map((b) => b.id)]) expect(ids(p).length, p).toBeGreaterThan(0)
  })
})

describe('band sounds', () => {
  const RATE = 24000
  it('stay within limits and end in silence', () => {
    for (const { id: kind } of DRUM_KINDS) {
      const s = renderDrum(kind, 48000)
      expect(Math.max(...s.map(Math.abs))).toBeCloseTo(1)
      expect(Math.abs(s.at(-1)!)).toBeLessThan(0.001)
    }
  })
  it('are balanced, and leave the limiter little to do', () => {
    // The levels in engine.ts
    const [NOTE, DRUM] = [0.93, DRUM_GAIN]
    for (const s of STYLES) {
      const a = arrange(make(style(s.id)))
      const { events, beats } = backingPass(a, s.bpm, 0)
      const second = 60 / s.bpm
      const tracks = { guitar: new Float32Array(Math.ceil((beats * second + 3) * RATE)), bass: new Float32Array(0), drums: new Float32Array(0) }
      tracks.bass = tracks.guitar.slice()
      tracks.drums = tracks.guitar.slice()
      const cache = new Map<string, Float32Array>()
      const get = (key: string, render: () => Float32Array) => cache.get(key) ?? cache.set(key, render()).get(key)!
      const mix = (to: Float32Array, sound: Float32Array, at: number, gain: number, length = Infinity) => {
        const from = Math.round(at * RATE)
        for (let i = 0; i < Math.min(sound.length, length * RATE); i++) to[from + i]! += sound[i]! * gain
      }
      for (const e of events) {
        if ('drum' in e) mix(tracks.drums, get(e.drum, () => renderDrum(e.drum, RATE)), e.beat * second, DRUM[e.drum] * e.gain)
        else if ('midi' in e) {
          const sound = e.part === 'bass' ? get(`b${e.midi}`, () => renderBass(e.midi, RATE))
            : e.muted ? get(`m${e.midi}`, () => renderMuted(e.midi, RATE)) : get(`g${e.midi}`, () => renderNote('pluck', e.midi, RATE))
          mix(e.part === 'bass' ? tracks.bass : tracks.guitar, sound, e.beat * second, NOTE * (e.gain ?? 1), e.duration * second)
        }
      }
      const rms = (t: Float32Array) => Math.sqrt(t.reduce((sum, v) => sum + v * v, 0) / t.length)
      const [guitar, bass, drums] = [rms(tracks.guitar), rms(tracks.bass), rms(tracks.drums)]
      const peak = tracks.guitar.reduce((most, v, i) => Math.max(most, Math.abs(v + tracks.bass[i]! + tracks.drums[i]!)), 0)
      if (process.env.SHOW_MIX) console.log(`mix ${s.id}: guitar ${guitar.toFixed(3)} bass ${bass.toFixed(3)} drums ${drums.toFixed(3)} peak ${peak.toFixed(2)}`)
      for (const part of [bass, drums]) {
        expect(part / guitar, s.id).toBeGreaterThan(0.25)
        expect(part / guitar, s.id).toBeLessThan(2.5)
      }
      expect(peak, s.id).toBeLessThan(1.8)
    }
  }, 30_000)
})
