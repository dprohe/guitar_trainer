import { BASS, GUITAR, pitchAt, type StringedId } from '../theory/fretboard'
import type { Pattern, TabNote } from '../technique/patterns'
import { WINDOW } from '../technique/timingJudge'
import { HearingMemory, NoteFinder, type HeardNote, type HearingRange } from './noteFinder'
import { MOST, TUNING_KEYS, USUAL_TUNING, type HearingTuning } from './tuning'

/** String, fret (h and p for hammer-ons and pull-offs) and length in sixteenth notes. Everything that is hard to hear comes up. */
const PHRASES: Record<StringedId, string> = {
  guitar: '6.5.2 6.8.2 5.5.2 5.7.2 4.5.2 4.7.2 3.5.2 3.7.2 | 2.5.2 2.8.2 1.5.2 1.5.2 1.5.2 1.8.2 2.8.4 | '
    + '3.5.2 3.h7.2 3.p5.2 4.7.2 4.5.2 4.h7.2 5.7.2 5.p5.2 | 4.7.1 4.7.1 4.7.1 4.7.1 5.5.2 3.5.2 4.5.2 2.5.2 6.5.4',
  bass: '4.5.2 4.8.2 3.5.2 3.7.2 2.5.2 2.7.2 1.5.2 1.7.2 | 1.5.2 1.5.2 1.5.2 2.7.2 2.5.4 3.7.4 | '
    + '2.5.2 2.h7.2 2.p5.2 3.7.2 3.5.2 3.h7.2 4.8.2 4.p5.2 | 2.5.1 2.5.1 2.5.1 2.5.1 4.5.2 2.7.2 3.5.2 1.5.2 4.5.4',
}

/** What is played to find out how well the app listens */
export function testPhrase(instrument: StringedId): Pattern {
  let step = 0
  let picks = 0
  const notes = PHRASES[instrument].split(' ').filter((t) => t !== '|').map((text): TabNote => {
    const [string, fret, length] = text.split('.') as [string, string, string]
    const slur = fret.startsWith('h') ? 'h' as const : fret.startsWith('p') ? 'p' as const : undefined
    const note = { beat: step / 4, duration: Number(length) / 4, string: Number(string), fret: Number(fret.replace(/\D/, '')) }
    step += Number(length)
    return { ...note, ...(slur ? { slur } : { stroke: picks++ % 2 === 0 ? 'down' as const : 'up' as const }) }
  })
  return { id: `listening-test-${instrument}`, name: 'Test phrase', beatsPerBar: 4, bars: step / 16, notes, defaultTempo: 70, ...(instrument === 'bass' && { neck: BASS }) }
}

/** When each note of the phrase should sound, in seconds of the recording */
export interface Wanted { at: number; midi: number }
export const wantedOf = (phrase: Pattern, start: number, tempo = phrase.defaultTempo): Wanted[] =>
  phrase.notes.map((n) => ({ at: start + (n.beat * 60) / tempo, midi: pitchAt(n, phrase.neck ?? GUITAR) }))

/** 'faint' is heard but never counts as a mistake. */
export type Verdict = 'right' | 'twice' | 'extra' | 'faint'
export interface Comparison {
  /** Seconds that everything came late */
  delay: number
  /** For each note that should be played */
  hit: boolean[]
  /** For each note that was heard */
  verdicts: Verdict[]
  missed: number
  twice: number
  extra: number
}

/** The same rules as when an exercise is checked, except that the delay is found out */
export function compare(wanted: readonly Wanted[], heard: readonly HeardNote[]): Comparison {
  let best: { delay: number; hits: number; off: number } = { delay: 0, hits: -1, off: 0 }
  for (let ms = -100; ms <= 500; ms += 10) {
    const pairs = pair(wanted, heard, ms / 1000)
    const off = pairs.reduce((sum, p) => sum + p.off, 0)
    if (pairs.length > best.hits || (pairs.length === best.hits && off < best.off)) best = { delay: ms / 1000, hits: pairs.length, off }
  }
  const { delay } = best
  const pairs = pair(wanted, heard, delay)
  const hit = wanted.map(() => false)
  const verdicts = heard.map((h): Verdict => {
    if (!h.picked || h.unsure || h.at - delay < wanted[0]!.at - WINDOW) return 'faint'
    return wanted.some((w) => isSame(w, h) && Math.abs(h.at - delay - w.at) <= WINDOW) ? 'twice' : 'extra'
  })
  for (const p of pairs) {
    hit[p.wanted] = true
    verdicts[p.heard] = 'right'
  }
  const count = (v: Verdict) => verdicts.filter((x) => x === v).length
  return { delay, hit, verdicts, missed: hit.filter((h) => !h).length, twice: count('twice'), extra: count('extra') }
}

