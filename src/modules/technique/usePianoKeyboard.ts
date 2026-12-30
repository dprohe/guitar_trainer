import { useCallback, useEffect, useRef, useState } from 'react'
import { NEW_KEYBOARD, type KeyboardSettings } from '../../core/technique/pianoJudge'
import { midi, type TimedStroke } from '../../ui/midi'
import { audio, repository } from '../../ui/services'

/** The keyboard, as set up on this device. Nothing is asked of the system until the user wants to use one. */
export function useKeyboardSettings(wanted = true) {
  const [settings, setSettings] = useState<KeyboardSettings>(NEW_KEYBOARD)
  useEffect(() => {
    if (wanted) void repository.localSetting<Partial<KeyboardSettings>>('pianoKeyboard', {}).then((saved) => setSettings({ ...NEW_KEYBOARD, ...saved }), console.error)
  }, [wanted])
  useEffect(() => { if (settings.on) void midi.connect() }, [settings.on])
  const change = useCallback((part: Partial<KeyboardSettings>) => {
    setSettings((s) => {
      const next = { ...s, ...part }
      repository.saveLocalSetting('pianoKeyboard', next).catch(console.error)
      return next
    })
  }, [])
  return { settings, change }
}

/** Listens to the keys and sounds them if that is wanted. */
export function useKeyPresses({ on, sound }: KeyboardSettings, onPress: (s: TimedStroke) => void, onRelease: (midi: number) => void) {
  const latest = useRef({ onPress, onRelease })
  useEffect(() => { latest.current = { onPress, onRelease } })
  useEffect(() => {
    if (!on) return
    const sounding = new Map<number, () => void>()
    const end = (note: number) => { sounding.get(note)?.(); sounding.delete(note) }
    const offs = [
      midi.onStroke((s) => {
        if (sound) { end(s.note); sounding.set(s.note, audio().press(s.note, s.velocity / 100)) }
        latest.current.onPress(s)
      }),
      midi.onRelease((note) => { end(note); latest.current.onRelease(note) }),
    ]
    return () => { for (const off of [...offs, ...sounding.values()]) off() }
  }, [on, sound])
}
