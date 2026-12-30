export const RATE = 48000
let seed = 7
export const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
/** The strength of each overtone in two vowels, from the resonances of the mouth */
const VOWELS = { ah: [[700, 130], [1100, 160], [2500, 250]], oo: [[320, 80], [800, 120], [2300, 250]] } as const
const colour = (hz: number, vowel: keyof typeof VOWELS) => VOWELS[vowel].reduce((sum, [at, wide], i) => sum + 1 / (1 + ((hz - at) / wide) ** 2) / (i + 1), 0.05)

interface Voice { seconds: number; vowel?: keyof typeof VOWELS; breath?: number; pitch: (t: number) => number }
/** A generated voice: many overtones, shaped by the mouth, with breath and small irregularities */
export function sing({ seconds, vowel = 'ah', breath = 0.05, pitch }: Voice): Float32Array {
  let phase = 0
  let wobble = 0
  const out = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < out.length; i++) {
    wobble = 0.9995 * wobble + 0.0004 * noise()
    const hz = 440 * 2 ** ((pitch(i / RATE) + wobble - 69) / 12)
    phase += hz / RATE
    let v = breath * noise()
    for (let n = 1; n * hz < 4000; n++) v += (colour(n * hz, vowel) / n) * Math.sin(2 * Math.PI * n * phase)
    out[i] = 0.15 * v
  }
  return out
}
