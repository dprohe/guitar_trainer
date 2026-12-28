import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Scored } from '../core/stats/stats'
import type { MediaItem, Setlist } from '../core/library/media'
import type { CustomPattern } from '../core/technique/customPattern'
import type { Rated } from '../core/technique/history'
import type { QuizSettings } from '../core/quiz/types'
import type { SessionRecord } from '../core/session/record'
import type { SessionTemplate } from '../core/session/template'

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

/** One self-assessed pass. Append-only, like attempts; songs will use the same table. */
export interface Rating extends Rated {
  id: string
  profileId: string
  deviceId: string
  module: string
  itemId: string
}

/** A choice that belongs to one profile, such as the tempo of a pattern. */
export interface Preference {
  profileId: string
  key: string
  value: unknown
}

/** Time spent with a recording, whether or not it was rated. Append-only. */
export interface Play {
  id: string
  profileId: string
  deviceId: string
  itemId: string
  at: number
  seconds: number
}

export class TrainerDb extends Dexie {
  profiles!: EntityTable<Profile, 'id'>
  attempts!: EntityTable<Attempt, 'id'>
  settings!: Table<StoredSettings, [string, string]>
  progressions!: EntityTable<CustomProgression, 'id'>
  ratings!: EntityTable<Rating, 'id'>
  preferences!: Table<Preference, [string, string]>
  /** Shared by all profiles */
  patterns!: EntityTable<CustomPattern, 'id'>
  /** Songs, licks and backing tracks; shared by all profiles, like setlists */
  media!: EntityTable<MediaItem, 'id'>
  setlists!: EntityTable<Setlist, 'id'>
  plays!: EntityTable<Play, 'id'>
  /** Shared by all profiles */
  templates!: EntityTable<SessionTemplate, 'id'>
  sessions!: EntityTable<SessionRecord, 'id'>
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
    this.version(2).stores({
      ratings: 'id, [profileId+module], [profileId+module+itemId]',
      preferences: '[profileId+key]',
      patterns: 'id',
    })
    this.version(3).stores({ media: 'id', setlists: 'id', plays: 'id, profileId' })
    this.version(4).stores({ templates: 'id', sessions: 'id, profileId' })
  }
}
