export function frequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

/**
 * Karplus-Strong plucked string. The loop delay has a fractional part, because
 * rounding it to whole samples would put higher notes audibly out of tune.
 */
export function renderPluck(midi: number, sampleRate: number, seconds = 3): Float32Array<ArrayBuffer> {
  const freq = frequency(midi)
  const out = new Float32Array(Math.floor(sampleRate * seconds))
  // The averaging filter below adds half a sample of delay.
  const delay = sampleRate / freq - 0.5
  let size = Math.floor(delay)
  let fraction = delay - size
  // Keeps the all-pass filter in its well-behaved range.
  if (fraction < 0.1) {
    size -= 1
    fraction += 1
  }
  const tune = (1 - fraction) / (1 + fraction)

  // Fixed seed: a given note always sounds the same.
  let seed = 12345 + midi
  const noise = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x3fffffff - 1
  }
  const line = new Float32Array(size)
  let smooth = 0
  for (let i = 0; i < size; i++) {
    smooth += 0.5 * (noise() - smooth)
    line[i] = smooth
  }
  const mean = line.reduce((a, b) => a + b, 0) / size
  for (let i = 0; i < size; i++) line[i]! -= mean

  const loss = 10 ** (-3 / (freq * 4))
  let index = 0
  let previous = 0
  let allpassIn = 0
  let allpassOut = 0
  let peak = 0
  for (let i = 0; i < out.length; i++) {
    const current = line[index]!
    out[i] = current
    peak = Math.max(peak, Math.abs(current))
    const averaged = loss * 0.5 * (current + previous)
    previous = current
    allpassOut = tune * averaged + allpassIn - tune * allpassOut
    allpassIn = averaged
    line[index] = allpassOut
    index = (index + 1) % size
  }
  for (let i = 0; i < out.length; i++) out[i]! /= peak
  return out
}

/** A string hit while the hand rests on it: the pick is heard, and hardly any pitch. */
export function renderMuted(midi: number, sampleRate: number): Float32Array<ArrayBuffer> {
  return renderPluck(midi, sampleRate, 0.12).map((v, i, all) =>
    0.6 * v * Math.exp((-60 * i) / sampleRate) * Math.min(1, (all.length - i) / 200))
}
