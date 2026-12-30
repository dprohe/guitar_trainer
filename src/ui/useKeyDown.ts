import { useLayoutEffect, useRef } from 'react'

/**
 * Listens for keys as long as the component is there. It starts in the same moment as the component appears, and does not
 * stop and start again when the component is drawn anew, which happens often while music plays. Either would lose keys.
 */
export function useKeyDown(onKey: (e: KeyboardEvent) => void): void {
  const latest = useRef(onKey)
  useLayoutEffect(() => { latest.current = onKey })
  useLayoutEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])
}
