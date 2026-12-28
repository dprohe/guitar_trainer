/** A short, dry tick. It starts at full strength so the beat is easy to place. */
export function renderClick(frequency: number, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.floor(rate * 0.04))
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.cos((2 * Math.PI * frequency * i) / rate) * Math.exp((-i / rate) * 140)
  }
  return out
}
