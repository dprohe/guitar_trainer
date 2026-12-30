import { useState } from 'react'
import { DRUM_KITS, type DrumKitId } from '../audio/drumKits'
import { changeDrumKit, currentDrumKit } from './services'

/** Chooses the recordings that are used for drums everywhere in the app */
export function DrumSounds() {
  const [kit, setKit] = useState(currentDrumKit)
  return (
    <label>Drum sounds{' '}
      <select value={kit} title={DRUM_KITS.find((k) => k.id === kit)!.about} onChange={(e) => {
        const id = e.target.value as DrumKitId
        setKit(id)
        changeDrumKit(id)
        // So that Space and the rating keys go to the player again
        e.target.blur()
      }}>{DRUM_KITS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
    </label>
  )
}
