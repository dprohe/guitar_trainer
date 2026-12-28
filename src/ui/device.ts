import { useEffect, useSyncExternalStore } from 'react'

/** Matches the "phone" rules in styles.css: upright phones, phones on their side, and small windows. */
export const NARROW = '(max-width: 700px), (max-height: 499px)'

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => window.matchMedia(query).matches,
  )
}

/** Too small to show everything at once */
export const useNarrow = () => useMedia(NARROW)
/** Used with fingers rather than a mouse */
export const useTouch = () => useMedia('(pointer: coarse)')

let keyPressed = false
const waiting = new Set<() => void>()
window.addEventListener('keydown', (e) => {
  // An on-screen keyboard only appears while typing, and mostly sends events without a code.
  if (keyPressed || !e.isTrusted || !e.code || e.target instanceof HTMLInputElement) return
  keyPressed = true
  waiting.forEach((changed) => changed())
})

/** Whether shortcuts are worth showing. On a phone, only once a connected keyboard has been used. */
export function useKeyboard(): boolean {
  const touch = useTouch()
  const used = useSyncExternalStore(
    (changed) => { waiting.add(changed); return () => { waiting.delete(changed) } },
    () => keyPressed,
  )
  return used || !touch
}

/** Stops the screen from turning off while hands are on the guitar. */
export function useKeepAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let ended = false
    const hold = () => {
      // The system lets go whenever the app is hidden.
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then((held) => {
        if (ended) void held.release()
        else lock = held
      }, (e: unknown) => console.warn('The screen may turn off:', e))
    }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', hold)
      void lock?.release()
    }
  }, [on])
}
