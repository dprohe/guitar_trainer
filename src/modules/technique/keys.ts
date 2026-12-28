/** Which physical key gives which score. Several keys may give the same one. */
export type KeyBindings = Record<string, number>

export const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

export const DEFAULT_KEYS: KeyBindings = Object.fromEntries(
  SCORES.flatMap((s) => [[`Digit${s % 10}`, s], [`Numpad${s % 10}`, s]]))

/** Keys with a fixed job in the player. */
export const RESERVED = ['Space', 'Escape', 'Tab']

export const keyName = (code: string) => code.replace(/^(Digit|Key)/, '').replace(/^Numpad/, 'Num ')

/** Makes `code` the only key for a score, taking it away from any other. */
export function bind(keys: KeyBindings, score: number, code: string): KeyBindings {
  return { ...Object.fromEntries(Object.entries(keys).filter(([c, s]) => s !== score && c !== code)), [code]: score }
}

/** True while typing somewhere, when keys must not trigger the player. */
export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLSelectElement
    || (target instanceof HTMLInputElement && !['checkbox', 'range'].includes(target.type))
}
