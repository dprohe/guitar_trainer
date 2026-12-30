import { useEffect, useState } from 'react'
import { instrumentName, INSTRUMENTS, type InstrumentId } from '../core/instrument'
import type { MediaItem, MediaKind } from '../core/library/media'
import { quizModules } from '../core/quiz/modules'
import { USUAL_KEY, type DrumKey } from '../core/technique/drumKey'
import { hasTechnique } from '../core/technique/library'
import type { Profile } from '../data/db'
import { Guide } from '../modules/help/Help'
import { LibraryScreen } from '../modules/library/LibraryScreen'
import { ExerciseScreen } from '../modules/quiz/ExerciseScreen'
import { SessionsScreen } from '../modules/session/SessionsScreen'
import { TechniqueScreen } from '../modules/technique/TechniqueScreen'
import { AboutScreen } from './AboutScreen'
import { useBack } from './back'
import { useNarrow } from './device'
import { DrumKeyContext } from './drumKey'
import { InstrumentContext } from './instrument'
import { ProfileBar } from './ProfileBar'
import { SectionPicker } from './SectionPicker'
import { SyncScreen } from './SyncScreen'
import { errorText, loadDrumKit, repository } from './services'

const TITLES: Record<string, string> = { sync: 'Sync', about: 'About', guide: 'Guide' }
const LIBRARIES: readonly { id: MediaKind; title: string }[] = [
  { id: 'song', title: 'Songs' }, { id: 'lick', title: 'Licks' }, { id: 'improv', title: 'Improv' },
]
const placesFor = (instrument: InstrumentId) => [
  { id: 'session', title: 'Sessions' },
  ...quizModules(instrument).map(({ id, title }) => ({ id, title })), ...(hasTechnique(instrument) ? [{ id: 'technique', title: 'Technique' }] : []), ...LIBRARIES,
]

/** Remembered on this device only: the drums may be at the computer and the guitar with the phone. */
const instrumentKey = (profile: Profile) => `instrument/${profile.id}`
async function loadStart() {
  const { profiles, active } = await repository.loadProfiles()
  await loadDrumKit()
  const [instrument, drumKey] = await Promise.all([
    repository.localSetting<InstrumentId>(instrumentKey(active), 'guitar'), repository.preference<DrumKey>(active.id, 'drumKey', USUAL_KEY),
  ])
  return { profiles, active, instrument, drumKey }
}

export function App() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [active, setActive] = useState<Profile>()
  const [instrument, setInstrument] = useState<InstrumentId>('guitar')
  const [place, setPlace] = useState('session')
  const [drumKey, setDrumKey] = useState(USUAL_KEY)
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
    const loaded = await loadStart()
    setProfiles(loaded.profiles)
    setActive(loaded.active)
    setInstrument(loaded.instrument)
    setDrumKey(loaded.drumKey)
  }
  useEffect(() => {
    loadStart().then(
      (loaded) => { setProfiles(loaded.profiles); setActive(loaded.active); setInstrument(loaded.instrument); setDrumKey(loaded.drumKey) },
      (e: unknown) => setError(errorText(e)),
    )
  }, [])

  if (error) return <p role="alert" className="error page">Could not open saved data: {error}</p>
  if (!active) return <p className="page">Loading…</p>

  const places = placesFor(instrument)
  const quiz = quizModules(instrument).find((m) => m.id === place)
  const exercise = quiz && (quiz.exercises.find((e) => e.id === exerciseId) ?? quiz.exercises[0]!)
  const library = LIBRARIES.find((l) => l.id === place)
  const go = (id: string, item?: MediaItem) => {
    setPlace(id)
    setExerciseId(undefined)
    setOpenItem(item)
    closeMenu()
  }
  const changeInstrument = (next: InstrumentId) => {
    setInstrument(next)
    if (place !== 'guide' ? !TITLES[place] && !placesFor(next).some((p) => p.id === place) : next === 'drums') setPlace('session')
    // What was open may not exist for the other instrument.
    setExerciseId(undefined)
    setOpenItem(undefined)
    repository.saveLocalSetting(instrumentKey(active), next).catch((e: unknown) => setError(errorText(e)))
  }
  const changeDrumKey = (next: DrumKey) => {
    setDrumKey(next)
    repository.savePreference(active.id, 'drumKey', next).catch((e: unknown) => setError(errorText(e)))
  }
  const player = `${active.id}/${instrument}`
  const modules = (
    <nav aria-label="Modules" className="modules">
      {places.map((p) => (
        <button key={p.id} aria-current={p.id === place ? 'page' : undefined} onClick={() => go(p.id)}>{p.title}</button>
      ))}
    </nav>
  )
  return (
    <InstrumentContext value={instrument}><DrumKeyContext value={{ key: drumKey, change: changeDrumKey }}><div className="page">
      {/* A practice session has a bar of its own */}
      {!running && (
        <header onKeyDown={(e) => { if (e.key === 'Escape') closeMenu() }}>
          <div className="top">
            {narrow ? <h1>{places.find((p) => p.id === place)?.title ?? TITLES[place]}</h1> : modules}
            <button aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
              {narrow ? '☰ Menu' : <><span className="profile-name">{active.name}</span>{instrument !== 'guitar' && ` · ${instrumentName(instrument)}`} ▾</>}
            </button>
          </div>
          {menuOpen && (
            <div className="menu">
              {narrow && modules}
              <label>Instrument{' '}
                <select value={instrument} onChange={(e) => changeInstrument(e.target.value as InstrumentId)}>
                  {INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </select>
              </label>
              <ProfileBar profiles={profiles} active={active} onChange={reload} />
              {/* It explains notes, chords and scales */}
              {instrument !== 'drums' && <button aria-current={place === 'guide' ? 'page' : undefined} onClick={() => go('guide')}>Guide</button>}
              <button aria-current={place === 'sync' ? 'page' : undefined} onClick={() => go('sync')}>Sync or back up</button>
              <button aria-current={place === 'about' ? 'page' : undefined} onClick={() => go('about')}>About</button>
            </div>
          )}
        </header>
      )}
      {quiz && <SectionPicker sections={quiz.exercises} current={exercise!.id} onChange={setExerciseId} />}
      <main>
        {place === 'sync' && <SyncScreen onChange={reload} />}
        {place === 'about' && <AboutScreen />}
        {place === 'guide' && <section><Guide /></section>}
        {place === 'session' && <SessionsScreen key={player} profileId={active.id} onRunning={setRunning} />}
        {exercise && <ExerciseScreen key={`${active.id}/${exercise.id}`} profileId={active.id} exercise={exercise} />}
        {place === 'technique' && <TechniqueScreen key={player} profileId={active.id} />}
        {library && (
          <LibraryScreen key={`${player}/${library.id}/${openItem?.id}`} profileId={active.id} kind={library.id}
            initial={openItem} onOpenLick={(lick) => go('lick', lick)} />
        )}
      </main>
    </div></DrumKeyContext></InstrumentContext>
  )
}
