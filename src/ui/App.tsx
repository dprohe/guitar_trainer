import { useEffect, useState } from 'react'
import { MODULES, type ModuleDefinition } from '../core/quiz/modules'
import type { Profile } from '../data/db'
import { ExerciseScreen } from '../modules/quiz/ExerciseScreen'
import { TechniqueScreen } from '../modules/technique/TechniqueScreen'
import { ProfileBar } from './ProfileBar'
import { errorText, repository } from './services'

export function App() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [active, setActive] = useState<Profile>()
  /** Undefined while the technique module is open */
  const [module, setModule] = useState<ModuleDefinition | undefined>(MODULES[0])
  const [exercise, setExercise] = useState(MODULES[0]!.exercises[0]!)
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
  return (
    <div className="page">
      <header>
        <h1>Guitar Trainer</h1>
        <ProfileBar profiles={profiles} active={active} onChange={reload} />
      </header>
      <nav aria-label="Modules" className="modules">
        {MODULES.map((m) => (
          <button key={m.id} aria-current={m === module ? 'page' : undefined}
            onClick={() => { setModule(m); setExercise(m.exercises[0]!) }}>{m.title}</button>
        ))}
        <button aria-current={!module ? 'page' : undefined} onClick={() => setModule(undefined)}>Technique</button>
      </nav>
      {module && <nav aria-label="Exercises">
        {module.exercises.map((e) => (
          <button key={e.id} aria-current={e === exercise ? 'page' : undefined}
            onClick={() => setExercise(e)}>{e.title}</button>
        ))}
      </nav>}
      <main>
        {module
          ? <ExerciseScreen key={`${active.id}/${exercise.id}`} profileId={active.id} exercise={exercise} />
          : <TechniqueScreen key={active.id} profileId={active.id} />}
      </main>
    </div>
  )
}
