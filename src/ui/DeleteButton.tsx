import { useState } from 'react'

interface Props {
  label?: string
  /** Read aloud instead of the label, where several buttons look the same */
  name?: string
  /** What goes along with it, or stays, if that is not obvious */
  note?: string
  onDelete: () => void
}

/** Asks again before anything is deleted. */
export function DeleteButton({ label = 'Delete', name, note, onDelete }: Props) {
  const [confirming, setConfirming] = useState(false)
  if (!confirming) return <button type="button" aria-label={name} onClick={() => setConfirming(true)}>{label}</button>
  return (
    <span className="row">
      {note && <span role="status">{note}</span>}
      <button type="button" className="danger" onClick={() => { setConfirming(false); onDelete() }}>Really delete</button>
      <button type="button" onClick={() => setConfirming(false)}>Don’t delete</button>
    </span>
  )
}
