import type { Backing } from '../backing/backing'
import { INSTRUMENTS, type ForInstrument, type InstrumentId } from '../instrument'

export type MediaKind = 'song' | 'lick' | 'improv'

export type MediaSource =
  | { type: 'youtube'; videoId: string }
  /** Where the file is differs per device, so that is stored apart, under this id */
  | { type: 'audio' | 'tab'; fileId: string; name: string }
  /** Made by the app while playing; the item's BPM is its tempo */
  | { type: 'backing'; backing: Backing }

export interface BarRange {
  from: number
  to: number
}

/** A web page that goes with a song, such as its lyrics or chords */
export interface Reference {
  url: string
  /** Open it by itself when the song starts */
  open: boolean
}

export interface MediaItem {
  id: string
  kind: MediaKind
  title: string
  artist: string
  genre: string
  tags: string[]
  /** Path such as "Rock/Seventies"; empty for the top level */
  folder: string
  /** Beats per minute, if known */
  bpm: number | null
  source: MediaSource
  /** Part to play, in seconds; null means the very start or end */
  start: number | null
  end: number | null
  /** For tabs, the bars to play (first is 1) in place of times; null or missing means all */
  bars?: BarRange | null
  /** What the user plays it on. Missing on everything from before there was a choice, which is for guitar. */
  instruments?: readonly InstrumentId[]
  /** For tabs, the part that is shown on guitar */
  track?: number
  /** The same for other instruments */
  tracks?: Partial<Record<InstrumentId, number>>
  reference?: Reference | null
  /** The song a lick was taken from */
  parentId?: string
  createdAt: number
  updatedAt: number
  /** Kept as a marker so that a later sync does not bring the item back */
  deleted?: boolean
}

const instrumentsOf = (item: MediaItem) => item.instruments ?? ['guitar']
export const isFor = (item: MediaItem, instrument: InstrumentId) => instrumentsOf(item).includes(instrument)
/** At least one always stays. */
export function setFor(item: MediaItem, instrument: InstrumentId, on: boolean): MediaItem {
  const instruments = INSTRUMENTS.map((i) => i.id).filter((id) => (id === instrument ? on : isFor(item, id)))
  return instruments.length > 0 ? { ...item, instruments } : item
}

export const trackOf = (item: MediaItem, instrument: InstrumentId) => (instrument === 'guitar' ? item.track : item.tracks?.[instrument])
export const withTrack = (item: MediaItem, instrument: InstrumentId, track: number): MediaItem =>
  (instrument === 'guitar' ? { ...item, track } : { ...item, tracks: { ...item.tracks, [instrument]: track } })

export interface Setlist extends ForInstrument {
  id: string
  name: string
  itemIds: string[]
  updatedAt: number
  deleted?: boolean
}

/** Changes only when something else has to be loaded. */
export const sourceKey = (source: MediaSource) => (
  source.type === 'youtube' ? source.videoId : source.type === 'backing' ? 'backing' : source.fileId)

export const MIN_SECTION = 0.5

/** Accepts "83", "1:23", "1:23.5" and "1:02:03". Empty means null. */
export function parseTime(text: string): number | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  if (!/^(\d+:){0,2}\d+(\.\d+)?$/.test(trimmed)) throw new Error(`"${trimmed}" is not a time. Use minutes and seconds, like 1:23.5.`)
  return trimmed.split(':').reduce((total, part) => total * 60 + Number(part), 0)
}

export function formatTime(seconds: number, decimals = 2): string {
  const scale = 10 ** decimals
  const parts = Math.round(seconds * scale)
  const whole = Math.floor(parts / scale)
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
  const two = (n: number) => String(n).padStart(2, '0')
  const rest = String(parts % scale).padStart(decimals, '0').replace(/0+$/, '')
  const fraction = rest && `.${rest}`
  return (h ? `${h}:${two(m)}` : String(m)) + `:${two(s)}${fraction}`
}

const VIDEO_ID = /^[\w-]{11}$/

/** Understands the usual kinds of YouTube link, including a start time, or a bare video id. */
export function parseYouTube(text: string): { videoId: string; start: number | null } {
  const input = text.trim()
  const problem = new Error('That is not a YouTube link. Copy it from the address bar or the Share button.')
  if (VIDEO_ID.test(input)) return { videoId: input, start: null }
  let url: URL
  try {
    url = new URL(/^https?:\/\//.test(input) ? input : `https://${input}`)
  } catch {
    throw problem
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const path = url.pathname.split('/').filter(Boolean)
  let id: string | null | undefined
  if (host === 'youtu.be') id = path[0]
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = path[0] === 'watch' ? url.searchParams.get('v')
      : ['shorts', 'embed', 'live', 'v'].includes(path[0] ?? '') ? path[1] : undefined
  }
  if (!id || !VIDEO_ID.test(id)) throw problem
  const time = url.searchParams.get('t') ?? url.searchParams.get('start') ?? ''
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(time)
  const start = m && time ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
  return { videoId: id, start: start || null }
}

/** Completes a web address such as "example.com/song". Empty means null. Other kinds of link could start something on the device. */
export function parseWebLink(text: string): string | null {
  const input = text.trim()
  if (!input) return null
  let url: URL | undefined
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(input) ? input : `https://${input}`)
  } catch { /* Reported below */ }
  if (!url || !/^https?:$/.test(url.protocol) || !url.hostname.includes('.') || /\s/.test(input)) {
    throw new Error('That is not a link to a web page. Copy it from the address bar of the browser.')
  }
  return url.href
}

