import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  subfolders, visibleRows, type MediaItem, type MediaKind, type MediaRow, type SortKey, type View,
} from '../../core/library/media'
import { dayKey } from '../../core/stats/stats'
import { canUseFiles, pickFiles } from '../../ui/files'
import { errorText, repository } from '../../ui/services'
import { firstBacking, STYLES } from '../../core/backing/backing'
import { emptyItem, MediaForm } from './MediaForm'
import { MediaScreen } from './MediaScreen'
import { Setlists } from './Setlists'
import { loadScore } from './tabFile'

const TEXT: Record<MediaKind, { add: string; empty: string }> = {
  song: { add: 'Add a song', empty: 'No songs here yet. Add a YouTube link, audio or tab files to start.' },
  lick: { add: 'Add a lick', empty: 'No licks here yet. Add a YouTube link, audio or tab files, or send part of a song here from Songs.' },
  improv: { add: 'Add a backing track', empty: 'No backing tracks here yet. Make one from a few chords, or add a YouTube link, audio or tab files.' },
}
const COLUMNS: readonly { key: SortKey; title: string; number?: boolean }[] = [
  { key: 'title', title: 'Title' }, { key: 'artist', title: 'Artist' }, { key: 'genre', title: 'Genre' },
  { key: 'bpm', title: 'BPM', number: true }, { key: 'speed', title: 'Speed', number: true },
  { key: 'score', title: 'Last 5 scores', number: true }, { key: 'lastPlayed', title: 'Last played', number: true },
]

const newBacking = () => ({ source: { type: 'backing' as const, backing: firstBacking() }, bpm: STYLES[0]!.bpm })

async function loadRows(profileId: string, kind: MediaKind): Promise<MediaRow[]> {
  const [items, ratings, plays] = await Promise.all([
    repository.media(kind), repository.ratings(profileId, kind), repository.plays(profileId),
  ])
  return Promise.all(items.map(async (item) => {
    const scores = ratings.filter((r) => r.itemId === item.id)
    const times = [...scores, ...plays.filter((p) => p.itemId === item.id)].map((x) => x.at)
    const last = scores.slice(-5)
    return {
      item, lastPlayed: times.length ? Math.max(...times) : null,
      speed: await repository.preference(profileId, `speed/${item.id}`, 100),
      score: last.length ? last.reduce((sum, r) => sum + r.score, 0) / last.length : null,
    }
  }))
}

interface Props {
  profileId: string
  kind: MediaKind
  /** Shown straight away instead of the list */
  initial?: MediaItem | undefined
  onOpenLick: (lick: MediaItem) => void
}

