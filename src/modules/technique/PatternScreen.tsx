import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { DEFAULT_AUTO, MAX_TEMPO, MIN_TEMPO, type AutoTempo } from '../../core/technique/coach'
import { forKit } from '../../core/technique/drumKey'
import { scoresAtTempo } from '../../core/technique/history'
import type { Pattern } from '../../core/technique/patterns'
import type { VoiceMoves } from '../../core/voice/patterns'
import { USUAL_RANGE, type VoiceRange } from '../../core/voice/voice'
import { useBack } from '../../ui/back'
import { useDrumKey } from '../../ui/drumKey'
import { errorText, repository, warmUpRecorder } from '../../ui/services'
import { GoalPanel } from '../practice/GoalPanel'
import { DEFAULT_KEYS } from '../practice/keys'
import type { SessionControl } from '../practice/session'
import { TimingHistory } from '../practice/TimingHistory'
import { RatingProgress } from '../practice/RatingProgress'
import { Player, type PlayerStart } from './Player'

interface Props {
  profileId: string
  pattern: Pattern
  onBack?: () => void
  /** Starts with the progress instead of the player */
  showProgress?: boolean
  /** Shown below the name, to change what is practiced */
  picker?: ReactNode
  /** Set when opened by a practice session, which has its own controls */
  session?: SessionControl
}

export function PatternScreen({ profileId, pattern, onBack, session, picker, showProgress = false }: Props) {
  const [view, setView] = useState<'practice' | 'progress'>(showProgress ? 'progress' : 'practice')
  const [start, setStart] = useState<PlayerStart>()
  const [corrected, setCorrected] = useState(0)
  const [error, setError] = useState('')
  useBack(onBack)
  const { key } = useDrumKey()
  /** Without the drums that the user does not have */
  const playable = useMemo(() => (pattern.drums ? { ...pattern, drums: forKit(pattern.drums, key) } : pattern), [pattern, key])

  // Read again on each visit, since practicing changes the tempo and scores.
  const load = useCallback(async (): Promise<PlayerStart> => {
    const [tempo, auto, ratings, keys, tone, range, moves] = await Promise.all([
      repository.preference(profileId, `tempo/${pattern.id}`, pattern.defaultTempo),
      repository.preference<AutoTempo>(profileId, 'autoTempo', DEFAULT_AUTO),
      repository.ratings(profileId, 'technique', pattern.id),
      repository.localSetting('scoreKeys', DEFAULT_KEYS),
      repository.tone(),
      repository.preference<VoiceRange>(profileId, 'voiceRange', USUAL_RANGE),
      repository.preference<VoiceMoves>(profileId, 'voiceMoves', 'up'),
      warmUpRecorder(),
    ])
    return { tempo, auto, scores: scoresAtTempo(ratings, tempo), keys, tone, voice: { range, moves } }
  }, [profileId, pattern])

  useEffect(() => {
    if (view !== 'practice') return
    let current = true
    load().then((s) => { if (current) setStart(s) }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [view, load])

  return (
    <section>
      {!session && <div className="row">
        <button onClick={onBack}>Back</button>
        <button aria-pressed={view === 'practice'} onClick={() => setView('practice')}>Practice</button>
        <button aria-pressed={view === 'progress'} onClick={() => { setStart(undefined); setView('progress') }}>Progress</button>
      </div>}
      <h2>{pattern.name}</h2>
      {picker}
      {error && <p role="alert" className="error">{error}</p>}
      {!session && (
        <GoalPanel key={`${view}/${corrected}`} profileId={profileId} module="technique" itemId={pattern.id} unit="BPM"
          suggested={pattern.defaultTempo + 20} limits={{ min: MIN_TEMPO, max: MAX_TEMPO }} />
      )}
      {view === 'progress' ? <>
        <RatingProgress profileId={profileId} module="technique" itemId={pattern.id} unit="BPM" onDeleted={() => setCorrected((n) => n + 1)} />
        {!pattern.voice && <TimingHistory profileId={profileId} itemId={pattern.id} />}
      </>
        : start ? <Player profileId={profileId} pattern={playable} start={start} session={session} /> : <p>Loading…</p>}
    </section>
  )
}