/** What to call a link: the site it leads to. Undefined if it is not safe to open, which only a changed backup or sync could cause. */
export function siteOf(link: string): string | undefined {
  try {
    const url = parseWebLink(link)
    return url ? new URL(url).hostname.replace(/^www\./, '') : undefined
  } catch {
    return undefined
  }
}

export const youTubeLink = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`

export function checkSection(start: number | null, end: number | null): void {
  if (end !== null && end - (start ?? 0) < MIN_SECTION) {
    throw new Error(`The end must be at least ${MIN_SECTION} seconds after the start.`)
  }
}

/** Either end may be left empty. Null means the whole song. */
export function parseBars(from: string, to: string, total: number): BarRange | null {
  const read = (text: string, fallback: number) => {
    const trimmed = text.trim()
    if (!trimmed) return fallback
    const bar = Number(trimmed)
    if (!/^\d+$/.test(trimmed) || bar < 1 || bar > total) throw new Error(`Bars are whole numbers from 1 to ${total}.`)
    return bar
  }
  const range = { from: read(from, 1), to: read(to, total) }
  if (range.to < range.from) throw new Error('The last bar cannot be before the first.')
  return from.trim() || to.trim() ? range : null
}

/** Tidies "Rock / /Blues/" into "Rock/Blues". */
export const cleanFolder = (path: string) =>
  path.split('/').map((p) => p.trim()).filter(Boolean).join('/')

export const cleanTags = (text: string) =>
  [...new Set(text.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))]

export const isInside = (path: string, folder: string) =>
  folder === '' || path === folder || path.startsWith(`${folder}/`)

/** Names of the folders directly inside `current`. */
export function subfolders(paths: readonly string[], current: string): string[] {
  const depth = current ? current.split('/').length : 0
  const names = paths.filter((p) => p !== current && isInside(p, current)).map((p) => p.split('/')[depth]!)
  return [...new Set(names)].filter(Boolean).sort((a, b) => a.localeCompare(b))
}

/** The new path of something inside a folder that is being renamed or moved. */
export const moveFolder = (path: string, from: string, to: string) =>
  isInside(path, from) ? cleanFolder(to + path.slice(from.length)) : path

export interface MediaRow {
  item: MediaItem
  lastPlayed: number | null
  /** Percent of full speed */
  speed: number
  /** Average of the latest scores */
  score: number | null
}

export type SortKey = 'instrument' | 'title' | 'artist' | 'genre' | 'bpm' | 'lastPlayed' | 'speed' | 'score'

export interface View {
  /** Everything if missing */
  instrument?: InstrumentId | undefined
  folder: string
  search: string
  tag: string
  sort: SortKey
  descending: boolean
}

/** Items in the open folder, or everything below it while searching or filtering. */
export function visibleRows(rows: readonly MediaRow[], view: View): MediaRow[] {
  const words = view.search.toLowerCase().split(/\s+/).filter(Boolean)
  const found = rows.filter(({ item }) => {
    if (view.instrument && !isFor(item, view.instrument)) return false
    if (words.length === 0 && !view.tag) return item.folder === view.folder
    const text = [item.title, item.artist, item.genre, item.folder, ...item.tags].join(' ').toLowerCase()
    return isInside(item.folder, view.folder) && words.every((w) => text.includes(w))
      && (!view.tag || item.tags.includes(view.tag))
  })
  const value = (r: MediaRow): string | number | null => {
    switch (view.sort) {
      case 'title': case 'artist': case 'genre': return r.item[view.sort] || null
      // In the order of the list of instruments, and what is for several of them in between
      case 'instrument': return INSTRUMENTS.map((i) => (isFor(r.item, i.id) ? 'a' : 'b')).join('')
      case 'bpm': return r.item.bpm
      default: return r[view.sort]
    }
  }
  const direction = view.descending ? -1 : 1
  return found.sort((a, b) => {
    const [x, y] = [value(a), value(b)]
    if (x === null || y === null) {
      if (x === y) return a.item.title.localeCompare(b.item.title)
      // Never played counts as longest ago; other missing values go last.
      return view.sort === 'lastPlayed' ? (x === null ? -direction : direction) : x === null ? 1 : -1
    }
    const order = typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y)
    return order * direction || a.item.title.localeCompare(b.item.title)
  })
}
