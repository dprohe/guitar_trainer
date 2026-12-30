import { parseProgression, progressionLabel, soundSignature } from '../core/theory/numerals'
import { PROGRESSIONS } from '../core/theory/progressions'
import { outdated, type Take } from '../core/recording/take'
import { INSTRUMENTS, resultId, songIdOf, type InstrumentId } from '../core/instrument'
import type { QuizSettings } from '../core/quiz/types'
import { checkSection, cleanFolder, moveFolder, type MediaItem, type MediaKind, type Setlist } from '../core/library/media'
import type { Goal } from '../core/session/goals'
import type { SessionRecord } from '../core/session/record'
import { checkTemplate, withStarters, type SessionTemplate } from '../core/session/template'
import {
  currentProfiles, keyOf, mergeTables, profileFinder, TABLE_NAMES, type Row, type Tables,
} from '../core/sync/merge'
import { TONES, type Tone } from '../audio/tones'
import { customId, customToPattern, type CustomPattern } from '../core/technique/customPattern'
import { checkStrum, type SavedStrum } from '../core/technique/strumming'
import { TrainerDb, type Attempt, type Play, type Profile, type Rating } from './db'

/** How much was new to this device */
export interface Received {
  /** Answers, ratings and plays */
  results: number
  /** Songs, licks and backing tracks, new or changed */
  songs: number
}

export type NewAttempt = Omit<Attempt, 'id' | 'deviceId' | 'at'>

/** Tables whose rows belong to one profile */
const OWNED = ['attempts', 'ratings', 'plays', 'sessions', 'settings', 'preferences'] as const

export class Repository {
  constructor(private readonly db = new TrainerDb()) {}

  private async deviceId(): Promise<string> {
    return this.db.transaction('rw', this.db.local, async () => {
      const found = await this.db.local.get('deviceId')
      if (found) return found.value
      const value = crypto.randomUUID()
      await this.db.local.put({ key: 'deviceId', value })
      return value
    })
  }

  /** Returns all profiles, creating a first one if needed, and the active one. */
  async loadProfiles(): Promise<{ profiles: Profile[]; active: Profile }> {
    return this.db.transaction('rw', this.db.profiles, this.db.local, async () => {
      let profiles = await this.db.profiles.toArray()
      // Also when each of two devices deleted the profile that the other one kept.
      if (currentProfiles(profiles).length === 0) {
        const first = { id: crypto.randomUUID(), name: 'Player 1', createdAt: Date.now() }
        await this.db.profiles.add(first)
        profiles = [...profiles, first]
      }
      const find = profileFinder(profiles)
      profiles = currentProfiles(profiles).sort((a, b) => a.createdAt - b.createdAt)
      const saved = (await this.db.local.get('activeProfile'))?.value
      const activeId = saved && find(saved)
      return { profiles, active: profiles.find((p) => p.id === activeId) ?? profiles[0]! }
    })
  }

  async setActiveProfile(id: string): Promise<void> {
    await this.db.local.put({ key: 'activeProfile', value: id })
  }

  async addProfile(name: string): Promise<Profile> {
    const profile = { id: crypto.randomUUID(), name: cleanName(name), createdAt: Date.now() }
    await this.db.profiles.add(profile)
    return profile
  }

  async renameProfile(id: string, name: string): Promise<void> {
    await this.db.profiles.update(id, { name: cleanName(name), updatedAt: Date.now() })
  }

  /** With everything that belongs to it. Songs and patterns stay, since all profiles share them. */
  async deleteProfile(id: string): Promise<void> {
    await this.db.transaction('rw', [...TABLE_NAMES, 'takes', 'sounds'], async () => {
      const others = currentProfiles(await this.db.profiles.toArray()).filter((p) => p.id !== id)
      if (others.length === 0) throw new Error('This is the only profile. Add another one first.')
      await this.db.profiles.update(id, { deleted: true, updatedAt: Date.now() })
      for (const name of OWNED) await this.db.table<Row>(name).filter((row) => row.profileId === id).delete()
      await this.deleteTakes(await this.db.takes.filter((t) => t.profileId === id).primaryKeys())
    })
  }

