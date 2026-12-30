import { frequency, renderPluck } from './pluck'

/** The bass is not a choice: bass patterns always sound like one, and nothing else does. */
export type Tone = 'pluck' | 'mellow' | 'piano' | 'bass'

export const TONES: readonly { id: Tone; name: string }[] = [
  { id: 'pluck', name: 'Plucked string' },
  { id: 'mellow', name: 'Mellow guitar' },
  { id: 'piano', name: 'Piano' },
]

interface Recipe {
  partials: number
  /** Relative strength of the nth overtone; 1 is the fundamental */
  level: (n: number) => number
  /** Stretches overtones sharp, as stiff piano strings do */
  stiffness: number
  attack: number
  /** Seconds for the fundamental at middle C to fade by 60 dB */
  ring: number
  /** Share of the sound that dies away quickly after the attack */
  strike: number
}

const RECIPES: Record<Exclude<Tone, 'pluck'>, Recipe> = {
  // Overtones fall away steeply, leaving the pitch itself in front.
  mellow: { partials: 6, level: (n) => 0.5 ** (n - 1), stiffness: 0, attack: 0.006, ring: 4, strike: 0.2 },
  // The hammer hits about 1/8 along the string, which mutes every 8th overtone.
  piano: {
    partials: 14, level: (n) => Math.abs(Math.sin((Math.PI * n) / 8)) / n ** 1.5,
    stiffness: 0.0004, attack: 0.003, ring: 6, strike: 0.55,
  },
  // Strong overtones, because small speakers cannot play the lowest notes themselves.
  bass: { partials: 9, level: (n) => 0.68 ** (n - 1), stiffness: 0, attack: 0.004, ring: 3, strike: 0.35 },
}

function renderPartials(midi: number, rate: number, seconds: number, recipe: Recipe): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.floor(rate * seconds))
  const base = frequency(midi)
  const ring = recipe.ring * 2 ** ((60 - midi) / 24)
  for (let n = 1; n <= recipe.partials; n++) {
    // Dividing by the n = 1 stretch keeps the fundamental exactly on pitch.
    const stretch = Math.sqrt((1 + recipe.stiffness * n * n) / (1 + recipe.stiffness))
    const freq = base * n * stretch
    if (freq > rate * 0.45) break
    const level = recipe.level(n)
    const slow = 10 ** (-3 / ((ring / (1 + 0.35 * (n - 1))) * rate))
    const fast = slow ** 6
    let slowLevel = level * (1 - recipe.strike)
    let fastLevel = level * recipe.strike
    // Rotating a point is much cheaper than calling Math.sin for every sample.
    const cos = Math.cos((2 * Math.PI * freq) / rate)
    const sin = Math.sin((2 * Math.PI * freq) / rate)
    let x = 1
    let y = 0
    for (let i = 0; i < out.length; i++) {
      out[i]! += y * (slowLevel + fastLevel)
      const next = x * cos - y * sin
      y = x * sin + y * cos
      x = next
      slowLevel *= slow
      fastLevel *= fast
    }
  }
  // Low notes would still ring at the end, and must not break off.
  const fade = Math.min(out.length, Math.floor(rate * 0.2))
  for (let i = 0; i < fade; i++) out[out.length - 1 - i]! *= i / fade
  const attack = Math.floor(rate * recipe.attack)
  for (let i = 0; i < attack; i++) out[i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / attack)
  return out
}

// Low enough that even the sharp attack of a high plucked note fits under the peak limit.
const TARGET_LOUDNESS = 0.06

/** Evens out loudness between tones and notes, without ever clipping. */
function level(samples: Float32Array<ArrayBuffer>, rate: number): Float32Array<ArrayBuffer> {
  const window = Math.min(samples.length, Math.floor(rate / 2))
  let energy = 0
  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]!
    if (i < window) energy += v * v
    peak = Math.max(peak, Math.abs(v))
  }
  const gain = Math.min(TARGET_LOUDNESS / Math.sqrt(energy / window), 1 / peak)
  for (let i = 0; i < samples.length; i++) samples[i]! *= gain
  return samples
}

export const renderBass = (midi: number, rate: number) => renderNote('bass', midi, rate, 2.5)

export function renderNote(tone: Tone, midi: number, rate: number, seconds = 3): Float32Array<ArrayBuffer> {
  return level(
    tone === 'pluck' ? renderPluck(midi, rate, seconds) : renderPartials(midi, rate, seconds, RECIPES[tone]), rate)
}
