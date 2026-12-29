/** Combines what two devices have saved. The result does not depend on which device does it, or how often. */

export type Row = Record<string, unknown>

export interface ProfileRow {
  id: string
  name: string
  createdAt: number
  /** Missing until the profile is first changed */
  updatedAt?: number
  /** Set when this turned out to be the same person as another profile. Kept so that older copies still find it. */
  mergedInto?: string
  /** Kept as a marker, so that a later sync does not bring the profile back */
  deleted?: boolean
}

const number = (value: unknown) => (typeof value === 'number' ? value : 0)
const changed = (row: Row) => number(row.updatedAt ?? row.createdAt)
/** Written once and never changed */
const fixed = () => 0

/** What identifies a row, and which of two versions of it is newer. With `final`, a deleted row stays deleted whatever its age. */
const TABLES = {
  profiles: { key: ['id'], age: changed, final: true },
  attempts: { key: ['id'], age: fixed, final: true },
  ratings: { key: ['id'], age: fixed, final: true },
  plays: { key: ['id'], age: fixed },
  // Saved again after every activity.
  sessions: { key: ['id'], age: (row: Row) => number(row.endedAt), final: true },
  settings: { key: ['profileId', 'exercise'], age: changed },
  preferences: { key: ['profileId', 'key'], age: changed },
  progressions: { key: ['id'], age: fixed, final: true },
  patterns: { key: ['id'], age: changed },
  strums: { key: ['id'], age: changed },
  media: { key: ['id'], age: changed },
  setlists: { key: ['id'], age: changed },
  templates: { key: ['id'], age: changed },
} satisfies Record<string, { key: string[]; age: (row: Row) => number; final?: boolean }>

export type TableName = keyof typeof TABLES
export type Tables = Record<TableName, Row[]>
export const TABLE_NAMES = Object.keys(TABLES) as TableName[]

export const keyOf = (table: TableName, row: Row): string[] => TABLES[table].key.map((field) => row[field] as string)

export const profilesOf = (tables: Tables) => tables.profiles as unknown as ProfileRow[]

/** Finds the profile that now stands for each one. */
export function profileFinder(profiles: readonly ProfileRow[]): (id: string) => string {
  const next = new Map(profiles.map((p) => [p.id, p.mergedInto]))
  return (start) => {
    const path = [start]
    for (;;) {
      const to = next.get(path.at(-1)!)
      if (!to || !next.has(to)) return path.at(-1)!
      // Two devices may each have joined the same pair the other way round.
      if (path.includes(to)) return path.slice(path.indexOf(to)).sort()[0]!
      path.push(to)
    }
  }
}

/** The profiles to show: those that were not deleted or joined to another. */
export function currentProfiles<T extends ProfileRow>(profiles: readonly T[]): T[] {
  const find = profileFinder(profiles)
  return profiles.filter((p) => !p.deleted && find(p.id) === p.id)
}

const text = (row: Row) => JSON.stringify(Object.entries(row).sort(([a], [b]) => (a < b ? -1 : 1)))

function newest(table: TableName, rows: readonly Row[]): Row[] {
  const { age, final = false }: { age: (row: Row) => number; final?: boolean } = TABLES[table]
  const found = new Map<string, Row>()
  for (const row of rows) {
    const key = JSON.stringify(keyOf(table, row))
    const other = found.get(key)
    if (final && other && Boolean(row.deleted) !== Boolean(other.deleted)) {
      if (row.deleted) found.set(key, row)
      continue
    }
    const difference = other ? age(row) - age(other) : 1
    // Without dates to go by, both devices still have to pick the same one.
    if (difference > 0 || (difference === 0 && age !== fixed && text(row) > text(other!))) found.set(key, row)
  }
  return [...found.values()]
}

/** Rows that stay as they are in `mine` are returned as the same objects. */
export function mergeTables(mine: Tables, theirs: Tables): Tables {
  const profiles = newest('profiles', [...mine.profiles, ...theirs.profiles])
  const find = profileFinder(profiles as unknown as ProfileRow[])
  const settle = (row: Row) => {
    if (typeof row.profileId !== 'string') return row
    const profileId = find(row.profileId)
    return profileId === row.profileId ? row : { ...row, profileId }
  }
  const gone = new Set(profiles.filter((p) => p.deleted).map((p) => p.id))
  const merged = { profiles } as Tables
  for (const table of TABLE_NAMES) {
    if (table !== 'profiles') merged[table] = newest(table, [...mine[table], ...theirs[table]].map(settle).filter((row) => !gone.has(row.profileId)))
  }
  return merged
}

/** Profiles that each device has and the other has never seen. Some of them may be the same person. */
export function unknownProfiles(mine: Tables, theirs: Tables): { mine: ProfileRow[]; theirs: ProfileRow[] } {
  const missing = (from: Tables, to: Tables) => {
    const known = new Set(to.profiles.map((p) => p.id))
    return currentProfiles(profilesOf(from)).filter((p) => !known.has(p.id))
  }
  return { mine: missing(mine, theirs), theirs: missing(theirs, mine) }
}

/** Marks two profiles as one person. The older profile stays, with its name. */
export function joinProfiles(tables: Tables, a: ProfileRow, b: ProfileRow, now: number): Tables {
  const [stays, goes] = a.createdAt < b.createdAt || (a.createdAt === b.createdAt && a.id < b.id) ? [a, b] : [b, a]
  const joined: ProfileRow = { ...goes, mergedInto: stays.id, updatedAt: Math.max(now, (goes.updatedAt ?? goes.createdAt) + 1) }
  return { ...tables, profiles: [...tables.profiles.filter((p) => p.id !== goes.id && p.id !== stays.id), { ...stays }, { ...joined }] }
}

export interface Snapshot {
  app: 'guitar-trainer'
  version: 1
  savedAt: number
  tables: Tables
}

export const makeSnapshot = (tables: Tables, savedAt: number): Snapshot => ({ app: 'guitar-trainer', version: 1, savedAt, tables })

/** Checks data from a file or another device before anything is done with it. */
export function readSnapshot(data: unknown): Snapshot {
  const found = data as Partial<Snapshot> | null
  if (typeof found !== 'object' || found?.app !== 'guitar-trainer' || typeof found.tables !== 'object') {
    throw new Error('This does not hold Guitar Trainer progress.')
  }
  if (found.version !== 1) throw new Error('This comes from a newer version of Guitar Trainer. Update the app on this device first.')
  const tables = {} as Tables
  for (const table of TABLE_NAMES) {
    const rows: unknown = found.tables![table] ?? []
    const usable = Array.isArray(rows) && rows.every((row: unknown) =>
      typeof row === 'object' && row !== null && keyOf(table, row as Row).every((part) => typeof part === 'string'))
    if (!usable) throw new Error('This Guitar Trainer progress is damaged and cannot be used.')
    tables[table] = rows as Row[]
  }
  return { app: 'guitar-trainer', version: 1, savedAt: number(found.savedAt), tables }
}
