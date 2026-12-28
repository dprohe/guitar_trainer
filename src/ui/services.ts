import { AudioEngine } from '../audio/engine'
import { Repository } from '../data/repository'

export const repository = new Repository()

let engine: AudioEngine | undefined
/** Created on first use, because browsers expect a click before audio starts. */
export function audio(): AudioEngine {
  engine ??= new AudioEngine()
  return engine
}
export function stopAudio(): void {
  engine?.stop()
}

/** The engine if any sound has been played yet. */
export const currentAudio = () => engine

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