  async addAttempt(attempt: NewAttempt): Promise<void> {
    const deviceId = await this.deviceId()
    await this.db.attempts.add({ ...attempt, id: crypto.randomUUID(), deviceId, at: Date.now() })
  }

  attempts(profileId: string, module: string, exercise: string): Promise<Attempt[]> {
    return this.db.attempts.where({ profileId, module, exercise }).toArray()
  }

  deleteAttempts(ids: readonly string[]): Promise<void> {
    return this.markDeleted('attempts', ids)
  }

  /** Leaves only a marker, without which a sync would bring the row back. No query by profile finds it. */
  private async markDeleted(table: 'attempts' | 'ratings' | 'sessions', ids: readonly string[]): Promise<void> {
    await this.db.table(table).bulkPut(ids.map((id) => ({ id, deleted: true })))
  }

  async settings(profileId: string, exercise: string): Promise<QuizSettings | undefined> {
    return (await this.db.settings.get([profileId, exercise]))?.settings
  }

  async saveSettings(profileId: string, exercise: string, settings: QuizSettings): Promise<void> {
    // Only a real change may win over the other device's settings.
    if (same(await this.settings(profileId, exercise), settings)) return
    await this.db.settings.put({ profileId, exercise, settings, updatedAt: Date.now() })
  }

  /** The instrument sound suits the speakers in use, so it is kept per device. */
  async tone(): Promise<Tone> {
    const saved = (await this.db.local.get('tone'))?.value
    return TONES.find((t) => t.id === saved)?.id ?? 'pluck'
  }

  async saveTone(tone: Tone): Promise<void> {
    await this.db.local.put({ key: 'tone', value: tone })
  }

  async addRating(rating: Omit<Rating, 'id' | 'deviceId' | 'at'>): Promise<void> {
    const at = Date.now()
    const deviceId = await this.deviceId()
    await this.db.ratings.add({ ...rating, id: crypto.randomUUID(), deviceId, at })
  }

  async ratings(profileId: string, module: string, itemId?: string): Promise<Rating[]> {
    const found = await this.db.ratings.where(itemId ? { profileId, module, itemId } : { profileId, module }).toArray()
    return found.sort((a, b) => a.at - b.at)
  }

  deleteRating(id: string): Promise<void> {
    return this.markDeleted('ratings', [id])
  }

  async preference<T>(profileId: string, key: string, fallback: T): Promise<T> {
    const saved = await this.db.preferences.get([profileId, key])
    return saved ? (saved.value as T) : fallback
  }

  async savePreference(profileId: string, key: string, value: unknown): Promise<void> {
    if (same(await this.preference(profileId, key, undefined), value)) return
    await this.db.preferences.put({ profileId, key, value, updatedAt: Date.now() })
  }

  /** Goals are preferences, so that they sync. A removed one stays as null, or a sync would bring it back. */
  goal(profileId: string, activityId: string): Promise<Goal | null> {
    return this.preference<Goal | null>(profileId, `goal/${activityId}`, null)
  }

  saveGoal(profileId: string, activityId: string, goal: Goal | null): Promise<void> {
    return this.savePreference(profileId, `goal/${activityId}`, goal)
  }

  /** By activity id, such as "song/…" */
  async goals(profileId: string): Promise<Map<string, Goal>> {
    const rows = await this.db.preferences.where('[profileId+key]').between([profileId, 'goal/'], [profileId, 'goal/\uffff']).toArray()
    return new Map(rows.flatMap((r) => (r.value ? [[r.key.slice('goal/'.length), r.value as Goal] as const] : [])))
  }

  /** Every answer of a profile, from all quizzes */
  allAttempts(profileId: string): Promise<Attempt[]> {
    return this.db.attempts.where('[profileId+module+exercise]').between([profileId, '', ''], [profileId, '\uffff', '\uffff']).toArray()
  }

