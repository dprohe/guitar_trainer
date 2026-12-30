import { describe, expect, it } from 'vitest'
import { DEFAULT_KEYS, TempoKeys } from '../../src/modules/practice/keys'

const plus = { key: '+', code: 'Equal' }
const minus = { key: '-', code: 'Minus' }
/** Steps for keys pressed at the given times */
const steps = (...presses: [{ key: string; code: string }, number][]) => {
  const keys = new TempoKeys()
  return presses.map(([key, timeStamp]) => keys.press({ ...key, timeStamp }, DEFAULT_KEYS))
}

describe('tempo keys', () => {
  it('change by 1, or by 5 in total when pressed twice quickly', () => {
    expect(steps([plus, 0], [plus, 1000])).toEqual([1, 1])
    expect(steps([plus, 0], [plus, 200])).toEqual([1, 4])
    expect(steps([minus, 0], [minus, 200])).toEqual([-1, -4])
    expect(steps([plus, 0], [plus, 100], [plus, 200], [plus, 300])).toEqual([1, 4, 1, 4])
  })
  it('do not mix up the two directions', () => {
    expect(steps([plus, 0], [minus, 100], [plus, 200])).toEqual([1, -1, 1])
  })
  it('work with or without Shift, and on the number pad', () => {
    for (const [key, code] of [['=', 'Equal'], ['+', 'NumpadAdd'], ['+', 'BracketRight']]) expect(steps([{ key: key!, code: code! }, 0])).toEqual([1])
    for (const [key, code] of [['_', 'Minus'], ['-', 'NumpadSubtract'], ['-', 'Slash']]) expect(steps([{ key: key!, code: code! }, 0])).toEqual([-1])
  })
  it('leave other keys alone, and those that give a score', () => {
    // = is Shift and 0 on a German keyboard, and - is on the 6 of a French one.
    expect(steps([{ key: '=', code: 'Digit0' }, 0], [{ key: '-', code: 'Digit6' }, 0], [{ key: 'a', code: 'KeyA' }, 0])).toEqual([0, 0, 0])
    expect(new TempoKeys().press({ ...plus, timeStamp: 0 }, { Equal: 10 })).toBe(0)
  })
})
