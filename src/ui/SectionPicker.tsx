import { useNarrow } from './device'

interface Props {
  sections: readonly { id: string; title: string }[]
  current: string
  onChange: (id: string) => void
}

/** Chooses between the parts of a module: a drop-down on small screens, buttons where there is room. */
export function SectionPicker({ sections, current, onChange }: Props) {
  if (useNarrow()) {
    return (
      <select className="wide" aria-label="Exercise" value={current} onChange={(e) => onChange(e.target.value)}>
        {sections.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
      </select>
    )
  }
  return (
    <nav aria-label="Exercises">
      {sections.map((s) => (
        <button key={s.id} aria-current={s.id === current ? 'page' : undefined} onClick={() => onChange(s.id)}>{s.title}</button>
      ))}
    </nav>
  )
}