  /** Settings that depend on this computer, such as which keyboard is plugged in. */
  async localSetting<T>(key: string, fallback: T): Promise<T> {
    const saved = await this.db.local.get(key)
    return saved ? (JSON.parse(saved.value) as T) : fallback
  }

  async saveLocalSetting(key: string, value: unknown): Promise<void> {
    await this.db.local.put({ key, value: JSON.stringify(value) })
  }

  /** Where a linked file is on this device. */
  filePath(fileId: string): Promise<string | null> {
    return this.localSetting<string | null>(`file/${fileId}`, null)
  }

  saveFilePath(fileId: string, path: string): Promise<void> {
    return this.saveLocalSetting(`file/${fileId}`, path)
  }

  async forgetFile(fileId: string): Promise<void> {
    await this.db.local.delete(`file/${fileId}`)
  }

  async filePaths(): Promise<{ id: string; path: string }[]> {
    const rows = await this.db.local.where('key').startsWith('file/').toArray()
    return rows.map((r) => ({ id: r.key.slice('file/'.length), path: JSON.parse(r.value) as string }))
  }

  /** The id for a file, which stays the same if it was linked before. */
  async linkFile(path: string): Promise<string> {
    const known = (await this.filePaths()).find((f) => f.path.toLowerCase() === path.toLowerCase())
    if (known) return known.id
    const id = crypto.randomUUID()
    await this.saveFilePath(id, path)
    return id
  }

  /** Every file that a song, lick or backing track needs, by its id, whether or not it is here. Several licks may share one. */
  async usedFiles(): Promise<Map<string, { name: string; title: string }>> {
    const used = new Map<string, { name: string; title: string }>()
    for (const { source, title, deleted } of (await this.db.media.toArray()).sort((a, b) => a.createdAt - b.createdAt)) {
      if (!deleted && 'fileId' in source && !used.has(source.fileId)) used.set(source.fileId, { name: source.name, title: title || source.name })
    }
    return used
  }

  /** Files used by songs, licks or backing tracks from another device that are not linked here yet, by lower-case name. */
  async unlinkedFiles(): Promise<Map<string, string[]>> {
    const here = new Set((await this.filePaths()).map((f) => f.id))
    const found = new Map<string, string[]>()
    for (const { source, deleted } of await this.db.media.toArray()) {
      if (deleted || !('fileId' in source) || here.has(source.fileId)) continue
      const name = source.name.toLowerCase()
      found.set(name, [...new Set([...(found.get(name) ?? []), source.fileId])])
    }
    return found
  }

  async customPatterns(): Promise<CustomPattern[]> {
    const all = await this.db.patterns.toArray()
    return all.filter((p) => !p.deleted).sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Throws a readable error if the pattern cannot be played. */
  async savePattern(pattern: CustomPattern): Promise<void> {
    customToPattern(pattern)
    await this.db.patterns.put({ ...pattern, name: pattern.name.trim(), updatedAt: Date.now() })
  }

  /** With its recordings, like a song. */
  async deletePattern(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.patterns, this.db.takes, this.db.sounds, async () => {
      await this.db.patterns.update(id, { deleted: true, updatedAt: Date.now() })
      await this.deleteTakes(await this.db.takes.where({ itemId: customId(id) }).primaryKeys())
    })
  }

  async strums(): Promise<SavedStrum[]> {
    return (await this.db.strums.toArray()).filter((s) => !s.deleted).sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Throws a readable error if it cannot be played. */
  async saveStrum(strum: SavedStrum): Promise<void> {
    checkStrum(strum)
    await this.db.strums.put({ ...strum, name: cleanName(strum.name), updatedAt: Date.now() })
  }

  async deleteStrum(id: string): Promise<void> {
    await this.db.strums.update(id, { deleted: true, updatedAt: Date.now() })
  }

  async media(kind: MediaKind): Promise<MediaItem[]> {
    return (await this.db.media.toArray()).filter((m) => m.kind === kind && !m.deleted)
  }

  /** Adds or updates an item. */
  async saveMedia(item: MediaItem): Promise<MediaItem> {
    checkSection(item.start, item.end)
    const saved = { ...item, title: item.title.trim(), folder: cleanFolder(item.folder), updatedAt: Date.now() }
    await this.db.media.put(saved)
    return saved
  }

  /** Its recordings go too, since there is no other way to reach them. */
  async deleteMedia(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.media, this.db.takes, this.db.sounds, async () => {
      await this.db.media.update(id, { deleted: true, updatedAt: Date.now() })
      await this.deleteTakes(await this.db.takes.where('itemId').anyOf(INSTRUMENTS.map((i) => resultId(i.id, id))).primaryKeys())
    })
  }

