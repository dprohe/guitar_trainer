import type { ReactNode } from 'react'

interface Props {
  title: string
  options: readonly { id: string; label: string }[]
  value: readonly string[]
  onChange: (value: string[]) => void
  /** Shown after All and None */
  help?: ReactNode
}

/** A set of things that can each be switched on or off, or all at once. */
export function Toggles({ title, options, value, onChange, help }: Props) {
  const count = options.filter((o) => value.includes(o.id)).length
  return (
    <fieldset>
      <legend>{title} ({count} selected)</legend>
      <div className="row toggles">
        {options.map((o) => (
          <button key={o.id} type="button" aria-pressed={value.includes(o.id)}
            onClick={() => onChange(value.includes(o.id) ? value.filter((v) => v !== o.id) : [...value, o.id])}>{o.label}</button>
        ))}
        <button type="button" className="link" aria-label={`All: ${title}`} onClick={() => onChange(options.map((o) => o.id))}>All</button>
        <button type="button" className="link" aria-label={`None: ${title}`} onClick={() => onChange([])}>None</button>
        {help}
      </div>
    </fieldset>
  )
}
