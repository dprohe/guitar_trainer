import { useEffect, useState } from 'react'
import { useKeyboard } from '../../ui/device'
import { bind, DEFAULT_KEYS, keyName, RESERVED, SCORES, type KeyBindings } from './keys'

interface Props {
  keys: KeyBindings
  onChange: (keys: KeyBindings) => void
}

export function KeySettings({ keys, onChange }: Props) {
  const [waiting, setWaiting] = useState<number>()
  const keyboard = useKeyboard()

  useEffect(() => {
    if (waiting === undefined) return
    // Captured first, so the pressed key does not also rate or start playback.
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!RESERVED.includes(e.code) && e.code) onChange(bind(keys, waiting, e.code))
      setWaiting(undefined)
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [waiting, keys, onChange])

  if (!keyboard) return null
  return (
    <details>
      <summary>Rating keys</summary>
      <p className="hint">Choose a score, then press the key for it. Any connected keyboard works, including one on the floor.
        Space stays start and stop. If you give + or - a score, that key no longer changes the tempo.</p>
      <div className="scores">
        {SCORES.map((s) => (
          <button key={s} aria-label={`Set key for score ${s}`} aria-pressed={waiting === s} onClick={() => setWaiting(s)}>
            {s}<kbd>{waiting === s ? 'press a key' : Object.keys(keys).filter((c) => keys[c] === s).map(keyName).join(', ') || 'none'}</kbd>
          </button>
        ))}
      </div>
      <div className="row"><button onClick={() => onChange(DEFAULT_KEYS)}>Reset keys</button></div>
    </details>
  )
}
