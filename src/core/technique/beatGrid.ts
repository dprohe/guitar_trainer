/** How finely the beats of a pattern are divided. Steps are counted from the start of the pattern. */
export interface BeatGrid {
  /** In every beat that is not in `beatSteps` */
  stepsPerBeat: number
  /** Beats with a grid of their own, such as triplets among sixteenth notes, by their number from 0 */
  beatSteps?: Record<string, number>
}

const CLOSE = 1e-6
export const stepsIn = (g: BeatGrid, beat: number) => g.beatSteps?.[beat] ?? g.stepsPerBeat

/** The number of steps before a beat */
export function stepsBefore(g: BeatGrid, beat: number): number {
  let steps = 0
  for (let b = 0; b < beat; b++) steps += stepsIn(g, b)
  return steps
}

/** When a step comes, in beats */
export function timeOf(g: BeatGrid, step: number): number {
  let beat = 0
  let left = step
  while (left >= stepsIn(g, beat)) left -= stepsIn(g, beat++)
  return beat + left / stepsIn(g, beat)
}

/** The step at this time, if there is one */
export function stepAt(g: BeatGrid, time: number): number | undefined {
  const beat = Math.floor(time + CLOSE)
  const inBeat = (time - beat) * stepsIn(g, beat)
  return Math.abs(inBeat - Math.round(inBeat)) < CLOSE ? stepsBefore(g, beat) + Math.round(inBeat) : undefined
}

export interface Column { step: number; beat: number; /** From 0 within the beat */ inBeat: number }
export const columnsOf = (g: BeatGrid, beats: number): Column[] =>
  Array.from({ length: beats }, (_, beat) => Array.from({ length: stepsIn(g, beat) }, (_, inBeat) => ({ step: stepsBefore(g, beat) + inBeat, beat, inBeat }))).flat()
