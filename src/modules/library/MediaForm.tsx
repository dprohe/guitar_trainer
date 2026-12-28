import { useState, type FormEvent } from 'react'
import {
  cleanTags, formatTime, parseTime, parseYouTube, youTubeLink, type MediaItem, type MediaKind,
} from '../../core/library/media'
import { useBack } from '../../ui/back'
import { errorText, repository } from '../../ui/services'

interface Props {
  start: MediaItem
  folders: string[]
  isNew: boolean
  onSaved: (item: MediaItem) => void
  onCancel: () => void
  onDeleted?: () => void
}

export const emptyItem = (kind: MediaKind, folder: string): MediaItem => ({
  id: crypto.randomUUID(), kind, title: '', artist: '', genre: '', tags: [], folder, bpm: null,
  source: { type: 'youtube', videoId: '' }, start: null, end: null, createdAt: Date.now(), updatedAt: 0,
})

export function MediaForm({ start, folders, isNew, onSaved, onCancel, onDeleted }: Props) {
  const { source } = start
  const [text, setText] = useState({
    link: source.type === 'youtube' && source.videoId ? youTubeLink(source.videoId) : '', title: start.title, artist: start.artist,
    genre: start.genre, tags: start.tags.join(', '), folder: start.folder, bpm: start.bpm ? String(start.bpm) : '',
    from: start.start === null ? '' : formatTime(start.start), to: start.end === null ? '' : formatTime(start.end),
  })
  const [confirming, setConfirming] = useState(false)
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
  const save = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      const link = source.type === 'youtube' ? parseYouTube(text.link) : null
      const bpm = text.bpm.trim() ? Number(text.bpm) : null
      if (bpm !== null && !(bpm >= 20 && bpm <= 400)) throw new Error('The tempo must be a number from 20 to 400.')
      onSaved(await repository.saveMedia({
        ...start, source: link ? { type: 'youtube', videoId: link.videoId } : source, title: text.title, artist: text.artist.trim(),
        genre: text.genre.trim(), tags: cleanTags(text.tags), folder: text.folder, bpm,
        start: parseTime(text.from) ?? (isNew && link ? link.start : null), end: parseTime(text.to),
      }))
    })
  }

  return (
    <form onSubmit={save}>
      <div className="fields">
        {source.type === 'youtube' && field('link', 'YouTube link', 'https://www.youtube.com/watch?v=…')}
        {field('title', 'Title', isNew ? 'Filled in from the video if empty' : '')}
        {field('artist', 'Artist')}
        {field('genre', 'Genre')}
        {field('tags', 'Tags', 'fingerstyle, easy')}
        {field('folder', 'Folder', 'Rock/Seventies', 'folders')}
        {field('bpm', 'Tempo at full speed (BPM)', 'optional')}
        {source.type !== 'tab' && field('from', 'Play from', 'start')}
        {source.type !== 'tab' && field('to', 'Play to', 'end')}
      </div>
      {source.type !== 'youtube' && <p>File: {source.name}</p>}
      <datalist id="folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
      <p className="hint">Separate tags with commas. Use / for folders inside folders.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button type="submit" className="primary">Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {onDeleted && (confirming
          ? <button type="button" className="danger"
              onClick={() => void run(async () => { await repository.deleteMedia(start.id); onDeleted() })}>Really delete</button>
          : <button type="button" onClick={() => setConfirming(true)}>Delete</button>)}
      </div>
    </form>
  )
}
