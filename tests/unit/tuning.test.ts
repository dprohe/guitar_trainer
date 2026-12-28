import { describe, expect, it } from 'vitest'
import { frequency } from '../../src/audio/pluck'
import { renderNote, TONES } from '../../src/audio/tones'

/** Strength of one frequency over a smoothly windowed stretch of sound. */
function power(samples: Float32Array, rate: number, freq: number, seconds: number): number {
  const from = Math.floor(rate * 0.1)
  const size = Math.floor(rate * seconds)
  const w = (2 * Math.PI * freq) / rate
  let re = 0
  let im = 0
  for (let i = 0; i < size; i++) {
    const v = samples[from + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
    re += v * Math.cos(w * i)
    im += v * Math.sin(w * i)
  }
  return re * re + im * im
}

/** Error in cents, from the strongest frequency within a semitone of the target. */
function tuningError(samples: Float32Array, rate: number, target: number): number {
  const strongest = (from: number, to: number, step: number, seconds: number) => {
    let best = { cents: from, power: -1 }
    for (let cents = from; cents <= to; cents += step) {
      const p = power(samples, rate, target * 2 ** (cents / 1200), seconds)
      if (p > best.power) best = { cents, power: p }
    }
    return best.cents
  }
  // A short window has a broad peak, so a coarse search cannot step over it.
  const rough = strongest(-100, 100, 5, 0.2)
  return strongest(rough - 10, rough + 10, 1, 0.8)
}

describe.each(TONES)('$name', ({ id }) => {
  it.each([[36, 48000], [45, 44100], [57, 48000], [69, 44100], [81, 48000], [88, 48000]])(
    'is in tune at MIDI %i, %i Hz', (midi, rate) => {
      const samples = renderNote(id, midi, rate, 1)
      expect(Math.abs(tuningError(samples, rate, frequency(midi)))).toBeLessThanOrEqual(3)
      expect(samples.every((s) => Math.abs(s) <= 1)).toBe(true)
    }, 30_000)
})
