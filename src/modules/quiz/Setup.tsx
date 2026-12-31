import { useState, type FormEvent } from 'react'
import { IN_A_ROW } from '../../core/quiz/phrases'
import type { ExerciseDefinition, QuizSettings } from '../../core/quiz/types'
import { GUITAR, MAX_FRET } from '../../core/theory/fretboard'
import { CLEAN_MOVES } from '../../core/voice/move'
import { sungName, TOLERANCES, USUAL_RANGE } from '../../core/voice/voice'
import { Toggles } from '../../ui/Toggles'
import { COMMON_ROOTS } from '../../core/theory/notes'
import { DeleteButton } from '../../ui/DeleteButton'
import { errorText, repository } from '../../ui/services'
import { HelpButton } from '../help/Help'

interface Props {
  exercise: ExerciseDefinition
  settings: QuizSettings
  custom: string[]
  onChange: (settings: QuizSettings) => void
  onCustomAdded: (text: string) => void
  onCustomDeleted: (text: string) => void
  onStart: () => void
}

function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((i) => i !== item) : [...list, item]
}

/** Asks for a trial question, so the exercise itself decides what is allowed. */
function findProblem(exercise: ExerciseDefinition, settings: QuizSettings, custom: string[]): string {
  try {
    exercise.generate(settings, () => 0, custom)
    return ''
  } catch (e) {
    return errorText(e)
  }
}

const FRET_RANGES: [string, [number, number]][] = [
  ['0 to 4', [0, 4]], ['0 to 11', [0, 11]], ['12 to 24', [12, 24]], ['All', [0, MAX_FRET]],
]