  /** Newest first. */
  async takes(profileId: string, itemId: string): Promise<Take[]> {
    return (await this.db.takes.where({ profileId, itemId }).toArray()).sort((a, b) => b.at - a.at)
  }

  /** Also removes older recordings of the same item that were not marked to keep. */
  async addTake(take: Take, blob: Blob): Promise<void> {
    await this.db.transaction('rw', this.db.takes, this.db.sounds, async () => {
      await this.db.takes.add(take)
      await this.db.sounds.add({ id: take.id, blob })
      await this.deleteTakes(outdated(await this.takes(take.profileId, take.itemId)).map((t) => t.id))
    })
  }

  async updateTake(id: string, change: Partial<Pick<Take, 'shift' | 'scores' | 'kept'>>): Promise<void> {
    await this.db.takes.update(id, change)
  }

  async deleteTakes(ids: string[]): Promise<void> {
    await this.db.transaction('rw', this.db.takes, this.db.sounds, async () => {
      await this.db.takes.bulkDelete(ids)
      await this.db.sounds.bulkDelete(ids)
    })
  }

  async sound(takeId: string): Promise<Blob> {
    const found = await this.db.sounds.get(takeId)
    if (!found) throw new Error('This recording is no longer there.')
    return found.blob
  }

  /** Which module every song, lick and backing track belongs to, also deleted ones */
  async mediaKinds(): Promise<Map<string, MediaKind>> {
    return new Map((await this.db.media.toArray()).map((m) => [m.id, m.kind]))
  }

  async renameFolder(kind: MediaKind, from: string, to: string): Promise<void> {
    await this.db.media.filter((m) => m.kind === kind).modify((m) => {
      const folder = moveFolder(m.folder, from, to)
      if (folder !== m.folder) Object.assign(m, { folder, updatedAt: Date.now() })
    })
  }

  async setlists(): Promise<Setlist[]> {
    const all = await this.db.setlists.toArray()
    return all.filter((s) => !s.deleted).sort((a, b) => a.name.localeCompare(b.name))
  }

  async saveSetlist(list: Setlist): Promise<void> {
    await this.db.setlists.put({ ...list, name: cleanName(list.name), updatedAt: Date.now() })
  }

  async deleteSetlist(id: string): Promise<void> {
    await this.db.setlists.update(id, { deleted: true, updatedAt: Date.now() })
  }

  async addPlay(play: Omit<Play, 'id' | 'deviceId' | 'at'>): Promise<void> {
    const at = Date.now()
    const deviceId = await this.deviceId()
    await this.db.plays.add({ ...play, id: crypto.randomUUID(), deviceId, at })
  }

  plays(profileId: string): Promise<Play[]> {
    return this.db.plays.where({ profileId }).toArray()
  }

  async templates(instrument: InstrumentId = 'guitar'): Promise<SessionTemplate[]> {
    return withStarters(await this.db.templates.toArray(), instrument)
  }

  /** Throws a readable error if the template cannot be used. */
  async saveTemplate(template: SessionTemplate): Promise<void> {
    checkTemplate(template)
    await this.db.templates.put({ ...template, name: template.name.trim(), updatedAt: Date.now() })
  }

  /** The whole template is kept, since a starter may not have been saved before. */
  async deleteTemplate(template: SessionTemplate): Promise<void> {
    await this.db.templates.put({ ...template, deleted: true, updatedAt: Date.now() })
  }

