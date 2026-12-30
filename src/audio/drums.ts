import type { DrumKind } from '../core/events'

/** Volume of each drum in the mix */
export const DRUM_GAIN: Record<DrumKind, number> = {
  kick: 0.6, snare: 0.32, hat: 0.1, rim: 0.22, open: 0.12, pedal: 0.1, ride: 0.14, bell: 0.14, crash: 0.24, crash2: 0.24, splash: 0.2, china: 0.24,
  tom1: 0.42, tom2: 0.45, tom3: 0.5, tom4: 0.5,
}

const SECONDS: Record<DrumKind, number> = {
  kick: 0.3, snare: 0.22, rim: 0.05, hat: 0.06, open: 0.7, pedal: 0.05, ride: 1.6, bell: 1.6, crash: 2.2, crash2: 2.2, splash: 0.7, china: 1.4,
  tom1: 0.45, tom2: 0.5, tom3: 0.65, tom4: 0.75,
}
const TOMS: Partial<Record<DrumKind, number>> = { tom1: 165, tom2: 125, tom3: 82, tom4: 66 }
/** How high a cymbal sounds, and how quickly it dies away */
const CRASHES: Partial<Record<DrumKind, readonly [pitch: number, fall: number]>> = { crash: [870, 2.2], crash2: [690, 2.2], splash: [1300, 7], china: [510, 4] }
/** Overtones of a cymbal, which fit no scale. This is what sounds like metal. */
const METAL = [2.05, 3.04, 3.7, 5.23, 5.4, 8.0]

/** Drums made from waves and noise, so no recordings are needed. Always the same for the same drum. */
export function renderDrum(kind: DrumKind, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.floor(rate * SECONDS[kind]))
  let seed = 4711
  const noise = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x3fffffff - 1
  }
  let phase = 0
  let before = 0
  const metal = (t: number, base: number) => METAL.reduce((sum, ratio) => sum + Math.sin(2 * Math.PI * base * ratio * t), 0) / METAL.length
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    const n = noise()
    const high = n - before
    before = n
    const tom = TOMS[kind]
    const crash = CRASHES[kind]
    if (tom) {
      phase += (2 * Math.PI * tom * (1 + 0.5 * Math.exp(-t * 28))) / rate
      out[i] = Math.sin(phase) * Math.exp((-t * tom) / 14) + 0.2 * n * Math.exp(-t * 180)
    } else if (crash) {
      out[i] = (0.45 * high + 0.2 * n + 0.3 * metal(t, crash[0])) * (Math.exp(-t * crash[1]) + 0.6 * Math.exp(-t * 14))
    } else if (kind === 'kick') {
      // The pitch falls quickly, which gives the thump its attack.
      phase += (2 * Math.PI * (52 + 130 * Math.exp(-t * 38))) / rate
      out[i] = Math.sin(phase) * Math.exp(-t * 13) + 0.15 * n * Math.exp(-t * 400)
    } else if (kind === 'snare') {
      out[i] = 0.45 * Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 32) + 0.3 * (n + high) * Math.exp(-t * 24)
    } else if (kind === 'hat') out[i] = 0.5 * high * Math.exp(-t * 95)
    else if (kind === 'pedal') out[i] = (0.4 * high + 0.3 * n) * Math.exp(-t * 110)
    else if (kind === 'open') out[i] = (0.4 * high + 0.25 * metal(t, 1900)) * Math.exp(-t * 6)
    else if (kind === 'ride') out[i] = 0.5 * Math.sin(2 * Math.PI * 3150 * t) * Math.exp(-t * 30) + (0.1 * high + 0.4 * metal(t, 1150)) * Math.exp(-t * 3.5)
    else if (kind === 'bell') out[i] = (Math.sin(2 * Math.PI * 1480 * t) + 0.7 * Math.sin(2 * Math.PI * 2230 * t)) * Math.exp(-t * 5) + 0.2 * metal(t, 1150) * Math.exp(-t * 3)
    else out[i] = (Math.sin(2 * Math.PI * 1720 * t) + 0.6 * Math.sin(2 * Math.PI * 820 * t)) * Math.exp(-t * 130)
  }
  const fade = Math.min(out.length, 200)
  for (let i = 0; i < fade; i++) out[out.length - 1 - i]! *= i / fade
  const peak = out.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
  return out.map((v) => v / peak)
}
