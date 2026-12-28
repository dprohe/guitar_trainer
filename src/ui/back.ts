import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useRef } from 'react'

const handlers: { run: () => void }[] = []

/** Android's Back button does what the newest open screen asks for, and leaves the app from a main screen. */
export function listenForBack() {
  if (!Capacitor.isNativePlatform()) return
  void App.addListener('backButton', () => {
    const last = handlers.at(-1)
    if (last) last.run()
    else void App.minimizeApp()
  })
}

/** Sets what Back does while this screen is open; undefined leaves it to the screen behind. */
export function useBack(action: (() => void) | undefined) {
  const latest = useRef(action)
  useEffect(() => { latest.current = action }, [action])
  const active = action !== undefined
  useEffect(() => {
    if (!active) return
    const handler = { run: () => latest.current?.() }
    handlers.push(handler)
    return () => { handlers.splice(handlers.indexOf(handler), 1) }
  }, [active])
}
