/**
 * The code shown on the computer: ten letters and digits that hold the computer's address on the
 * local network (26 bits) and a random part (24 bits) that also encrypts what is sent.
 */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** Address ranges used by home networks. The last one is the computer itself, for tests. */
const RANGES = [
  { base: [10, 0], bits: 24 }, { base: [172, 16], bits: 20 }, { base: [192, 168], bits: 16 }, { base: [127, 0], bits: 16 },
] as const

const toNumber = ([a, b, c = 0, d = 0]: readonly number[]) => ((a! << 24) | (b! << 16) | (c << 8) | d) >>> 0

/** Throws if the address is not on a home network. `random` is a whole number below 2^24. */
export function makeCode(address: string, random: number): string {
  const value = toNumber(address.split('.').map(Number))
  const range = RANGES.findIndex(({ base, bits }) => value >>> bits === toNumber(base) >>> bits)
  if (range < 0) throw new Error(`${address} is not a home network address`)
  const { base } = RANGES[range]!
  let rest = (BigInt(range) << 48n) | (BigInt(value - toNumber(base)) << 24n) | BigInt(random)
  let code = ''
  for (let i = 0; i < 10; i++) {
    code = LETTERS[Number(rest & 31n)]! + code
    rest >>= 5n
  }
  return `${code.slice(0, 5)}-${code.slice(5)}`
}

/** Forgives lower case, spaces and letters that look like digits. Null if it cannot be a code. */
export function readCode(typed: string): { code: string; address: string } | null {
  const clean = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (clean.length !== 10) return null
  let value = 0n
  for (const letter of clean) {
    const digit = LETTERS.indexOf(letter)
    if (digit < 0) return null
    value = (value << 5n) | BigInt(digit)
  }
  const { base, bits } = RANGES[Number(value >> 48n)]!
  const host = Number((value >> 24n) & 0xffffffn)
  if (host >= 2 ** bits) return null
  const full = toNumber(base) + host
  const address = [full >>> 24, (full >>> 16) & 255, (full >>> 8) & 255, full & 255].join('.')
  return { code: `${clean.slice(0, 5)}-${clean.slice(5)}`, address }
}
