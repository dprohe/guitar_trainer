import { memo, useEffect, useState } from 'react'
import type { MediaItem } from '../../core/library/media'
import { songIdOf } from '../../core/instrument'
import { findExercise } from '../../core/quiz/modules'
import { isQuiz, type Activity } from '../../core/session/activities'
import { findPattern } from '../../core/technique/library'
import type { Pattern } from '../../core/technique/patterns'
import { errorText, repository } from '../../ui/services'
import { MediaScreen } from '../library/MediaScreen'
import type { SessionControl } from '../practice/session'
import { ExerciseScreen } from '../quiz/ExerciseScreen'
import { PatternScreen } from '../technique/PatternScreen'

interface Props {
  profileId: string
  activity: Activity
  session: SessionControl
}

/** Opens any activity with its own remembered settings. */
export const ActivityView = memo(function ActivityView({ profileId, activity, session }: Props) {
  const { module, itemId } = activity
  const [found, setFound] = useState<{ pattern?: Pattern; media?: MediaItem }>()
  const [error, setError] = useState('')
  const exercise = isQuiz(module) ? findExercise(itemId) : undefined
  const needsLoading = !exercise

  useEffect(() => {
    if (!needsLoading) return
    let current = true
    const load = async () => {
      const next = module === 'song' || module === 'lick' || module === 'improv'
        ? { media: (await repository.media(module)).find((m) => m.id === songIdOf(itemId)) }
        : { pattern: findPattern(itemId, await repository.customPatterns()) }
      if (!current) return
      if (Object.values(next)[0]) setFound(next as typeof found)
      else setError('This is no longer there.')
    }
    load().catch((e: unknown) => { if (current) setError(errorText(e)) })
    return () => { current = false }
  }, [needsLoading, module, itemId])

  if (error) return <p role="alert" className="error">{error}</p>
  if (exercise) return <ExerciseScreen profileId={profileId} exercise={exercise} session={session} />
  if (found?.media) return <MediaScreen profileId={profileId} item={found.media} session={session} />
  if (found?.pattern) return <PatternScreen profileId={profileId} pattern={found.pattern} session={session} />
  return <p>Loading…</p>
})
