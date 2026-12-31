import type { DrumKind } from '../events'
import type { DrumPart } from './drums'

export type Head = 'round' | 'x' | 'circle' | 'diamond' | 'triangle'
export const HEADS: readonly { id: Head; name: string }[] = [
  { id: 'round', name: 'Round' }, { id: 'x', name: 'Cross' }, { id: 'circle', name: 'Cross in a circle' },
  { id: 'diamond', name: 'Diamond' }, { id: 'triangle', name: 'Triangle' },
]
/** Where a drum is written. `line` counts lines and spaces down from the top line of the staff, which is 0. */
export interface Place { line: number; head: Head }

/** From high to low on the staff, as drums are usually written. Books differ, so every place can be changed. */
export const DRUM_KINDS: readonly ({ id: DrumKind; name: string } & Place)[] = [
  { id: 'china', name: 'China cymbal', line: -4, head: 'circle' }, { id: 'splash', name: 'Splash cymbal', line: -3, head: 'diamond' },
  { id: 'crash2', name: 'Second crash cymbal', line: -3, head: 'x' }, { id: 'crash', name: 'Crash cymbal', line: -2, head: 'x' },
  { id: 'open', name: 'Open hi-hat', line: -1, head: 'x' }, { id: 'hat', name: 'Closed hi-hat', line: -1, head: 'x' },
  { id: 'ride', name: 'Ride cymbal', line: 0, head: 'x' }, { id: 'bell', name: 'Bell of the ride', line: 0, head: 'diamond' },
  { id: 'tom1', name: 'High tom', line: 1, head: 'round' }, { id: 'tom2', name: 'Middle tom', line: 2, head: 'round' },
  { id: 'snare', name: 'Snare', line: 3, head: 'round' }, { id: 'rim', name: 'Cross-stick', line: 3, head: 'x' },
  { id: 'tom3', name: 'Floor tom', line: 5, head: 'round' }, { id: 'tom4', name: 'Second floor tom', line: 6, head: 'round' },
  { id: 'kick', name: 'Bass drum', line: 7, head: 'round' }, { id: 'pedal', name: 'Hi-hat with the foot', line: 9, head: 'x' },
]
export const drumKind = (id: DrumKind) => DRUM_KINDS.find((d) => d.id === id)!

/** The user's own way of writing drums, and which ones there are. Only what differs from the usual is kept. */
export interface DrumKey {
  places: Partial<Record<DrumKind, Place>>
  /** Not in the user's kit */
  missing: readonly DrumKind[]
}
/** Most kits have one crash, three toms and no other cymbals. */
export const USUAL_KEY: DrumKey = { places: {}, missing: ['china', 'splash', 'crash2', 'tom4'] }
/** Nothing can be played without these. */
export const ALWAYS: readonly DrumKind[] = ['snare', 'kick']

export const placeOf = (key: DrumKey, drum: DrumKind): Place => key.places[drum] ?? drumKind(drum)
export const inKit = (key: DrumKey, drum: DrumKind) => !key.missing.includes(drum)

export function setPlace(key: DrumKey, drum: DrumKind, place: Place): DrumKey {
  const usual = drumKind(drum)
  const places = { ...key.places, [drum]: { line: place.line, head: place.head } }
  if (usual.line === place.line && usual.head === place.head) delete places[drum]
  return { ...key, places }
}

export const LOWEST_LINE = 12
export const HIGHEST_LINE = -5
/** Such as "Line 4" or "Space 1", counted from the bottom as musicians do */
export function lineName(line: number): string {
  if (line >= 0 && line <= 8) return line % 2 === 0 ? `Line ${5 - line / 2}` : `Space ${(9 - line) / 2}`
  const above = line < 0
  const steps = above ? -line : line - 8
  const side = above ? 'above' : 'below'
  if (steps === 1) return `Just ${side} the staff`
  const ledger = Math.floor(steps / 2)
  return steps % 2 === 0 ? `Extra line ${ledger} ${side}` : `${above ? 'Above' : 'Below'} extra line ${ledger} ${side}`
}

/** An open hi-hat has a circle above it, unless its notehead already has one. */
const hasCircleAbove = (drum: DrumKind, head: Head) => drum === 'open' && head !== 'circle'
export const circleAbove = (key: DrumKey, drum: DrumKind) => hasCircleAbove(drum, placeOf(key, drum).head)
/** Such as "Cross", or "Cross, circle above" for an open hi-hat */
export const headName = (drum: DrumKind, head: Head) => `${HEADS.find((h) => h.id === head)!.name}${hasCircleAbove(drum, head) ? ', circle above' : ''}`

/** Drums that would look the same. With a circle above it, an open hi-hat may share a place with the closed one. */
export function sameLooking(key: DrumKey): DrumKind[][] {
  const seen = new Map<string, DrumKind[]>()
  for (const { id } of DRUM_KINDS) {
    if (!inKit(key, id) || circleAbove(key, id)) continue
    const { line, head } = placeOf(key, id)
    seen.set(`${line}/${head}`, [...(seen.get(`${line}/${head}`) ?? []), id])
  }
  return [...seen.values()].filter((group) => group.length > 1)
}

/** What to play in place of a drum that is not there, best first. Without any, the note is left out. */
const INSTEAD: Partial<Record<DrumKind, readonly DrumKind[]>> = {
  china: ['crash2', 'crash', 'ride'], splash: ['crash', 'crash2', 'ride'], crash2: ['crash', 'ride'], crash: ['crash2', 'china', 'ride'],
  bell: ['ride', 'hat'], ride: ['hat', 'crash'], hat: ['ride'], open: ['hat', 'ride'], rim: ['snare'],
  tom1: ['tom2', 'tom3', 'snare'], tom2: ['tom1', 'tom3', 'snare'], tom3: ['tom4', 'tom2', 'tom1', 'snare'], tom4: ['tom3', 'tom2', 'snare'],
}
export function forKit(part: DrumPart, key: DrumKey): DrumPart {
  const seen = new Set<string>()
  const hits = part.hits.flatMap((hit) => {
    const drum = [hit.drum, ...(INSTEAD[hit.drum] ?? [])].find((d) => inKit(key, d))
    // Two drums may have become one.
    if (!drum || seen.has(`${hit.beat}/${drum}`)) return []
    seen.add(`${hit.beat}/${drum}`)
    return [{ ...hit, drum }]
  })
  return { ...part, hits }
}
