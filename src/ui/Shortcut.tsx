import { useKeyboard } from './device'

/** The key for a button, shown only where there is a keyboard. */
export function Shortcut({ k }: { k: string }) {
  return useKeyboard() ? ` (${k})` : null
}
