import { useState, type ReactNode } from 'react'
import { useNarrow } from './device'

interface Props {
  /** Remembers on this device whether it was left open */
  id: string
  title: ReactNode
  /** How it starts out where there is plenty of room; small screens start closed */
  open?: boolean
  children: ReactNode
}

/** A group of options that can be folded away. */
export function Panel({ id, title, open: openWide = true, children }: Props) {
  const narrow = useNarrow()
  const key = `panel/${narrow ? 'small' : 'large'}/${id}`
  const [chosen, setChosen] = useState<Record<string, boolean>>({})
  const saved = localStorage.getItem(key)
  const open = chosen[key] ?? (saved === null ? openWide && !narrow : saved === 'open')
  const change = (next: boolean) => {
    if (next === open) return
    setChosen({ ...chosen, [key]: next })
    localStorage.setItem(key, next ? 'open' : 'closed')
  }
  return (
    // The browser can also open it by itself, for instance to show text that was searched for.
    <details className="panel" open={open} onToggle={(e) => change(e.currentTarget.open)}>
      {/* Saved right away: the toggle event comes a moment later, which is too late if the app is closed at once. */}
      <summary onClick={(e) => { e.preventDefault(); change(!open) }}>{title}</summary>
      {children}
    </details>
  )
}
