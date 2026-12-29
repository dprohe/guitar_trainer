import { COMMON_CHANGES } from './chordChanges'
import { STRINGS } from '../theory/fretboard'
import { PICK_EXERCISES } from './fingerpicking'
import { buildPattern, legato, type Fingering, type Pattern } from './patterns'
import { STRUM_EXERCISES } from './strumming'

const BASE = 5
const UPWARD: number[] = [...STRINGS]
const DOWNWARD = [...UPWARD].reverse()

/** Finger order on every string going up, then the reverse coming back. */
function spider(fingers: number[]): Fingering[] {
  const across = (strings: number[], order: number[]) =>
    strings.flatMap((string) => order.map((f) => ({ string, fret: BASE + f - 1 })))
  return [...across(UPWARD, fingers), ...across(DOWNWARD, [...fingers].reverse())]
}

/** Fingers 1 and 3 on one string, 2 and 4 on the next. */
function spiderWalk(): Fingering[] {
  const pair = (low: number, order: number[]) =>
    order.map((f) => ({ string: f % 2 ? low : low - 1, fret: BASE + f - 1 }))
  const lows = [6, 5, 4, 3, 2]
  return [...lows.flatMap((s) => pair(s, [1, 2, 3, 4])), ...[...lows].reverse().flatMap((s) => pair(s, [4, 3, 2, 1]))]
}

/**
 * Changes string and fret on every note, sweeping a block of six strings by four frets
 * one diagonal at a time: 1, 2, 3, 4, 4, 4, 3, 2 and 1 notes. It goes from the low E to
 * the high E, then retraces its steps, so neither the turn nor the repeat needs a jump.
 */
function diagonal(fretUp: boolean): Fingering[] {
  const frets = [0, 1, 2, 3].map((f) => BASE + (fretUp ? f : 3 - f))
  // Along a diagonal, string and fret indexes rise together, so their difference is fixed.
  const up = Array.from({ length: UPWARD.length + frets.length - 1 }, (_, i) => i - (frets.length - 1))
    .flatMap((offset) => frets.flatMap((fret, f) => {
      const string = UPWARD[f + offset]
      return string === undefined ? [] : [{ string, fret }]
    }))
  return [...up, ...[...up].reverse()]
}

/** Alternates between neighbouring strings: two beats of sixteenths per pair. */
function crossing(lowFirst: boolean): Fingering[] {
  const lows = [6, 5, 4, 3, 2, 3, 4, 5]
  return lows.flatMap((low) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
    string: (i % 2 === 0) === lowFirst ? low : low - 1, fret: BASE + (i % 4 < 2 ? 0 : 2),
  })))
}

function trill(finger: number): Fingering[] {
  return legato([...UPWARD, ...DOWNWARD].flatMap((string) =>
    [0, 1, 2, 3].flatMap(() => [{ string, fret: BASE }, { string, fret: BASE + finger - 1 }])))
    // Each string starts with a picked note, even when the string is repeated at the turn.
    .map((s, i) => (i % 8 === 0 ? { string: s.string, fret: s.fret } : s))
}

export interface ExerciseGroup {
  title: string
  patterns: readonly Pattern[]
}

export const TECHNIQUE_EXERCISES: readonly ExerciseGroup[] = [
  COMMON_CHANGES,
  STRUM_EXERCISES,
  PICK_EXERCISES,
  {
    title: 'Warm-ups',
    patterns: [
      buildPattern('warmup-chromatic', 'Slow chromatic, one finger per fret', spider([1, 2, 3, 4]), 2, 60),
      buildPattern('warmup-pairs-12-34', 'Finger pairs 1-2 and 3-4', spider([1, 2, 1, 2, 3, 4, 3, 4]), 2, 60),
      buildPattern('warmup-pairs-13-24', 'Finger pairs 1-3 and 2-4', spider([1, 3, 1, 3, 2, 4, 2, 4]), 2, 60),
    ],
  },
  {
    title: 'Spider',
    patterns: [
      ...[[1, 2, 3, 4], [1, 3, 2, 4], [1, 4, 2, 3], [1, 2, 4, 3]].map((f) =>
        buildPattern(`spider-${f.join('')}`, `Spider ${f.join('-')}`, spider(f), 4)),
      buildPattern('spider-walk', 'Spider walk across two strings', spiderWalk(), 4),
    ],
  },
  {
    title: 'Diagonal spider',
    patterns: [
      buildPattern('diagonal-rising', 'Diagonal: up a string, up a fret, and back', diagonal(true), 2),
      buildPattern('diagonal-falling', 'Diagonal: up a string, down a fret, and back', diagonal(false), 2),
    ],
  },
  {
    title: 'Alternate picking',
    patterns: [
      buildPattern('cross-outside', 'String changes, outside picking', crossing(true), 4),
      buildPattern('cross-inside', 'String changes, inside picking', crossing(false), 4),
    ],
  },
  {
    title: 'Hammer-ons and pull-offs',
    patterns: [2, 3, 4].map((f) => buildPattern(`trill-1${f}`, `Fingers 1 and ${f} on every string`, trill(f), 4)),
  },
]
