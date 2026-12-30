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

/** Two presses of a tempo key within this many milliseconds count as a double press */
const DOUBLE_PRESS = 300
export const LARGE_STEP = 5

/** Turns presses of + and - into tempo steps: 1 for a single press, 5 in total for a double one. */
export class TempoKeys {
  private last: { direction: number; at: number } | null = null

  /** How far to change the tempo, or 0 if the key is not for that. A key that gives a score keeps doing so. */
  press({ key, code, timeStamp }: Pick<KeyboardEvent, 'key' | 'code' | 'timeStamp'>, scores: KeyBindings = {}): number {
    // On many keyboards + needs Shift, and = is the same key without it.
    const direction = key === '+' || (key === '=' && code === 'Equal') ? 1 : key === '-' || (key === '_' && code === 'Minus') ? -1 : 0
    if (direction === 0 || scores[code] !== undefined) return 0
    const double = this.last?.direction === direction && timeStamp - this.last.at <= DOUBLE_PRESS
    // A third press starts over, so four quick ones are two double presses.
    this.last = double ? null : { direction, at: timeStamp }
    // The first press has already changed it by 1.
    return direction * (double ? LARGE_STEP - 1 : 1)
  }
}

/** True while typing somewhere, when keys must not trigger the player. */
export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLSelectElement
    || (target instanceof HTMLInputElement && !['checkbox', 'range'].includes(target.type))
}
