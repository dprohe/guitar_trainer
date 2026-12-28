import { expect, it } from 'vitest'
import { confusions, groupBy, median, summarize, trend, type Scored } from '../../src/core/stats/stats'

const at = new Date(2026, 0, 5, 23, 59).getTime()
const a = (itemId: string, answerId: string, responseMs: number, when = at): Scored =>
  ({ itemId, answerId, correct: itemId === answerId, responseMs, at: when, dimensions: {} })

it('finds medians', () => {
  expect(median([])).toBeNull()
  expect(median([30, 1, 2])).toBe(2)
  expect(median([10, 1, 2, 3])).toBe(2.5)
})
it('times only correct answers', () => {
  expect(summarize('x', [a('P4', 'P4', 1000), a('P4', 'P5', 9000)])).toEqual({ key: 'x', count: 2, accuracy: 0.5, medianMs: 1000 })
})
it('groups, skipping undefined keys', () => {
  const list = [a('P4', 'P4', 1), a('P5', 'P5', 1), a('P4', 'P5', 1)]
  expect(groupBy(list, (x) => (x.itemId === 'P5' ? undefined : x.itemId))).toMatchObject([{ key: 'P4', count: 2 }])
})
it('splits days at local midnight, in order', () => {
  expect(trend([a('P4', 'P4', 1, at + 120_000), a('P4', 'P4', 1)]).map((d) => d.key)).toEqual(['2026-01-05', '2026-01-06'])
})
it('ranks confusions', () => {
  const list = [a('P4', 'M3', 1), a('P4', 'P5', 1), a('P4', 'P5', 1), a('P4', 'P4', 1)]
  expect(confusions(list)[0]).toEqual({ itemId: 'P4', answerId: 'P5', count: 2 })
  expect(confusions(list)).toHaveLength(2)
})
