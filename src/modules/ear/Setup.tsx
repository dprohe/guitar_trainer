import { useState, type FormEvent } from 'react'
import { catalogue, EAR_EXERCISES } from '../../core/quiz/ear'
import type { EarExercise, QuizSettings } from '../../core/quiz/types'
import { errorText, repository } from '../../ui/services'
import { STYLE_LABELS } from './labels'

interface Props {
  exercise: EarExercise
  settings: QuizSettings
  custom: string[]
  onChange: (settings: QuizSettings) => void
  onCustomAdded: (text: string) => void
  onStart: () => void
}

function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((i) => i !== item) : [...list, item]
}

export function Setup({ exercise, settings, custom, onChange, onCustomAdded, onStart }: Props) {
  const definition = EAR_EXERCISES[exercise]
  const items = catalogue(exercise, custom)
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  const chosen = items.filter((i) => settings.items.includes(i.id)).length
  const problem = chosen < 2 ? 'Choose at least two items.'
    : settings.styles.length === 0 ? 'Choose at least one way to play the notes.' : ''

  const addCustom = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const added = await repository.addProgression(text)
      onCustomAdded(added)
      onChange({ ...settings, items: [...settings.items, added] })
      setText('')
      setError('')
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <section>
      <div className="row">
        <span>Presets:</span>
        {definition.presets.map((p) => (
          <button key={p.name} onClick={() => onChange({ ...settings, items: [...p.items] })}>{p.name}</button>
        ))}
      </div>
      <fieldset>
        <legend>Include ({chosen} selected)</legend>
        <div className="grid">
          {items.map((i) => (
            <label key={i.id}>
              <input type="checkbox" checked={settings.items.includes(i.id)}
                onChange={() => onChange({ ...settings, items: toggle(settings.items, i.id) })} /> {i.label}
            </label>
          ))}
        </div>
      </fieldset>
      {exercise === 'progression' && (
        <form onSubmit={(e) => void addCustom(e)}>
          <div className="row">
            <label>Add your own{' '}
              <input value={text} placeholder="I -> IV -> ii -> V7" onChange={(e) => setText(e.target.value)} />
            </label>
            <button type="submit">Add</button>
          </div>
          <p className="hint">Capitals are major, lower case is minor. Examples: bVII, V7, Imaj7, iiø7, vii°, Vsus4.</p>
          {error && <p role="alert" className="error">{error}</p>}
        </form>
      )}
      {definition.styles.length > 1 && (
        <fieldset>
          <legend>Play the notes</legend>
          {definition.styles.map((s) => (
            <label key={s} className="line">
              <input type="checkbox" checked={settings.styles.includes(s)}
                onChange={() => onChange({ ...settings, styles: toggle(settings.styles, s) })} /> {STYLE_LABELS[s]}
            </label>
          ))}
        </fieldset>
      )}
      {exercise !== 'pitch' && (
        <label className="line">Tempo: {settings.tempo} BPM{' '}
          <input type="range" min={40} max={240} step={5} value={settings.tempo}
            onChange={(e) => onChange({ ...settings, tempo: Number(e.target.value) })} />
        </label>
      )}
      <div className="row">
        <button className="primary" disabled={problem !== ''} onClick={onStart}>Start</button>
        {problem && <span>{problem}</span>}
      </div>
    </section>
  )
}