  /** Called again after each activity, so little is lost if the app closes. */
  async saveSession(session: Omit<SessionRecord, 'deviceId'>): Promise<void> {
    await this.db.sessions.put({ ...session, deviceId: await this.deviceId() })
  }

  /** Newest first. */
  async sessions(profileId: string): Promise<SessionRecord[]> {
    return (await this.db.sessions.where({ profileId }).toArray()).sort((a, b) => b.startedAt - a.startedAt)
  }

  /** Answers and scores given during it stay. */
  deleteSession(id: string): Promise<void> {
    return this.markDeleted('sessions', [id])
  }

  async customProgressions(): Promise<string[]> {
    const all = (await this.db.progressions.toArray()).filter((p) => !p.deleted)
    // Two devices may have added the same one before syncing.
    return [...new Set(all.sort((a, b) => a.createdAt - b.createdAt).map((p) => p.text))]
  }

  /** Validates and stores a progression, returning its normalised text. */
  async addProgression(input: string): Promise<string> {
    const chords = parseProgression(input)
    const text = chords.map((c) => c.text).join(' -> ')
    const signature = soundSignature(chords)
    for (const other of [...PROGRESSIONS.map((p) => p.id), ...(await this.customProgressions())]) {
      const parsed = parseProgression(other)
      if (soundSignature(parsed) === signature) {
        throw new Error(`That sounds the same as ${progressionLabel(parsed)}, which is already in the list`)
      }
    }
    await this.db.progressions.add({ id: crypto.randomUUID(), text, createdAt: Date.now() })
    return text
  }

  /** Also a second copy that came from another device. */
  async deleteProgression(text: string): Promise<void> {
    await this.db.progressions.filter((p) => p.text === text).modify({ deleted: true })
  }

  /** Everything that syncs, which is all but the facts about this device. */
  async allTables(): Promise<Tables> {
    return this.db.transaction('r', TABLE_NAMES, async () =>
      Object.fromEntries(await Promise.all(TABLE_NAMES.map(async (name) => [name, await this.db.table<Row>(name).toArray()]))) as Tables)
  }

  /** Adds what another device has. Either all of it is saved or none. */
  async receive(theirs: Tables): Promise<Received> {
    return this.db.transaction('rw', [...TABLE_NAMES, 'takes', 'sounds'], async () => {
      const mine = await this.allTables()
      const merged = mergeTables(mine, theirs)
      const news = {} as Record<(typeof TABLE_NAMES)[number], number>
      for (const name of TABLE_NAMES) {
        const table = this.db.table<Row, string | string[]>(name)
        const key = (row: Row) => { const parts = keyOf(name, row); return parts.length === 1 ? parts[0]! : parts }
        const before = new Set(mine[name])
        const known = new Set(mine[name].map((row) => String(key(row))))
        const kept = new Set(merged[name].map((row) => String(key(row))))
        const different = merged[name].filter((row) => !before.has(row))
        news[name] = name === 'media' ? different.length : different.filter((row) => !row.deleted && !known.has(String(key(row)))).length
        // Settings move to another key when their profile is joined to another.
        await table.bulkDelete(mine[name].map(key).filter((k) => !kept.has(String(k))))
        await table.bulkPut(different)
      }
      // Recordings do not sync, but they do follow their profile when it is joined to another.
      const find = profileFinder(merged.profiles as unknown as Profile[])
      await this.db.takes.toCollection().modify((take) => { take.profileId = find(take.profileId) })
      // They go along with what was deleted on the other device.
      const gone = new Set([...merged.profiles, ...merged.media].filter((row) => row.deleted).map((row) => row.id))
      for (const p of merged.patterns) if (p.deleted) gone.add(customId(p.id as string))
      await this.deleteTakes(await this.db.takes.filter((t) => gone.has(t.profileId) || gone.has(songIdOf(t.itemId))).primaryKeys())
      return { results: news.attempts + news.ratings + news.plays, songs: news.media }
    })
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function cleanName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a name')
  return trimmed
}
