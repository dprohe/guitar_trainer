import { resultId, type InstrumentId } from '../../core/instrument'
import { playedQuizzes, quizModules } from '../../core/quiz/modules'
import { buildActivities, isQuiz, type Activity } from '../../core/session/activities'
import { duringStep, type StepRecord } from '../../core/session/record'
import { repository } from '../../ui/services'

const RATED = ['technique', 'song', 'lick', 'improv'] as const

export async function loadActivities(profileId: string, instrument: InstrumentId): Promise<Activity[]> {
  const exercises = [...quizModules(instrument).flatMap((m) => m.exercises), ...playedQuizzes(instrument)]
  const [attempts, ratings, plays, media, custom, sessions, goals] = await Promise.all([
    Promise.all(exercises.map(async (e) => [e.id, await repository.attempts(profileId, e.module, e.id)] as const)),
    Promise.all(RATED.map((m) => repository.ratings(profileId, m))),
    repository.plays(profileId),
    Promise.all((['song', 'lick', 'improv'] as const).map((kind) => repository.media(kind))),
    repository.customPatterns(), repository.sessions(profileId), repository.goals(profileId),
  ])
  const items = media.flat()
  const speeds = await Promise.all(items.map((m) => resultId(instrument, m.id)).map(async (id) =>
    [id, await repository.preference(profileId, `speed/${id}`, 100)] as const))
  return buildActivities({
    instrument,
    attempts: new Map(attempts), ratings: ratings.flat(), plays, media: items, custom, speeds: new Map(speeds), sessions, goals,
  }, Math.random)
}

/** What was scored during one activity, in words. */
export async function resultOf(profileId: string, step: StepRecord): Promise<string> {
  if (isQuiz(step.module)) {
    const answers = duringStep(await repository.attempts(profileId, step.module, step.itemId), step)
    return answers.length ? `${answers.filter((a) => a.correct).length} of ${answers.length} correct` : ''
  }
  const scores = duringStep(await repository.ratings(profileId, step.module, step.itemId), step).map((r) => r.score)
  if (scores.length === 0) return ''
  const average = scores.reduce((a, b) => a + b, 0) / scores.length
  return scores.length === 1 ? `Score ${scores[0]}` : `${scores.length} scores, average ${average.toFixed(1)}`
}

export function minutes(seconds: number): string {
  if (seconds > 0 && seconds < 60) return 'under 1 min'
  return `${Math.round(seconds / 60)} min`
}
