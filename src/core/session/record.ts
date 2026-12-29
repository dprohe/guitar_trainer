import type { SessionModule } from './activities'

export interface StepRecord {
  module: SessionModule
  itemId: string
  title: string
  startedAt: number
  endedAt: number
  /** Time spent, leaving out pauses */
  seconds: number
}

/** What was done in one practice session. Belongs to one profile. */
export interface SessionRecord {
  id: string
  profileId: string
  deviceId: string
  name: string
  startedAt: number
  endedAt: number
  steps: StepRecord[]
}

export const totalSeconds = (steps: readonly { seconds: number }[]) => steps.reduce((sum, s) => sum + s.seconds, 0)

/** Ratings and answers are saved as they are given, just before or as the activity closes. */
export const CLOSING = 1500

export function duringStep<T extends { at: number }>(results: readonly T[], step: StepRecord): T[] {
  return results.filter((r) => r.at >= step.startedAt && r.at <= step.endedAt + CLOSING)
}