export function LibraryScreen({ profileId, kind, initial, onOpenLick }: Props) {
  const [tab, setTab] = useState<'items' | 'setlists'>('items')
  const [rows, setRows] = useState<MediaRow[]>()
  const [open, setOpen] = useState(initial)
  const [adding, setAdding] = useState<'youtube' | 'backing' | false>(false)
  const [renaming, setRenaming] = useState<string>()
  const [view, setView] = useState<View>({ folder: '', search: '', tag: '', sort: 'title', descending: false })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const reload = useCallback(() => {
    loadRows(profileId, kind).then(setRows, (e: unknown) => setError(errorText(e)))
  }, [profileId, kind])
  useEffect(reload, [reload])

  if (error) return <p role="alert" className="error">{error}</p>
  if (!rows) return <p>Loading…</p>
  const paths = rows.map((r) => r.item.folder)
  const folders = [...new Set(paths.filter(Boolean))].sort()
  const back = () => {
    setOpen(undefined)
    setAdding(false)
    // Give a title or rating saved on the way out time to arrive.
    setTimeout(reload, 50)
    reload()
  }

  if (open) {
    return <MediaScreen key={open.id} profileId={profileId} item={open} folders={folders} onBack={back}
      {...(kind === 'song' ? { onOpenLick } : {})} />
  }
  if (adding) {
    return (
      <section>
        <h2>{adding === 'backing' ? 'Make a backing track' : TEXT[kind].add}</h2>
        <MediaForm start={{ ...emptyItem(kind, view.folder), ...(adding === 'backing' && newBacking()) }} folders={folders} isNew onCancel={() => setAdding(false)}
          onSaved={(item) => { setAdding(false); setOpen(item) }} />
      </section>
    )
  }

  const addFiles = async () => {
    try {
      const { files, unsupported } = await pickFiles(true, 'any')
      if (files.length + unsupported.length === 0) return
      const known = new Set(rows.flatMap(({ item }) => ('fileId' in item.source ? item.source.fileId : [])))
      const unlinked = await repository.unlinkedFiles()
      let added = 0
      let linked = 0
      const failed = [...unsupported]
      for (const file of files) {
        const wanted = unlinked.get(file.name.toLowerCase()) ?? []
        for (const id of wanted) await repository.saveFilePath(id, file.path)
        if (wanted.some((id) => known.has(id))) {
          linked++
          continue
        }
        const fileId = await repository.linkFile(file.path)
        // Several licks may come from one recording, but a song is only needed once.
        if (kind !== 'lick' && known.has(fileId)) continue
        const { name } = file
        if (file.type === 'tab') {
          try {
            const score = await loadScore(file.path)
            Object.assign(file, { title: score.title.trim(), artist: score.artist.trim(), bpm: Math.round(score.tempo) })
          } catch {
            failed.push(name)
            continue
          }
        }
        await repository.saveMedia({
          ...emptyItem(kind, view.folder), source: { type: file.type, fileId, name },
          title: file.title || name.replace(/\.[^.]+$/, ''), artist: file.artist, genre: file.genre, bpm: file.bpm,
        })
        added++
      }
      const skipped = files.length + unsupported.length - added - linked - failed.length
      setMessage(`Added ${added} ${added === 1 ? 'file' : 'files'}.${linked ? ` Found ${linked} already in your list from another device.` : ''}${skipped ? ` ${skipped} already here.` : ''}${failed.length ? ` Could not read ${failed.join(', ')}.` : ''}`)
      reload()
    } catch (e) {
      setError(errorText(e))
    }
  }

  const shown = visibleRows(rows, view)
  const tags = [...new Set(rows.flatMap((r) => r.item.tags))].sort()
  const crumbs = view.folder ? view.folder.split('/') : []
  const go = (folder: string) => { setRenaming(undefined); setView({ ...view, folder }) }
  const sortBy = (key: SortKey) => setView({ ...view, sort: key, descending: view.sort === key && !view.descending })
  const rename = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const to = [...crumbs.slice(0, -1), renaming].join('/')
      await repository.renameFolder(kind, view.folder, to)
      go(to.split('/').map((p) => p.trim()).filter(Boolean).join('/'))
      reload()
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <>
      {kind === 'song' && (
        <div className="row">
          <button aria-pressed={tab === 'items'} onClick={() => { setTab('items'); reload() }}>All songs</button>
          <button aria-pressed={tab === 'setlists'} onClick={() => setTab('setlists')}>Setlists</button>
        </div>
      )}
      {tab === 'setlists' ? <Setlists profileId={profileId} songs={rows.map((r) => r.item)} folders={folders} /> : (
        <section>
          <div className="row">
            <button className="primary" onClick={() => setAdding('youtube')}>{TEXT[kind].add} from YouTube</button>
            {kind === 'improv' && <button onClick={() => setAdding('backing')}>Make a backing track</button>}
            {canUseFiles() && <button onClick={() => void addFiles()}>Add audio or tab files</button>}
            <input type="search" aria-label="Search" placeholder="Search" value={view.search}
              onChange={(e) => setView({ ...view, search: e.target.value })} />
            <span role="status">{message}</span>
            {tags.length > 0 && (
              <label>Tag{' '}
                <select value={view.tag} onChange={(e) => setView({ ...view, tag: e.target.value })}>
                  <option value="">Any</option>
                  {tags.map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
            )}
          </div>
          {folders.length > 0 && (
            <nav aria-label="Folders">
              <button className="link" onClick={() => go('')}>All</button>
              {crumbs.map((name, i) => (
                <span key={i}>/ <button className="link" onClick={() => go(crumbs.slice(0, i + 1).join('/'))}>{name}</button></span>
              ))}
              {view.folder && (renaming === undefined
                ? <button onClick={() => setRenaming(crumbs.at(-1)!)}>Rename folder</button>
                : (
                  <form className="row" onSubmit={(e) => void rename(e)}>
                    <input aria-label="Folder name" autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} />
                    <button type="submit" disabled={!renaming.trim()}>Save</button>
                    <button type="button" onClick={() => setRenaming(undefined)}>Cancel</button>
                  </form>
                ))}
              {subfolders(paths, view.folder).map((name) => (
                <button key={name} onClick={() => go(view.folder ? `${view.folder}/${name}` : name)}>📁 {name}</button>
              ))}
            </nav>
          )}
          {shown.length === 0 ? <p>{rows.length === 0 ? TEXT[kind].empty : 'Nothing to show here.'}</p> : (
            <div className="scroll"><table>
              <thead><tr>
                {COLUMNS.map((c) => (
                  <th key={c.key} className={c.number ? 'num' : ''}
                    aria-sort={view.sort !== c.key ? 'none' : view.descending ? 'descending' : 'ascending'}>
                    <button className="link" onClick={() => sortBy(c.key)}>
                      {c.title}{view.sort === c.key ? (view.descending ? ' ▼' : ' ▲') : ''}</button>
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {shown.map(({ item, speed, score, lastPlayed }) => (
                  <tr key={item.id}>
                    <td><button className="link" onClick={() => setOpen(item)}>{item.title || 'Untitled'}</button>
                      {item.tags.length > 0 && <div className="hint">{item.tags.join(', ')}</div>}</td>
                    <td>{item.artist}</td><td>{item.genre}</td>
                    <td className="num">{item.bpm ?? ''}</td>
                    <td className="num">{speed}%</td>
                    <td className="num">{score?.toFixed(1) ?? '–'}</td>
                    <td className="num">{lastPlayed ? dayKey(lastPlayed) : 'Never'}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          {rows.length > 1 && <p className="hint">Sort by “Last played” to find what you have not touched in a while.</p>}
        </section>
      )}
    </>
  )
}
