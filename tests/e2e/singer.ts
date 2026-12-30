import type { Page } from '@playwright/test'

declare global { interface Window { voice: (midi: number | null, seconds?: number) => void } }

export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

/** Stands in for a singer: window.voice(note) sings it, gliding there for some seconds. Real microphones are never opened. */
export async function addSinger(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    const context = new AudioContext()
    const [voice, volume, out] = [context.createOscillator(), context.createGain(), context.createMediaStreamDestination()]
    voice.type = 'sawtooth'
    volume.gain.value = 0
    voice.connect(volume).connect(out)
    voice.start()
    window.voice = (midi, seconds = 0) => {
      if (midi !== null) {
        const hz = 440 * 2 ** ((midi - 69) / 12)
        if (seconds > 0) {
          voice.frequency.setValueAtTime(voice.frequency.value, context.currentTime)
          voice.frequency.exponentialRampToValueAtTime(hz, context.currentTime + seconds)
        } else voice.frequency.setValueAtTime(hz, context.currentTime)
      }
      volume.gain.value = midi === null ? 0 : 0.2
    }
    navigator.mediaDevices.getUserMedia = async () => { await context.resume(); return out.stream.clone() }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([{ deviceId: 'default', label: 'Default - Mic', kind: 'audioinput', groupId: '' } as MediaDeviceInfo])
  })
  await page.reload()
}
