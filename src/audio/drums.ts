import type { DrumKind } from '../core/events'

/** Drums made from sine waves and noise, so no recordings are needed. Always the same for the same drum. */
export function renderDrum(kind: DrumKind, rate: number): Float32Array<ArrayBuffer> {
  const seconds = { kick: 0.3, snare: 0.22, hat: 0.06, rim: 0.05 }[kind]
  const out = new Float32Array(Math.floor(rate * seconds))
  let seed = 4711
  const noise = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x3fffffff - 1
  }
  let phase = 0
  let before = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    const n = noise()
    const high = n - before
    before = n
    if (kind === 'kick') {
      // The pitch falls quickly, which gives the thump its attack.
      phase += (2 * Math.PI * (52 + 130 * Math.exp(-t * 38))) / rate
      out[i] = Math.sin(phase) * Math.exp(-t * 13) + 0.15 * n * Math.exp(-t * 400)
    } else if (kind === 'snare') {
      out[i] = 0.45 * Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 32) + 0.3 * (n + high) * Math.exp(-t * 24)
    } else if (kind === 'hat') out[i] = 0.5 * high * Math.exp(-t * 95)
    else out[i] = (Math.sin(2 * Math.PI * 1720 * t) + 0.6 * Math.sin(2 * Math.PI * 820 * t)) * Math.exp(-t * 130)
  }
  const fade = Math.min(out.length, 200)
  for (let i = 0; i < fade; i++) out[out.length - 1 - i]! *= i / fade
  const peak = out.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
  return out.map((v) => v / peak)
}
