import { useState, type FormEvent } from 'react'
import type { InstrumentId } from '../../core/instrument'
import {
  cleanTags, formatTime, parseTime, parseWebLink, parseYouTube, youTubeLink, type MediaItem, type MediaKind,
} from '../../core/library/media'
import { backingTitle, checkBacking } from '../../core/backing/backing'
import { useBack } from '../../ui/back'
import { DeleteButton } from '../../ui/DeleteButton'
import { tidyCopies } from '../../ui/files'
import { errorText, repository } from '../../ui/services'
import { isPhone } from '../../ui/syncDevice'
import { InstrumentChecks } from './InstrumentChecks'
import { BackingFields } from '../backing/BackingFields'

interface Props {
  start: MediaItem
  folders: string[]
  isNew: boolean
  onSaved: (item: MediaItem) => void
  onCancel: () => void
  onDeleted?: () => void
}

export const emptyItem = (kind: MediaKind, folder: string, instrument: InstrumentId): MediaItem => ({
  id: crypto.randomUUID(), kind, title: '', artist: '', genre: '', tags: [], folder, bpm: null, instruments: [instrument],
  source: { type: 'youtube', videoId: '' }, start: null, end: null, createdAt: Date.now(), updatedAt: 0,
})

export function MediaForm({ start, folders, isNew, onSaved, onCancel, onDeleted }: Props) {
  const { source } = start
  const [text, setText] = useState({
    link: source.type === 'youtube' && source.videoId ? youTubeLink(source.videoId) : '', title: start.title, artist: start.artist,
    genre: start.genre, tags: start.tags.join(', '), folder: start.folder, bpm: start.bpm ? String(start.bpm) : '',
    from: start.start === null ? '' : formatTime(start.start), to: start.end === null ? '' : formatTime(start.end),
    reference: start.reference?.url ?? '',
  })
  const [marked, setMarked] = useState(start)
  const [openReference, setOpenReference] = useState(start.reference?.open ?? false)
  const [backing, setBacking] = useState(source.type === 'backing' ? source.backing : undefined)
  const [error, setError] = useState('')
  useBack(onCancel)

  const field = (key: keyof typeof text, label: string, placeholder = '', list?: string) => (
    <label>{label}<input value={text[key]} placeholder={placeholder} list={list}
      onChange={(e) => { setText({ ...text, [key]: e.target.value }); setError('') }} /></label>
  )
  const run = async (action: () => Promise<void>) => {
    try {
      await action()
    } catch (e) {
      setError(errorText(e))
    }
  }
  const hasTimes = source.type === 'youtube' || source.type === 'audio'
  const save = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const link = source.type === 'youtube' ? parseYouTube(text.link) : null
      const bpm = text.bpm.trim() ? Number(text.bpm) : null
      if (bpm !== null && !(bpm >= 20 && bpm <= 400)) throw new Error('The tempo must be a number from 20 to 400.')
      if (backing) {
        checkBacking(backing)
        if (bpm === null) throw new Error('A backing track needs a tempo.')
      }
      const url = parseWebLink(text.reference)
      // A name made from the chords keeps up with them.
      const automatic = backing && (!text.title.trim() || (source.type === 'backing' && text.title === backingTitle(source.backing)))
      onSaved(await repository.saveMedia({
        ...marked, source: link ? { type: 'youtube', videoId: link.videoId } : backing ? { type: 'backing', backing } : source,
        title: automatic ? backingTitle(backing) : text.title, artist: text.artist.trim(),
        genre: text.genre.trim(), tags: cleanTags(text.tags), folder: text.folder, bpm,
        start: parseTime(text.from) ?? (isNew && link ? link.start : null), end: parseTime(text.to),
        reference: url ? { url, open: openReference } : null,
      }))
    })
  }

  return (
    <form onSubmit={save}>
      {backing && <BackingFields value={backing} onChange={(next, bpm) => {
        setBacking(next)
        setError('')
        if (bpm) setText({ ...text, bpm: String(bpm) })
      }} />}
      <div className="fields">
        {source.type === 'youtube' && field('link', 'YouTube link', 'https://www.youtube.com/watch?v=…')}
        {field('title', 'Title', backing ? 'Named after the chords if empty' : isNew ? 'Filled in from the video if empty' : '')}
        {!backing && field('artist', 'Artist')}
        {field('genre', 'Genre')}
        {field('tags', 'Tags', 'fingerstyle, easy')}
        {field('folder', 'Folder', 'Rock/Seventies', 'folders')}
        {field('bpm', 'Tempo at full speed (BPM)', backing ? '' : 'optional')}
        {hasTimes && field('from', 'Play from', 'start')}
        {hasTimes && field('to', 'Play to', 'end')}
        {field('reference', 'Link to lyrics or chords', 'optional')}
      </div>
      <div className="row">Played on: <InstrumentChecks item={marked} onChange={setMarked} /></div>
      {text.reference.trim() && !isPhone() && (
        <label className="line"><input type="checkbox" checked={openReference} onChange={(e) => setOpenReference(e.target.checked)} />{' '}
          Open this link in the browser when it starts playing</label>
      )}
      {'fileId' in source && <p>File: {source.name}</p>}
      <datalist id="folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
      <p className="hint">Separate tags with commas. Use / for folders inside folders.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button type="submit" className="primary">Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {onDeleted && <DeleteButton note="Its recordings go too."
          onDelete={() => void run(async () => { await repository.deleteMedia(start.id); await tidyCopies(); onDeleted() })} />}
      </div>
    </form>
  )
}
