import type { TabNote } from './patterns'

/** Swaps pick strokes for the index and middle finger in turn, as most bass is played. */
export function fingerstyle(notes: readonly TabNote[]): TabNote[] {
  let plucks = 0
  return notes.map(({ stroke, ...note }, i) => {
    if (!stroke) return note
    // Notes that sound together are one movement of the hand.
    if (notes[i - 1]?.beat !== note.beat) plucks++
    return { ...note, finger: plucks % 2 === 1 ? 'i' as const : 'm' as const }
  })
}
