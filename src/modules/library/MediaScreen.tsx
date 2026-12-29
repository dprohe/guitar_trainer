import { useCallback, useEffect, useState } from 'react'
import { sourceKey, type MediaItem } from '../../core/library/media'
import { DEFAULT_AUTO, PERCENT, type AutoTempo } from '../../core/technique/coach'
import { scoresAtTempo } from '../../core/technique/history'
import { useBack } from '../../ui/back'
import { errorText, repository, stopAudio, warmUpRecorder } from '../../ui/services'
import { BackingPlayer } from '../backing/BackingPlayer'
import { GoalPanel } from '../practice/GoalPanel'
import { DEFAULT_KEYS } from '../practice/keys'
import type { SessionControl } from '../practice/session'
import { RatingProgress } from '../practice/RatingProgress'
import { MediaForm } from './MediaForm'
import { MediaPlayer } from './MediaPlayer'
import { TabPlayer } from './TabPlayer'
import type { PlayerStart } from './usePractice'

interface Props {
  profileId: string
  item: MediaItem
  folders?: string[]
  autoPlay?: boolean
  onBack?: () => void
  /** Set when opened by a practice session, which has its own controls */
  session?: SessionControl
  onFinished?: () => void
  /** Offered for songs: opens a lick that was just made */
  onOpenLick?: (lick: MediaItem) => void
}

export function MediaScreen({ profileId, item: initial, folders = [], autoPlay = false, onBack = () => {}, session, onFinished, onOpenLick }: Props) {
  const [item, setItem] = useState(initial)
  const [view, setView] = useState<'practice' | 'progress' | 'edit'>('practice')
  const [start, setStart] = useState<PlayerStart>()
  const [lick, setLick] = useState<MediaItem>()
  const [corrected, setCorrected] = useState(0)
  const [error, setError] = useState('')
  const { id, kind } = initial
  useBack(session ? undefined : onBack)

  // Read again on each visit, since practicing changes the speed and scores.
  const load = useCallback(async (): Promise<PlayerStart> => {
    const [speed, auto, ratings, keys] = await Promise.all([
      repository.preference(profileId, `speed/${id}`, 100),
      repository.preference<AutoTempo>(profileId, 'autoSpeed', DEFAULT_AUTO),
      repository.ratings(profileId, kind, id),
      repository.localSetting('scoreKeys', DEFAULT_KEYS),
      warmUpRecorder(),
    ])
    // Improvising is about the music, not about getting faster.
    const rules = kind === 'improv' ? { ...auto, enabled: false } : auto
    return { speed, auto: rules, scores: scoresAtTempo(ratings, speed), keys }
  }, [profileId, id, kind])

  useEffect(() => {
    stopAudio()
    if (view !== 'practice') return
    let current = true
    load().then((s) => { if (current) setStart(s) }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [view, load])

  const show = (next: typeof view) => {
    if (next === view) return
    setStart(undefined)
    setView(next)
  }

  const Player = item.source.type === 'tab' ? TabPlayer : item.source.type === 'backing' ? BackingPlayer : MediaPlayer
  return (
    <section>
      {!session && <div className="row">
        <button onClick={onBack}>Back</button>
        <button aria-pressed={view === 'practice'} onClick={() => show('practice')}>Practice</button>
        <button aria-pressed={view === 'progress'} onClick={() => show('progress')}>Progress</button>
        <button aria-pressed={view === 'edit'} onClick={() => show('edit')}>Edit or delete</button>
      </div>}
      <h2>{item.title || 'Loading title…'}{item.artist && ` – ${item.artist}`}</h2>
      {error && <p role="alert" className="error">{error}</p>}
      {lick && (
        <p role="status">Saved “{lick.title}” in Licks.{' '}
          <button className="link" onClick={() => onOpenLick?.(lick)}>Open it</button></p>
      )}
      {!session && kind !== 'improv' && view !== 'edit' && (
        <GoalPanel key={`${view}/${corrected}`} profileId={profileId} module={kind} itemId={id} unit="%" suggested={100} limits={PERCENT} />
      )}
      {view === 'progress' ? <RatingProgress profileId={profileId} module={kind} itemId={id} unit="%" onDeleted={() => setCorrected((n) => n + 1)} />
        : view === 'edit' ? (
          <MediaForm start={item} folders={folders} isNew={false} onCancel={() => show('practice')} onDeleted={onBack}
            onSaved={(saved) => { setItem(saved); show('practice') }} />
        ) : start ? (
          <Player key={sourceKey(item.source)} profileId={profileId} item={item} start={start} autoPlay={autoPlay} onItemSaved={setItem}
            session={session} onFinished={onFinished} onLickMade={onOpenLick && setLick} />
        ) : <p>Loading…</p>}
    </section>
  )
}
