/** How alike the periods of a sound have to be. Noise and chords stay below. */
const CLEAR = 0.85
/** Peaks quieter than this are taken for silence. */
const QUIET = 0.004

/**
 * The pitch of a single note in Hz, or null if there is none. This is the McLeod method: it slides the sound along
 * itself and looks for the shortest distance at which it matches well. That also works when the lowest
 * overtone is weak, as with a phone's microphone. `clear` is how alike the periods have to be, and `first` how much
 * worse a shorter period may match and still be the right one.
 */
export function detectPitch(input: Float32Array, rate: number, minHz: number, maxHz = 1400, clear = CLEAR, first = 0.93): number | null {
  const size = input.length
  const mean = input.reduce((a, b) => a + b, 0) / size
  const x = input.map((v) => v - mean)
  if (x.reduce((most, v) => Math.max(most, Math.abs(v)), 0) < QUIET) return null
  const last = Math.min(Math.ceil(rate / minHz) + 1, Math.floor(size / 2))
  const match = new Float32Array(last + 1)
  let energy = 2 * x.reduce((sum, v) => sum + v * v, 0)
  match[0] = 1
  for (let lag = 1; lag <= last; lag++) {
    energy -= x[lag - 1]! ** 2 + x[size - lag]! ** 2
    let sum = 0
    for (let i = 0; i < size - lag; i++) sum += x[i]! * x[i + lag]!
    match[lag] = energy > 0 ? (2 * sum) / energy : 0
  }
  let from = 1
  while (from < last && match[from]! > 0) from++
  const peaks: number[] = []
  for (let lag = Math.max(from, Math.floor(rate / maxHz)); lag < last; lag++) {
    if (match[lag]! > 0 && match[lag]! > match[lag - 1]! && match[lag]! >= match[lag + 1]!) peaks.push(lag)
  }
  const best = Math.max(0, ...peaks.map((p) => match[p]!))
  if (best < clear) return null
  // Two or three periods match just as well as one.
  let period = summit(match, peaks.find((p) => match[p]! >= best * first)!)
  // Measuring across several periods is more exact.
  for (let n = 2; (n + 0.5) * period < last; n++) {
    const near = peaks.find((p) => Math.abs(p - n * period) < Math.max(2, period * 0.05))
    if (near === undefined || match[near]! < best * 0.9) break
    period = summit(match, near) / n
  }
  return rate / period
}

/** Where the peak lies between the samples */
function summit(match: Float32Array, at: number): number {
  const [a, b, c] = [match[at - 1]!, match[at]!, match[at + 1]!]
  const bend = a - 2 * b + c
  return bend === 0 ? at : at + (a - c) / (2 * bend)
}

const KEEP = 5
/** Evens out single wrong readings without lagging behind a new note. */
export class Steady {
  private recent: number[] = []

  add(hz: number): number {
    const before = this.recent.at(-1)
    if (before !== undefined && Math.abs(1200 * Math.log2(hz / before)) > 80) this.recent = []
    this.recent = [...this.recent.slice(1 - KEEP), hz]
    return [...this.recent].sort((a, b) => a - b)[Math.floor(this.recent.length / 2)]!
  }

  clear(): void {
    this.recent = []
  }
}
