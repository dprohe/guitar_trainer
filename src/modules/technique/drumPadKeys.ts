import type { DrumKind } from '../../core/events'

/** Two keys where both hands play the same drum. By their place on the keyboard, so letters differ on some keyboards. */
export const PAD_KEYS: Partial<Record<DrumKind, readonly string[]>> = {
  kick: ['V', 'B'], snare: ['F', 'J'], hat: ['D', 'K'], open: ['L'], pedal: ['X'], rim: ['G'], tom1: ['E'], tom2: ['R'], tom3: ['T'], tom4: ['Y'],
  ride: ['U'], bell: ['I'], crash: ['Q'], crash2: ['W'], splash: ['O'], china: ['P'],
}
export const DRUM_OF = new Map<string, DrumKind>(Object.entries(PAD_KEYS).flatMap(([drum, keys]) => keys.map((k) => [`Key${k}`, drum as DrumKind] as const)))
