import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Scored } from '../core/stats/stats'
import type { QuizSettings } from '../core/quiz/types'

export interface Profile {
  id: string
  name: string
  createdAt: number
}

/** Never edited after it is written, so syncing devices is a union of records. */
export interface Attempt extends Scored {
  id: string
  profileId: string
  deviceId: string
  module: string
  exercise: string
  replays: number
}

export interface StoredSettings {
  profileId: string
  /** Exercise id, unique across modules */
  exercise: string
  settings: QuizSettings
}

/** Shared by all profiles. */
export interface CustomProgression {
  id: string
  text: string
  createdAt: number
}

export class TrainerDb extends Dexie {
  profiles!: EntityTable<Profile, 'id'>
  attempts!: EntityTable<Attempt, 'id'>
  settings!: Table<StoredSettings, [string, string]>
  progressions!: EntityTable<CustomProgression, 'id'>
  /** Facts about this device only; never synced */
  local!: Table<{ key: string; value: string }, string>

  constructor(name = 'guitar-trainer') {
    super(name)
    this.version(1).stores({
      profiles: 'id',
      attempts: 'id, [profileId+module+exercise]',
      settings: '[profileId+exercise]',
      progressions: 'id',
      local: 'key',
    })
  }
}
