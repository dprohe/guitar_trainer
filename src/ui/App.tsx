import { useEffect, useState } from 'react'
import type { MediaItem, MediaKind } from '../core/library/media'
import { MODULES } from '../core/quiz/modules'
import type { Profile } from '../data/db'
import { LibraryScreen } from '../modules/library/LibraryScreen'
import { ExerciseScreen } from '../modules/quiz/ExerciseScreen'
import { SessionsScreen } from '../modules/session/SessionsScreen'
import { TechniqueScreen } from '../modules/technique/TechniqueScreen'
import { ProfileBar } from './ProfileBar'
import { errorText, repository } from './services'

const LIBRARIES: readonly { id: MediaKind; title: string }[] = [
  { id: 'song', title: 'Songs' }, { id: 'lick', title: 'Licks' }, { id: 'improv', title: 'Improv' },
]
const PLACES = [
  { id: 'session', title: 'Sessions' },
  ...MODULES.map(({ id, title }) => ({ id, title })), { id: 'technique', title: 'Technique' }, ...LIBRARIES,
]

export function App() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [active, setActive] = useState<Profile>()
  const [place, setPlace] = useState(PLACES[0]!.id)
  const [exerciseId, setExerciseId] = useState<string>()
  const [openItem, setOpenItem] = useState<MediaItem>()
  /** A practice session has its own way out */
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')

  const reload = async () => {
    const loaded = await repository.loadProfiles()
    setProfiles(loaded.profiles)
    setActive(loaded.active)
  }
  useEffect(() => {
    repository.loadProfiles().then(
      (loaded) => { setProfiles(loaded.profiles); setActive(loaded.active) },
      (e: unknown) => setError(errorText(e)),
    )
  }, [])

  if (error) return <p role="alert" className="error page">Could not open saved data: {error}</p>
  if (!active) return <p className="page">Loading…</p>

  const quiz = MODULES.find((m) => m.id === place)
  const exercise = quiz && (quiz.exercises.find((e) => e.id === exerciseId) ?? quiz.exercises[0]!)
  const library = LIBRARIES.find((l) => l.id === place)
  const go = (id: string, item?: MediaItem) => {
    setPlace(id)
    setExerciseId(undefined)
    setOpenItem(item)
  }
  return (
    <div className="page">
      <header>
        <h1>Guitar Trainer</h1>
        {!running && <ProfileBar profiles={profiles} active={active} onChange={reload} />}
      </header>
      {!running && <nav aria-label="Modules" className="modules">
        {PLACES.map((p) => (
          <button key={p.id} aria-current={p.id === place ? 'page' : undefined} onClick={() => go(p.id)}>{p.title}</button>
        ))}
      </nav>}
      {quiz && (
        <nav aria-label="Exercises">
          {quiz.exercises.map((e) => (
            <button key={e.id} aria-current={e === exercise ? 'page' : undefined}
              onClick={() => setExerciseId(e.id)}>{e.title}</button>
          ))}
        </nav>
      )}
      <main>
        {place === 'session' && <SessionsScreen key={active.id} profileId={active.id} onRunning={setRunning} />}
        {exercise && <ExerciseScreen key={`${active.id}/${exercise.id}`} profileId={active.id} exercise={exercise} />}
        {place === 'technique' && <TechniqueScreen key={active.id} profileId={active.id} />}
        {library && (
          <LibraryScreen key={`${active.id}/${library.id}/${openItem?.id}`} profileId={active.id} kind={library.id}
            initial={openItem} onOpenLick={(lick) => go('lick', lick)} />
        )}
      </main>
    </div>
  )
}
