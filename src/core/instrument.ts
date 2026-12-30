import type { StringedId } from './theory/fretboard'

export type InstrumentId = StringedId | 'drums' | 'piano' | 'voice'
export const hasStrings = (id: InstrumentId): id is StringedId => id === 'guitar' || id === 'bass'

export const INSTRUMENTS: readonly { id: InstrumentId; name: string }[] = [{ id: 'guitar', name: 'Guitar' }, { id: 'bass', name: 'Bass' }, { id: 'drums', name: 'Drums' }, { id: 'piano', name: 'Piano' }, { id: 'voice', name: 'Voice' }]
export const instrumentName = (id: InstrumentId) => INSTRUMENTS.find((i) => i.id === id)!.name

/** Something saved for one instrument. It is missing on everything from before there was a choice, which is for guitar. */
export interface ForInstrument {
  instrument?: Exclude<InstrumentId, 'guitar'>
}
export const instrumentOf = (saved: ForInstrument): InstrumentId => saved.instrument ?? 'guitar'
export const markFor = (id: InstrumentId): ForInstrument => (id === 'guitar' ? {} : { instrument: id })

/**
 * What the results of a song are filed under. All instruments share the list of songs, but playing one on bass says
 * nothing about playing it on guitar. For guitar it is the song's own id, as it always was.
 */
export const resultId = (instrument: InstrumentId, itemId: string) => (instrument === 'guitar' ? itemId : `${instrument}:${itemId}`)
/** Told from the id of a pattern, song or quiz that something was practiced on */
export const playedOn = (id: string): InstrumentId => INSTRUMENTS.find((i) => new RegExp(`^${i.id}[|:-]`).test(id))?.id ?? 'guitar'
/** Choices that make no sense on another instrument are remembered apart. */
export const choiceKey = (instrument: InstrumentId, key: string) => (instrument === 'guitar' ? key : `${key}/${instrument}`)
/** The song behind such an id */
export const songIdOf = (id: string) => INSTRUMENTS.reduce((left, i) => (left.startsWith(`${i.id}:`) ? left.slice(i.id.length + 1) : left), id)
