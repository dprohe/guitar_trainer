import { useState, type FormEvent } from 'react'
import type { Profile } from '../data/db'
import { DeleteButton } from './DeleteButton'
import { errorText, repository } from './services'

interface Props {
  profiles: Profile[]
  active: Profile
  onChange: () => Promise<void>
}

export function ProfileBar({ profiles, active, onChange }: Props) {
  const [editing, setEditing] = useState<'add' | 'rename'>()
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const run = async (action: () => Promise<void>) => {
    try {
      await action()
      await onChange()
      setEditing(undefined)
      setError('')
    } catch (e) {
      setError(errorText(e))
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      if (editing === 'add') await repository.setActiveProfile((await repository.addProfile(name)).id)
      else await repository.renameProfile(active.id, name)
    })
  }

  return (
    <div className="row">
      <label>Profile{' '}
        <select value={active.id}
          onChange={(e) => { const id = e.target.value; void run(() => repository.setActiveProfile(id)) }}>
          {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {editing ? (
        <form className="row" onSubmit={submit}>
          <input aria-label="Profile name" autoFocus maxLength={40} value={name}
            onChange={(e) => setName(e.target.value)} />
          <button type="submit">Save</button>
          <button type="button" onClick={() => { setEditing(undefined); setError('') }}>Cancel</button>
        </form>
      ) : (
        <>
          <button onClick={() => { setName(active.name); setEditing('rename') }}>Rename</button>
          <button onClick={() => { setName(''); setEditing('add') }}>Add profile</button>
          {profiles.length > 1 && (
            <DeleteButton key={active.id} label="Delete profile" onDelete={() => void run(() => repository.deleteProfile(active.id))}
              note={`This deletes all answers, scores, goals and recordings of ${active.name}, also on devices you sync with. A backup file does not bring them back. Songs stay.`} />
          )}
        </>
      )}
      {error && <span role="alert" className="error">{error}</span>}
    </div>
  )
}
