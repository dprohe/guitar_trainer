import { useCallback, useEffect, useState } from 'react'
import { NEW_KIT, type KitSettings } from '../../core/technique/midiKit'
import { midi } from '../../ui/midi'
import { repository } from '../../ui/services'

/** The electronic kit, as set up on this device. Nothing is asked of the system until the user wants to use one. */
export function useKit(wanted = true) {
  const [kit, setKit] = useState<KitSettings>(NEW_KIT)
  useEffect(() => {
    if (wanted) void repository.localSetting<Partial<KitSettings>>('drumKit', {}).then((saved) => setKit({ ...NEW_KIT, ...saved }), console.error)
  }, [wanted])
  useEffect(() => { if (kit.on) void midi.connect() }, [kit.on])
  const change = useCallback((part: Partial<KitSettings>) => {
    setKit((k) => {
      const next = { ...k, ...part }
      repository.saveLocalSetting('drumKit', next).catch(console.error)
      return next
    })
  }, [])
  return { kit, change }
}
