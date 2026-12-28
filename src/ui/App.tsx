import { useEffect, useState } from 'react'
import { EAR_EXERCISES } from '../core/quiz/ear'
import type { EarExercise } from '../core/quiz/types'
import type { Profile } from '../data/db'
import { EarExerciseScreen } from '../modules/ear/EarExerciseScreen'
import { ProfileBar } from './ProfileBar'
import { errorText, repository } from './services'

export function App() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [active, setActive] = useState<Profile>()
  const [exercise, setExercise] = useState<EarExercise>('interval')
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
        <h1>Ear training</h1>
        <ProfileBar profiles={profiles} active={active} onChange={reload} />
      </header>
      <nav aria-label="Exercises">
        {Object.values(EAR_EXERCISES).map((e) => (
          <button key={e.id} aria-current={e.id === exercise ? 'page' : undefined}
            onClick={() => setExercise(e.id as EarExercise)}>{e.title}</button>
        ))}
      </nav>
      <main>
        <EarExerciseScreen key={`${active.id}/${exercise}`} profileId={active.id} exercise={exercise} />
      </main>
    </div>
  )
}
