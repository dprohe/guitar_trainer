import { createContext, useContext } from 'react'
import type { InstrumentId } from '../core/instrument'

/** What the user plays at the moment, chosen in the menu */
export const InstrumentContext = createContext<InstrumentId>('guitar')
export const useInstrument = () => useContext(InstrumentContext)