export function Setup({ exercise, settings, custom, onChange, onCustomAdded, onCustomDeleted, onStart }: Props) {
  const items = exercise.catalogue(custom)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const count = items.filter((i) => settings.items.includes(i.id)).length
  const problem = findProblem(exercise, settings, custom)
  const { strings, frets } = settings
  const neck = exercise.neck ?? GUITAR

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

  const deleteCustom = (gone: string) => {
    repository.deleteProgression(gone).then(() => {
      onCustomDeleted(gone)
      onChange({ ...settings, items: settings.items.filter((i) => i !== gone) })
    }, (e: unknown) => setError(errorText(e)))
  }

  const fretSelect = (label: string, index: 0 | 1) => frets && (
    <label>{label}{' '}
      <select value={frets[index]} onChange={(e) => {
        const next: [number, number] = [...frets]
        next[index] = Number(e.target.value)
        onChange({ ...settings, frets: next })
      }}>
        {Array.from({ length: MAX_FRET + 1 }, (_, f) => <option key={f}>{f}</option>)}
      </select>
    </label>
  )

  return (
    <section>
      <div className="row">
        <span>Presets:</span>
        {exercise.presets.map((p) => (
          <button key={p.name} onClick={() => onChange({ ...settings, items: [...p.items] })}>{p.name}</button>
        ))}
      </div>
      <fieldset>
        <legend>{exercise.itemsTitle} ({count} selected)</legend>
        <div className="grid">
          {items.map((i) => (
            <div key={i.id} className="with-help">
              <label>
                <input type="checkbox" checked={settings.items.includes(i.id)}
                  onChange={() => onChange({ ...settings, items: toggle(settings.items, i.id) })} /> {i.label}
              </label>
              {exercise.itemHelp && <HelpButton kind={exercise.itemHelp} id={i.id} />}
            </div>
          ))}
        </div>
      </fieldset>
      {exercise.id === 'progression' && (
        <form onSubmit={(e) => void addCustom(e)}>
          <div className="row">
            <label>Add your own{' '}
              <input value={text} placeholder="I -> IV -> ii -> V7" onChange={(e) => setText(e.target.value)} />
            </label>
            <button type="submit">Add</button>
          </div>
          <p className="hint">Capitals are major, lower case is minor. Examples: bVII, V7, Imaj7, iiø7, vii°, Vsus4.</p>
          {error && <p role="alert" className="error">{error}</p>}
          {custom.length > 0 && (
            <details>
              <summary>Your own progressions</summary>
              {custom.map((c) => {
                const label = items.find((i) => i.id === c)?.label ?? c
                return (
                  <div key={c} className="row"><span>{label}</span>
                    <DeleteButton name={`Delete ${label}`} note="Your answers stay." onDelete={() => deleteCustom(c)} /></div>
                )
              })}
            </details>
          )}
        </form>
      )}
      {exercise.styles.length > 1 && (
        <fieldset>
          <legend>{exercise.stylesTitle}</legend>
          {exercise.styles.map((s) => (
            <div key={s.id} className="line with-help">
              <label>
                <input type="checkbox" checked={settings.styles.includes(s.id)}
                  onChange={() => onChange({ ...settings, styles: toggle(settings.styles, s.id) })} /> {s.label}
              </label>
              {exercise.styleHelp && <HelpButton kind={exercise.styleHelp} id={s.id} />}
            </div>
          ))}
        </fieldset>
      )}
      {settings.roots && (
        <Toggles title="Root notes" options={COMMON_ROOTS.map((r) => ({ id: r, label: r }))} value={settings.roots}
          onChange={(roots) => onChange({ ...settings, roots })} />
      )}
      {strings && frets && (
        <fieldset>
          <legend>Part of the neck</legend>
          <div className="row">
            {neck.strings.map((s) => (
              <label key={s}>
                <input type="checkbox" checked={strings.includes(s)}
                  onChange={() => onChange({ ...settings, strings: toggle(strings, s) })} /> {s} ({neck.names[s]})
              </label>
            ))}
          </div>
          <div className="row">
            {fretSelect('From fret', 0)}
            {fretSelect('to', 1)}
            {FRET_RANGES.map(([name, range]) => (
              <button key={name} onClick={() => onChange({ ...settings, frets: range })}>{name === 'All' ? 'Whole neck' : name}</button>
            ))}
          </div>
        </fieldset>
      )}
      {settings.startNote !== undefined && (
        <fieldset>
          <legend>How it goes</legend>
          <div className="row">
            <label><input type="checkbox" checked={settings.startNote} onChange={(e) => onChange({ ...settings, startNote: e.target.checked })} /> Play the first note</label>
            <label><input type="checkbox" checked={settings.eighths ?? false} onChange={(e) => onChange({ ...settings, eighths: e.target.checked })} /> With eighth notes</label>
            <label>Length{' '}
              <select value={settings.bars} onChange={(e) => onChange({ ...settings, bars: Number(e.target.value) })}>
                {[2, 4].map((n) => <option key={n} value={n}>{n} bars</option>)}
              </select>
            </label>
          </div>
          <p className="hint">Without the first note you choose your own, and it is right in any key, as long as the notes fit together.</p>
        </fieldset>
      )}
      {settings.showFirst !== undefined && (
        <fieldset>
          <legend>How it goes</legend>
          <div className="row">
            <label><input type="checkbox" checked={settings.showFirst} onChange={(e) => onChange({ ...settings, showFirst: e.target.checked })} /> Show the name of the first note</label>
            <label><input type="checkbox" checked={settings.showKey ?? false} onChange={(e) => onChange({ ...settings, showKey: e.target.checked })} /> Show the key and scale</label>
            <label><input type="checkbox" checked={settings.eighths ?? false} onChange={(e) => onChange({ ...settings, eighths: e.target.checked })} /> With eighth notes</label>
            <label><input type="checkbox" checked={settings.grow ?? false} onChange={(e) => onChange({ ...settings, grow: e.target.checked })} /> Add longer phrases after {IN_A_ROW} right in a row</label>
          </div>
        </fieldset>
      )}
      {settings.tolerance !== undefined && (
        <fieldset>
          <legend>What counts as right</legend>
          <div className="row">
            <label>At most{' '}
              <select value={settings.tolerance} onChange={(e) => onChange({ ...settings, tolerance: Number(e.target.value) })}>
                {TOLERANCES.map((t) => <option key={t} value={t}>{t} cents off</option>)}
              </select>
            </label>
            {settings.anyOctave !== undefined && <label><input type="checkbox" checked={settings.anyOctave} onChange={(e) => onChange({ ...settings, anyOctave: e.target.checked })} /> In any octave</label>}
            {settings.guide !== undefined && <label><input type="checkbox" checked={settings.guide} onChange={(e) => onChange({ ...settings, guide: e.target.checked })} /> Play my part softly while I sing</label>}
            {settings.playChords !== undefined && <label><input type="checkbox" checked={settings.playChords} onChange={(e) => onChange({ ...settings, playChords: e.target.checked })} /> Play the chords</label>}
            {settings.cleanMove !== undefined && <label>Move to the second note in{' '}
              <select value={settings.cleanMove} onChange={(e) => onChange({ ...settings, cleanMove: Number(e.target.value) })}>
                {CLEAN_MOVES.map((ms) => <option key={ms} value={ms}>{ms} ms or less</option>)}
              </select>
            </label>}
          </div>
          <p className="hint">A half step has 100 cents. {exercise.defaults.tolerance} is a good start, and fewer is stricter.
            {settings.cleanMove !== undefined && ' For the move, 200 ms (a fifth of a second) is a good start.'}
            {(settings.guide ?? settings.startNote ?? settings.showFirst) !== undefined && ' At least 8 of 10 notes have to be right.'}</p>
        </fieldset>
      )}
      {exercise.adjustableTempo && (
        <label className="line">Tempo: {settings.tempo} BPM{' '}
          <input type="range" min={40} max={240} step={5} value={settings.tempo}
            onChange={(e) => onChange({ ...settings, tempo: Number(e.target.value) })} />
        </label>
      )}
      <div className="row">
        <button className="primary" disabled={problem !== ''} onClick={onStart}>Start</button>
        {problem && <span role="alert">{problem}</span>}
      </div>
      {settings.range && (settings.range.join() === USUAL_RANGE.join()
        ? <p>These notes may be too high or low for you. Open <strong>Your range</strong> first to fit them to your voice.</p>
        : <p className="hint">Your range is {sungName(settings.range[0])} to {sungName(settings.range[1])}. Change it under <strong>Your range</strong>.</p>)}
    </section>
  )
}
