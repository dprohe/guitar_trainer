import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Scored } from '../core/stats/stats'
import type { MediaItem, Setlist } from '../core/library/media'
import type { CustomPattern } from '../core/technique/customPattern'
import type { Rated } from '../core/technique/history'
import type { SavedTiming } from '../core/technique/timingHistory'
import type { SavedStrum } from '../core/technique/strumming'
import type { QuizSettings } from '../core/quiz/types'
import type { SessionRecord } from '../core/session/record'
import type { SessionTemplate } from '../core/session/template'
import type { Take } from '../core/recording/take'
import type { ProfileRow } from '../core/sync/merge'

export type Profile = ProfileRow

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
  /** 0 if it was saved before this was kept and nothing shows when */
  updatedAt: number
}

/** Shared by all profiles. */
export interface CustomProgression {
  id: string
  text: string
  createdAt: number
  /** Kept as a marker, so that a later sync does not bring it back */
  deleted?: boolean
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
  updatedAt: number
}

/** Time spent with a recording, whether or not it was rated. Append-only. */
export interface Play {
  id: string
  profileId: string
  deviceId: string
  itemId: string
  /** Missing in older rows, which are all songs, licks or backing tracks */
  module?: string
  at: number
  seconds: number
  /** How exactly it was played, if the app was listening. Missing in older rows. */
  timing?: SavedTiming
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
  /** Shared by all profiles */
  strums!: EntityTable<SavedStrum, 'id'>
  /** Songs, licks and backing tracks; shared by all profiles, like setlists */
  media!: EntityTable<MediaItem, 'id'>
  setlists!: EntityTable<Setlist, 'id'>
  plays!: EntityTable<Play, 'id'>
  /** Shared by all profiles */
  templates!: EntityTable<SessionTemplate, 'id'>
  sessions!: EntityTable<SessionRecord, 'id'>
  /** Recordings of the user's playing; never synced, because of their size */
  takes!: EntityTable<Take, 'id'>
  /** The sound of each take, kept apart so that lists open quickly */
  sounds!: EntityTable<{ id: string; blob: Blob }, 'id'>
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
    // Syncing keeps the newer of two settings, so older ones get the date of the last practice they were used for.
    this.version(5).upgrade(async (tx) => {
      const last = new Map<string, number>()
      const seen = (profileId: string, what: string, at: number) => {
        const key = JSON.stringify([profileId, what])
        last.set(key, Math.max(at, last.get(key) ?? 0))
      }
      await tx.table<Rating>('ratings').each((r) => seen(r.profileId, r.itemId, r.at))
      await tx.table<Attempt>('attempts').each((a) => seen(a.profileId, a.exercise, a.at))
      const date = (profileId: string, what: string) => last.get(JSON.stringify([profileId, what])) ?? 0
      await tx.table<StoredSettings>('settings').toCollection().modify((s) => { s.updatedAt = date(s.profileId, s.exercise) })
      await tx.table<Preference>('preferences').toCollection().modify((p) => {
        // Tempos and speeds are stored under the name of what they belong to.
        p.updatedAt = date(p.profileId, p.key.replace(/^(tempo|speed)\//, ''))
      })
    })
    this.version(6).stores({ takes: 'id, [profileId+itemId], itemId', sounds: 'id' })
    this.version(7).stores({ strums: 'id' })
  }
}
