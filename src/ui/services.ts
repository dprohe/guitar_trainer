import { isDrumKit, USUAL_KIT, type DrumKitId } from '../audio/drumKits'
import { AudioEngine } from '../audio/engine'
import { Recorder, type AudioInput } from '../audio/recorder'
import { Repository } from '../data/repository'

export const repository = new Repository()

let engine: AudioEngine | undefined
let drumKit: DrumKitId = USUAL_KIT
/** The recordings used for drums. Like the guitar sound, this is kept for each device. */
export const currentDrumKit = () => drumKit
export async function loadDrumKit(): Promise<void> {
  const saved = await repository.localSetting<unknown>('drumSounds', USUAL_KIT)
  if (isDrumKit(saved)) drumKit = saved
  void engine?.setDrumKit(drumKit)
}
export function changeDrumKit(id: DrumKitId): void {
  drumKit = id
  void engine?.setDrumKit(id)
  repository.saveLocalSetting('drumSounds', id).catch(console.error)
}

/** Created on first use, because browsers expect a click before audio starts. */
export function audio(): AudioEngine {
  if (!engine) {
    engine = new AudioEngine()
    void engine.setDrumKit(drumKit)
  }
  return engine
}
export function stopAudio(): void {
  engine?.stop()
}

/** The engine if any sound has been played yet. */
export const currentAudio = () => engine

export const recorder = new Recorder()

export interface RecordingSettings {
  on: boolean
  input: AudioInput
}
export const recordingSettings = () => repository.localSetting<RecordingSettings>('recording', { on: false, input: { id: 'default', label: '' } })

/** Opens the input before a player appears that may start by itself. Problems are shown by the player. */
export async function warmUpRecorder(): Promise<void> {
  const { on, input } = await recordingSettings()
  if (!on) return
  await recorder.acquire(input).catch(() => undefined)
  recorder.release()
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