/** Overtones can make a note seem an octave off. */
const isSame = (w: Wanted, h: HeardNote) => (w.midi - Math.round(h.midi)) % 12 === 0

function pair(wanted: readonly Wanted[], heard: readonly HeardNote[], delay: number) {
  const all: { wanted: number; heard: number; off: number }[] = []
  wanted.forEach((w, i) => heard.forEach((h, k) => {
    const off = Math.abs(h.at - delay - w.at)
    if (off <= WINDOW && isSame(w, h)) all.push({ wanted: i, heard: k, off })
  }))
  const [usedWanted, usedHeard] = [new Set<number>(), new Set<number>()]
  return all.sort((a, b) => a.off - b.off).filter((p) => {
    if (usedWanted.has(p.wanted) || usedHeard.has(p.heard)) return false
    usedWanted.add(p.wanted)
    usedHeard.add(p.heard)
    return true
  })
}

const PIECE = 1024

/** A recording that can be listened to again and again. Long work is done in steps, each a `yield`, so that the screen stays alive. */
export class TestTake {
  private readonly memory = new HearingMemory()

  constructor(readonly sound: Float32Array, readonly rate: number, private readonly range: HearingRange, readonly wanted?: readonly Wanted[]) {}

  /** Yields how much is done, from 0 to 1. The first time has to run until the end before the next begins. */
  *listen(tuning: HearingTuning): Generator<number, HeardNote[]> {
    const finder = new NoteFinder(this.rate, this.range, tuning, this.memory)
    const heard: HeardNote[] = []
    for (let i = 0; i < this.sound.length; i += PIECE) {
      heard.push(...finder.push(this.sound.subarray(i, i + PIECE)))
      yield Math.min(1, (i + PIECE) / this.sound.length)
    }
    return heard
  }

  /** Looks for the tuning with the fewest mistakes. Of those that are equally good, it takes the one closest to the usual. */
  *search(): Generator<number, HearingTuning> {
    const known = new Map<string, number>()
    const cost = function* (this: TestTake, t: HearingTuning): Generator<number, number> {
      const key = TUNING_KEYS.map((k) => t[k]).join()
      const before = known.get(key)
      if (before !== undefined) return before
      const listening = this.listen(t)
      let step = listening.next()
      while (!step.done) { yield done; step = listening.next() }
      const { missed, twice, extra } = compare(this.wanted ?? [], step.value)
      const found = missed + twice + extra + 0.03 * TUNING_KEYS.reduce((sum, k) => sum + Math.abs(t[k]), 0)
      known.set(key, found)
      return found
    }.bind(this)
    let done = 0
    let best = USUAL_TUNING
    let least = yield* cost(best)
    for (let round = 0; round < ROUNDS; round++) {
      const before = best
      for (const [i, key] of TUNING_KEYS.entries()) {
        const from = best
        for (let value = -MOST; value <= MOST; value++) {
          done = (round + (i + (value + MOST) / (2 * MOST + 1)) / TUNING_KEYS.length) / ROUNDS
          const next = { ...from, [key]: value }
          const found = yield* cost(next)
          if (found < least) [best, least] = [next, found]
        }
      }
      if (before === best) break
    }
    return best
  }
}
const ROUNDS = 3

/** A plain sound file that every program can open */
export function wavFile(sound: Float32Array, rate: number): ArrayBuffer {
  const file = new DataView(new ArrayBuffer(44 + 2 * sound.length))
  const text = (at: number, s: string) => [...s].forEach((c, i) => file.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); file.setUint32(4, 36 + 2 * sound.length, true); text(8, 'WAVEfmt ')
  file.setUint32(16, 16, true); file.setUint16(20, 1, true); file.setUint16(22, 1, true)
  file.setUint32(24, rate, true); file.setUint32(28, 2 * rate, true); file.setUint16(32, 2, true); file.setUint16(34, 16, true)
  text(36, 'data'); file.setUint32(40, 2 * sound.length, true)
  sound.forEach((v, i) => file.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true))
  return file.buffer
}
