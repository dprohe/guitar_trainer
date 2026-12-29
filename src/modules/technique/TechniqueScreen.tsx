import { useCallback, useEffect, useState } from 'react'
import type { CustomPattern } from '../../core/technique/customPattern'
import { COMMON_CHANGES } from '../../core/technique/chordChanges'
import { TECHNIQUE_EXERCISES } from '../../core/technique/exercises'
import { findPattern } from '../../core/technique/library'
import type { Pattern } from '../../core/technique/patterns'
import { STRUM_EXERCISES, type StrumSpec } from '../../core/technique/strumming'
import type { ScaleSpec } from '../../core/technique/scalePatterns'
import { dayKey } from '../../core/stats/stats'
import { errorText, repository, stopAudio } from '../../ui/services'
import { Tuner } from '../tuner/Tuner'
import { ChordPicker, FIRST_CHANGES, type ChordChoice } from './ChordPicker'
import { Metronome } from './Metronome'
import { emptyPattern, PatternEditor } from './PatternEditor'
import { PatternScreen } from './PatternScreen'
import { FIRST_SCALE, ScalePicker } from './ScalePicker'
import { FIRST_STRUM, StrumPicker } from './StrumPicker'

interface Recent {
  pattern: Pattern
  tempo: number
  average: number
  at: number
}

const RECENT = 8

async function loadLibrary(profileId: string) {
  const [custom, ratings, scale, chords, strum, strums] = await Promise.all([
    repository.customPatterns(), repository.ratings(profileId, 'technique'),
    repository.preference<Partial<ScaleSpec>>(profileId, 'scalePicker', {}),
    repository.preference<Partial<ChordChoice>>(profileId, 'chordPicker', {}),
    repository.preference<Partial<StrumSpec>>(profileId, 'strumPicker', {}), repository.strums(),
  ])
  const ids = [...new Set(ratings.map((r) => r.itemId).reverse())]
  const recent: Recent[] = []
  for (const id of ids) {
    const pattern = findPattern(id, custom)
    if (!pattern || recent.length === RECENT) continue
    const last = ratings.filter((r) => r.itemId === id).slice(-5)
    recent.push({
      pattern, at: last.at(-1)!.at, average: last.reduce((sum, r) => sum + r.score, 0) / last.length,
      tempo: await repository.preference(profileId, `tempo/${id}`, pattern.defaultTempo),
    })
  }
  return { custom, recent, scale: { ...FIRST_SCALE, ...scale }, chords: { ...FIRST_CHANGES, ...chords }, strum: { ...FIRST_STRUM, ...strum }, strums }
}

export function TechniqueScreen({ profileId }: { profileId: string }) {
  const [tab, setTab] = useState<'patterns' | 'metronome' | 'tuner'>('patterns')
  const [library, setLibrary] = useState<Awaited<ReturnType<typeof loadLibrary>>>()
  const [open, setOpen] = useState<Pattern>()
  const [editing, setEditing] = useState<{ pattern: CustomPattern; isNew: boolean }>()
  const [error, setError] = useState('')

  const reload = useCallback(() => {
    loadLibrary(profileId).then(setLibrary, (e: unknown) => setError(errorText(e)))
  }, [profileId])
  useEffect(() => {
    reload()
    return stopAudio
  }, [reload])

  const show = (id: string) => {
    try {
      setOpen(findPattern(id, library?.custom ?? []))
    } catch (e) {
      setError(errorText(e))
    }
  }
  const openScale = (id: string, spec: ScaleSpec) => {
    repository.savePreference(profileId, 'scalePicker', spec).catch((e: unknown) => setError(errorText(e)))
    show(id)
  }
  const openChords = (id: string, choice: ChordChoice) => {
    repository.savePreference(profileId, 'chordPicker', choice).catch((e: unknown) => setError(errorText(e)))
    show(id)
  }
  const openStrum = (id: string, choice: StrumSpec) => {
    repository.savePreference(profileId, 'strumPicker', choice).catch((e: unknown) => setError(errorText(e)))
    show(id)
  }
  const back = () => {
    setOpen(undefined)
    setEditing(undefined)
    setLibrary(undefined)
    reload()
  }

  if (error) return <p role="alert" className="error">{error}</p>
  if (open) return <PatternScreen key={open.id} profileId={profileId} pattern={open} onBack={back} />
  if (editing) return <PatternEditor start={editing.pattern} isNew={editing.isNew} onDone={back} />
  return (
    <>
      <div className="row">
        <button aria-pressed={tab === 'patterns'} onClick={() => setTab('patterns')}>Patterns</button>
        <button aria-pressed={tab === 'metronome'} onClick={() => setTab('metronome')}>Metronome</button>
        <button aria-pressed={tab === 'tuner'} onClick={() => setTab('tuner')}>Tuner</button>
      </div>
      {tab === 'metronome' ? <Metronome profileId={profileId} /> : tab === 'tuner' ? <Tuner profileId={profileId} /> : !library ? <p>Loading…</p> : (
        <section>
          {library.recent.length > 0 && (
            <>
              <h2>Continue</h2>
              <div className="scroll"><table>
                <thead><tr><th>Pattern</th><th className="num">Tempo</th><th className="num">Last 5 scores</th><th className="num">Last rated</th></tr></thead>
                <tbody>
                  {library.recent.map((r) => (
                    <tr key={r.pattern.id}>
                      <td><button className="link" onClick={() => setOpen(r.pattern)}>{r.pattern.name}</button></td>
                      <td className="num">{r.tempo}</td>
                      <td className="num">{r.average.toFixed(1)}</td>
                      <td className="num">{dayKey(r.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </>
          )}
          <h2>Scales</h2>
          <ScalePicker start={library.scale} onOpen={openScale} />
          <h2>Chord changes</h2>
          <ChordPicker start={library.chords} onOpen={openChords} />
          <h3>{COMMON_CHANGES.title}</h3>
          <div className="row">
            {COMMON_CHANGES.patterns.map((p) => (
              <button key={p.id} onClick={() => setOpen(p)}>{p.name.split(' · ')[0]}</button>
            ))}
          </div>
          <h2>{STRUM_EXERCISES.title}</h2>
          <StrumPicker start={library.strum} saved={library.strums} ownChords={library.chords.chords} onOpen={openStrum} />
          <h2>Your patterns</h2>
          <div className="row">
            {library.custom.map((c) => (
              <span key={c.id} className="pair">
                <button onClick={() => show(`custom|${c.id}`)}>{c.name}</button>
                <button aria-label={`Edit ${c.name}`} onClick={() => setEditing({ pattern: c, isNew: false })}>Edit</button>
              </span>
            ))}
            <button onClick={() => setEditing({ pattern: emptyPattern(), isNew: true })}>New pattern</button>
          </div>
          {TECHNIQUE_EXERCISES.filter((g) => g !== COMMON_CHANGES && g !== STRUM_EXERCISES).map((g) => (
            <div key={g.title}>
              <h2>{g.title}</h2>
              <div className="row">
                {g.patterns.map((p) => <button key={p.id} onClick={() => setOpen(p)}>{p.name}</button>)}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  )
}
