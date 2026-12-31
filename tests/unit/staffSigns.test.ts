import { describe, expect, it } from 'vitest'
import { placeSigns } from '../../src/modules/technique/GrandStaff'

/** Lines are counted from the top, two for each space, and notes go from low to high. */
const rights = (accidentals: (number | undefined)[], lines: number[]) =>
  placeSigns(accidentals, lines).signs.sort((a, b) => a.note - b.note).map((s) => s.right)

describe('sharps and flats in front of a chord', () => {
  it('gives each sharp of a close triad a column: top, bottom, then middle', () => {
    expect(rights([1, 1, 1], [7, 5, 3])).toEqual([12, 24, 0])
    expect(placeSigns([1, 1, 1], [7, 5, 3]).width).toBe(34)
  })

  it('shares a column only where signs are far enough apart', () => {
    expect(rights([1, undefined, undefined, 1], [8, 6, 4, 2])).toEqual([0, 0])
    expect(rights([1, undefined, 1], [6, 4, 2])).toEqual([12, 0])
    expect(rights([-1, undefined, -1], [7, 4, 2])).toEqual([0, 0])
  })

  it('leaves room for a double flat', () => {
    expect(rights([-1, -2], [5, 3])).toEqual([18.5, 0])
  })

  it('needs no room without signs', () => {
    expect(placeSigns([undefined, undefined], [5, 3])).toEqual({ signs: [], width: 0 })
  })
})
