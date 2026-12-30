/** Recordings of the user's own playing. They stay on the device they were made on. */

/** Where one time through begins, in seconds from the start of the recording */
export interface Mark {
  at: number
  tempo: number
  /** The key note, if this time through was to be sung */
  key?: number
}

export interface Take {
  id: string
  profileId: string
  module: string
  itemId: string
  /** When it was made */
  at: number
  seconds: number
  unit: 'BPM' | '%'
  marks: Mark[]
  /** Moves all marks, in seconds, to where the repeats are really heard */
  shift: number
  /** Loudness from 0 to 1, PEAKS_PER_SECOND times a second */
  peaks: number[]
  /** Scores given while listening back, by repeat number */
  scores: Record<number, number>
  kept: boolean
}

/** Every recording starts this long before playing does, so that the first note is never lost. */
export const LEAD_IN = 1
export const PEAKS_PER_SECOND = 20
/** Shorter ones come from pressing Play by mistake */
export const MIN_SECONDS = 2
/** How many recordings of one song or exercise stay without being marked to keep */
export const KEEP_LATEST = 3

export interface Repeat {
  number: number
  from: number
  to: number
  tempo: number
  key?: number
}

export function repeatsOf({ marks, shift, seconds }: Pick<Take, 'marks' | 'shift' | 'seconds'>): Repeat[] {
  const place = (at: number) => Math.min(seconds, Math.max(0, at + shift))
  return marks.map(({ at, tempo, key }, i) => ({
    number: i + 1, from: place(at), to: marks[i + 1] ? place(marks[i + 1]!.at) : seconds, tempo, ...(key !== undefined && { key }),
  }))
}

/** The repeat heard at a moment; what comes before the first one counts as part of it. */
export const repeatAt = (repeats: readonly Repeat[], time: number) =>
  repeats.findLast((r) => time >= r.from - 0.01) ?? repeats[0]

/** Marks that belong to a recording: made while it ran or just before, as playing starts a moment before recording does. */
export function marksWithin(marks: readonly Mark[], seconds: number, tempo: number): Mark[] {
  const found = marks.filter((m) => m.at >= 0 && m.at < seconds)
  return found.length > 0 ? found : [{ at: LEAD_IN, tempo }]
}

/** The ones that make room for newer recordings. */
export const outdated = (takes: readonly Take[]) =>
  takes.filter((t) => !t.kept).sort((a, b) => b.at - a.at).slice(KEEP_LATEST)

/** Makes quiet inputs easy to hear without changing how loud and soft playing compare. */
export function listeningGain(peaks: readonly number[]): number {
  const loudest = peaks.reduce((most, p) => Math.max(most, p), 0)
  return loudest < 0.01 ? 1 : Math.min(12, 0.9 / loudest)
}
