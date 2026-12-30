import { createContext, useContext } from 'react'
import { USUAL_KEY, type DrumKey } from '../core/technique/drumKey'

/** How the user wants drums written. Saved for each profile, and synced. */
export const DrumKeyContext = createContext<{ key: DrumKey; change: (key: DrumKey) => void }>({ key: USUAL_KEY, change: () => undefined })
export const useDrumKey = () => useContext(DrumKeyContext)
