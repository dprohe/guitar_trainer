import { useCallback, useEffect, useRef, useState } from 'react'
import type { DrumKind } from '../../core/events'
import { DRUM_KINDS, inKit } from '../../core/technique/drumKey'
import { drumsOf, targetOf } from '../../core/technique/midiKit'
import { useKeyboard } from '../../ui/device'
import { useDrumKey } from '../../ui/drumKey'
import { midi } from '../../ui/midi'
import { audio, repository } from '../../ui/services'
import { DRUM_OF, PAD_KEYS } from './drumPadKeys'
import { KitStatus } from './KitStatus'
import { useKit } from './useKit'

/** A stroke that can be meant for any of these drums, at a time of performance.now(), which took `delay` milliseconds to arrive */
export type OnStrike = (can: readonly DrumKind[], at: number, delay: number, force?: number) => void

/** Lets drums be played on an electronic kit, with keys or by tapping. `shown` are the drums that get a pad. */
export function useDrumInput(wanted: boolean, shown: (drum: DrumKind) => boolean, onStrike: OnStrike) {
  const { key } = useDrumKey()
  const keyboard = useKeyboard()
  const { kit, change } = useKit(wanted)
  const [on, setOn] = useState(false)
  const [padDelay, setPadDelay] = useState(0)
  const [last, setLast] = useState<{ drum: DrumKind; count: number }>()
  const latest = useRef(onStrike)
  useEffect(() => { latest.current = onStrike })

  useEffect(() => {
    if (!wanted) return
    Promise.all([repository.localSetting('drumPads', false), repository.localSetting('padDelay', 0)])
      .then(([pads, delay]) => { setOn(pads); setPadDelay(delay) }, console.error)
  }, [wanted])
  const sounds = on || (kit.on && kit.sound)
  useEffect(() => {
    if (sounds) void audio().prepareDrums(DRUM_KINDS.filter((d) => inKit(key, d.id)).map((d) => d.id))
  }, [sounds, key])

  const strike = useCallback((can: readonly DrumKind[], at: number, delay: number, force?: number) => {
    latest.current(can, at, delay, force)
    setLast((l) => ({ drum: can[0]!, count: (l?.count ?? 0) + 1 }))
  }, [])

  useEffect(() => {
    if (!wanted || !kit.on) return
    return midi.onStroke((s) => {
      const can = drumsOf(targetOf(kit, s.note))
      if (can.length === 0) return
      if (kit.sound) audio().hit(can[0]!, s.velocity / 100)
      strike(can, s.at, kit.delay, s.velocity)
    })
  }, [wanted, kit, strike])

  const tap = (drum: DrumKind, at: number) => {
    audio().hit(drum)
    strike([drum], at, padDelay)
  }
  /** Returns whether the key was a drum */
  const onKey = (e: KeyboardEvent) => {
    const drum = wanted && on ? DRUM_OF.get(e.code) : undefined
    if (!drum || !inKit(key, drum)) return false
    tap(drum, e.timeStamp)
    return true
  }

  const controls = (
    <>
      <KitStatus kit={kit} change={change} />
      <label><input type="checkbox" checked={on} onChange={(e) => {
        setOn(e.target.checked)
        repository.saveLocalSetting('drumPads', e.target.checked).catch(console.error)
      }} /> {keyboard ? 'Play the drums with keys, or by clicking the pads' : 'Play the drums by tapping the pads'}</label>
      {on && (
        <div className="pads">
          {DRUM_KINDS.filter((d) => shown(d.id)).map((d) => (
            <button key={d.id} className={last?.drum === d.id ? `struck${last.count % 2}` : ''}
              onPointerDown={(e) => { e.preventDefault(); tap(d.id, e.timeStamp) }}
              // Only for a screen reader or the Enter key; a finger or mouse has already played it.
              onClick={(e) => { if (e.detail === 0) tap(d.id, e.timeStamp) }}>
              {d.name}{keyboard && <kbd>{PAD_KEYS[d.id]?.join(' or ')}</kbd>}
            </button>
          ))}
        </div>
      )}
    </>
  )
  return { controls, onKey, listening: on || kit.on, delay: Math.max(kit.on ? kit.delay : 0, on ? padDelay : 0) }
}
