import { useCallback, useEffect, useState } from 'react'
import { instrumentOf, markFor } from '../../core/instrument'
import { isFor, type MediaItem, type Setlist } from '../../core/library/media'
import { useBack } from '../../ui/back'
import { DeleteButton } from '../../ui/DeleteButton'
import { useInstrument } from '../../ui/instrument'
import { errorText, repository } from '../../ui/services'
import { MediaScreen } from './MediaScreen'

interface Props {
  profileId: string
  songs: MediaItem[]
  folders: string[]
}

/** Time to rate a song before the next one starts */
const BREAK_SECONDS = 8

export function Setlists({ profileId, songs, folders }: Props) {
  const instrument = useInstrument()
  const [lists, setLists] = useState<Setlist[]>()
  const [editing, setEditing] = useState<Setlist>()
  const [running, setRunning] = useState<Setlist>()
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    repository.setlists().then((all) => setLists(all.filter((l) => instrumentOf(l) === instrument)), (e: unknown) => setError(errorText(e)))
  }, [instrument])
  useEffect(reload, [reload])

  const songsIn = (list: Setlist) => list.itemIds.flatMap((id) => songs.find((s) => s.id === id) ?? [])
  const done = () => { setEditing(undefined); setRunning(undefined); reload() }

  if (error) return <p role="alert" className="error">{error}</p>
  if (!lists) return <p>Loading…</p>
  if (running) return <Run profileId={profileId} name={running.name} songs={songsIn(running)} folders={folders} onDone={done} />
  if (editing) return <Editor start={editing} songs={songs} isNew={!lists.some((l) => l.id === editing.id)} onDone={done} />
  return (
    <section>
      <button className="primary" disabled={songs.length === 0}
        onClick={() => setEditing({ id: crypto.randomUUID(), name: '', itemIds: [], updatedAt: 0, ...markFor(instrument) })}>New setlist</button>
      {lists.length === 0 && <p>{songs.length ? 'No setlists yet.' : 'Add some songs first.'}</p>}
      {lists.map((l) => (
        <div key={l.id} className="row spread">
          <span><strong>{l.name}</strong> · {songsIn(l).length} {songsIn(l).length === 1 ? 'song' : 'songs'}</span>
          <span className="row">
            <button aria-label={`Play ${l.name}`} disabled={songsIn(l).length === 0} onClick={() => setRunning(l)}>Play</button>
            <button aria-label={`Edit ${l.name}`} onClick={() => setEditing(l)}>Edit</button>
          </span>
        </div>
      ))}
    </section>
  )
}

function Editor({ start, songs, isNew, onDone }: { start: Setlist; songs: MediaItem[]; isNew: boolean; onDone: () => void }) {
  const instrument = instrumentOf(start)
  const [list, setList] = useState(start)
  useBack(onDone)
  const [error, setError] = useState('')
  const titleOf = (id: string) => songs.find((s) => s.id === id)?.title || 'Untitled video'
  const ids = list.itemIds.filter((id) => songs.some((s) => s.id === id))
  const setIds = (itemIds: string[]) => setList({ ...list, itemIds })
  const move = (i: number, by: number) => {
    const next = [...ids]
    next.splice(i + by, 0, ...next.splice(i, 1))
    setIds(next)
  }
  const run = (action: Promise<void>) => action.then(onDone, (e: unknown) => setError(errorText(e)))
  return (
    <section>
      <h2>{isNew ? 'New setlist' : 'Edit setlist'}</h2>
      <label>Name <input value={list.name} maxLength={80} onChange={(e) => { setList({ ...list, name: e.target.value }); setError('') }} /></label>
      <ol>
        {ids.map((id, i) => (
          <li key={`${id}/${i}`}>
            <span className="row">{titleOf(id)}
              <button aria-label={`Move ${titleOf(id)} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button aria-label={`Move ${titleOf(id)} down`} disabled={i === ids.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button onClick={() => setIds(ids.filter((_, j) => j !== i))}>Remove</button>
            </span>
          </li>
        ))}
      </ol>
      <label>Add a song{' '}
        <select value="" onChange={(e) => setIds([...ids, e.target.value])}>
          <option value="" disabled>Choose…</option>
          {songs.filter((s) => isFor(s, instrument)).sort((a, b) => a.title.localeCompare(b.title)).map((s) => <option key={s.id} value={s.id}>{titleOf(s.id)}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button className="primary" onClick={() => void run(repository.saveSetlist(list))}>Save</button>
        <button onClick={onDone}>Cancel</button>
        {!isNew && <DeleteButton label="Delete setlist" note="The songs stay." onDelete={() => void run(repository.deleteSetlist(list.id))} />}
      </div>
    </section>
  )
}

function Run({ profileId, name, songs, folders, onDone }: {
  profileId: string; name: string; songs: MediaItem[]; folders: string[]; onDone: () => void
}) {
  const [index, setIndex] = useState(0)
  /** Seconds until the next song; null while a song is playing */
  const [left, setLeft] = useState<number | null>(null)
  const go = (to: number) => { setLeft(null); setIndex(to) }
  const isLast = index === songs.length - 1

  useEffect(() => {
    if (left === null) return
    const timer = setTimeout(() => {
      if (left > 1) setLeft(left - 1)
      else { setLeft(null); setIndex((i) => i + 1) }
    }, 1000)
    return () => clearTimeout(timer)
  }, [left])

  const finished = useCallback(() => { if (!isLast) setLeft(BREAK_SECONDS) }, [isLast])
  return (
    <>
      <div className="row">
        <strong>{name}: song {index + 1} of {songs.length}</strong>
        <button disabled={index === 0} onClick={() => go(index - 1)}>Previous</button>
        <button disabled={isLast} onClick={() => go(index + 1)}>Next</button>
        {left !== null && (
          <span role="status">Next song in {left} s. Rate this one now.{' '}
            <button onClick={() => setLeft(null)}>Wait</button></span>
        )}
      </div>
      <MediaScreen key={index} profileId={profileId} item={songs[index]!} folders={folders} autoPlay
        onBack={onDone} onFinished={finished} />
    </>
  )
}
