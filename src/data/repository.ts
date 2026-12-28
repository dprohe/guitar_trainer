import { parseProgression, progressionLabel, soundSignature } from '../core/theory/numerals'
import { PROGRESSIONS } from '../core/theory/progressions'
import type { QuizSettings } from '../core/quiz/types'
import { TONES, type Tone } from '../audio/tones'
import { TrainerDb, type Attempt, type Profile } from './db'

export type NewAttempt = Omit<Attempt, 'id' | 'deviceId' | 'at'>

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
      if (profiles.length === 0) {
        profiles = [{ id: crypto.randomUUID(), name: 'Player 1', createdAt: Date.now() }]
        await this.db.profiles.bulkAdd(profiles)
      }
      profiles.sort((a, b) => a.createdAt - b.createdAt)
      const activeId = (await this.db.local.get('activeProfile'))?.value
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
    await this.db.profiles.update(id, { name: cleanName(name) })
  }

  async addAttempt(attempt: NewAttempt): Promise<void> {
    const deviceId = await this.deviceId()
    await this.db.attempts.add({ ...attempt, id: crypto.randomUUID(), deviceId, at: Date.now() })
  }

  attempts(profileId: string, module: string, exercise: string): Promise<Attempt[]> {
    return this.db.attempts.where({ profileId, module, exercise }).toArray()
  }

  async settings(profileId: string, exercise: string): Promise<QuizSettings | undefined> {
    return (await this.db.settings.get([profileId, exercise]))?.settings
  }

  async saveSettings(profileId: string, exercise: string, settings: QuizSettings): Promise<void> {
    await this.db.settings.put({ profileId, exercise, settings })
  }

  /** The instrument sound suits the speakers in use, so it is kept per device. */
  async tone(): Promise<Tone> {
    const saved = (await this.db.local.get('tone'))?.value
    return TONES.find((t) => t.id === saved)?.id ?? 'pluck'
  }

  async saveTone(tone: Tone): Promise<void> {
    await this.db.local.put({ key: 'tone', value: tone })
  }

  async customProgressions(): Promise<string[]> {
    const all = await this.db.progressions.toArray()
    return all.sort((a, b) => a.createdAt - b.createdAt).map((p) => p.text)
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
}

function cleanName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a name')
  return trimmed
}
