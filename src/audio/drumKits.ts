import type { DrumKind } from '../core/events'
import files from './drumFiles.json' with { type: 'json' }

export const DRUM_KITS = [
  { id: 'unruly', name: 'Unruly Drums', about: 'Big drums that rattle a little. Soft and loud notes sound different.' },
  { id: 'musescore', name: 'MuseScore', about: 'The standard kit of MuseScore. Lighter; soft notes are only quieter.' },
] as const
export type DrumKitId = (typeof DRUM_KITS)[number]['id']
export const USUAL_KIT: DrumKitId = 'unruly'
export const isDrumKit = (id: unknown): id is DrumKitId => DRUM_KITS.some((k) => k.id === id)

/** Recordings of one drum, from soft to loud. `upTo` is the loudest note a layer is for; the last one has no limit. */
export interface Layer {
  upTo?: number
  /** They take turns, so that fast notes do not sound like a machine. `level` makes all recordings equally loud. */
  takes: readonly { file: string; level: number }[]
}
export const DRUM_FILES: Record<DrumKitId, Record<DrumKind, readonly Layer[]>> = files
export const drumFile = (kit: DrumKitId, file: string) => `/drums/${kit}/${file}.ogg`

export const layerFor = (layers: readonly Layer[], gain: number): Layer => layers.find((l) => l.upTo === undefined || gain <= l.upTo) ?? layers.at(-1)!

interface Recording { buffer: AudioBuffer; level: number }

/** The recordings of one kit. Each drum is loaded when it is first needed. */
export class DrumKit {
  private readonly loaded = new Map<string, Recording>()
  private readonly loading = new Map<DrumKind, Promise<void>>()
  private turn = 0

  constructor(readonly id: DrumKitId, private readonly context: AudioContext) {}

  /** Never fails: a drum that cannot be loaded is made by the app instead, and is tried again the next time. */
  async load(drums: Iterable<DrumKind>): Promise<void> {
    await Promise.all([...new Set(drums)].map((drum) => {
      let loading = this.loading.get(drum)
      if (!loading) {
        loading = this.fetch(drum).catch((e: unknown) => {
          console.error(e)
          this.loading.delete(drum)
        })
        this.loading.set(drum, loading)
      }
      return loading
    }))
  }

  /** The recording for a note this loud, or nothing if it is not there yet */
  pick(drum: DrumKind, gain: number): Recording | undefined {
    const { takes } = layerFor(DRUM_FILES[this.id][drum], gain)
    return this.loaded.get(takes[this.turn++ % takes.length]!.file)
  }

  private async fetch(drum: DrumKind): Promise<void> {
    await Promise.all(DRUM_FILES[this.id][drum].flatMap((l) => l.takes).map(async ({ file, level }) => {
      const response = await fetch(drumFile(this.id, file))
      if (!response.ok) throw new Error(`No recording ${file}`)
      this.loaded.set(file, { buffer: await this.context.decodeAudioData(await response.arrayBuffer()), level })
    }))
  }
}
