import { useEffect, useState } from 'react'
import type { MediaItem, MediaKind } from '../core/library/media'
import { MODULES } from '../core/quiz/modules'
import type { Profile } from '../data/db'
import { Guide } from '../modules/help/Help'
import { LibraryScreen } from '../modules/library/LibraryScreen'
import { ExerciseScreen } from '../modules/quiz/ExerciseScreen'
import { SessionsScreen } from '../modules/session/SessionsScreen'
import { TechniqueScreen } from '../modules/technique/TechniqueScreen'
import { AboutScreen } from './AboutScreen'
import { useBack } from './back'
import { useNarrow } from './device'
import { ProfileBar } from './ProfileBar'
import { SyncScreen } from './SyncScreen'
import { errorText, repository } from './services'

const TITLES: Record<string, string> = { sync: 'Sync', about: 'About', guide: 'Guide' }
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
  const [menuOpen, setMenuOpen] = useState(false)
  const [error, setError] = useState('')
  const narrow = useNarrow()
  const closeMenu = () => setMenuOpen(false)
  useBack(menuOpen ? closeMenu : undefined)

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
    closeMenu()
  }
  const modules = (
    <nav aria-label="Modules" className="modules">
      {PLACES.map((p) => (
        <button key={p.id} aria-current={p.id === place ? 'page' : undefined} onClick={() => go(p.id)}>{p.title}</button>
      ))}
    </nav>
  )
  return (
    <div className="page">
      {/* A practice session has a bar of its own */}
      {!running && (
        <header onKeyDown={(e) => { if (e.key === 'Escape') closeMenu() }}>
          <div className="top">
            {narrow ? <h1>{PLACES.find((p) => p.id === place)?.title ?? TITLES[place]}</h1> : modules}
            <button aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
              {narrow ? '☰ Menu' : <><span className="profile-name">{active.name}</span> ▾</>}
            </button>
          </div>
          {menuOpen && (
            <div className="menu">
              {narrow && modules}
              <ProfileBar profiles={profiles} active={active} onChange={reload} />
              <button aria-current={place === 'guide' ? 'page' : undefined} onClick={() => go('guide')}>Guide</button>
              <button aria-current={place === 'sync' ? 'page' : undefined} onClick={() => go('sync')}>Sync or back up</button>
              <button aria-current={place === 'about' ? 'page' : undefined} onClick={() => go('about')}>About</button>
            </div>
          )}
        </header>
      )}
      {quiz && (narrow ? (
        <select className="wide" aria-label="Exercise" value={exercise!.id} onChange={(e) => setExerciseId(e.target.value)}>
          {quiz.exercises.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
      ) : (
        <nav aria-label="Exercises">
          {quiz.exercises.map((e) => (
            <button key={e.id} aria-current={e === exercise ? 'page' : undefined}
              onClick={() => setExerciseId(e.id)}>{e.title}</button>
          ))}
        </nav>
      ))}
      <main>
        {place === 'sync' && <SyncScreen onChange={reload} />}
        {place === 'about' && <AboutScreen />}
        {place === 'guide' && <section><Guide /></section>}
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
