import { useCallback, useEffect, useState } from 'react'
import { choiceKey, hasStrings, instrumentOf, playedOn, type InstrumentId } from '../../core/instrument'
import { emptyPattern, type CustomPattern } from '../../core/technique/customPattern'
import { COMMON_CHANGES } from '../../core/technique/chordChanges'
import { findPattern, plainExercisesFor, sectionOf, sectionsFor } from '../../core/technique/library'
import type { PickSpec } from '../../core/technique/fingerpicking'
import type { Pattern } from '../../core/technique/patterns'
import { FIRST_PIANO_CHORD, type PianoChord } from '../../core/technique/pianoChords'
import { FIRST_PROGRESSION, parsePianoProgressionId, pianoProgressionPattern, type PianoProgression } from '../../core/technique/pianoProgressions'
import { exerciseKey, inKey } from '../../core/technique/pianoExercises'
import { FIRST_PIANO_SCALE, type PianoScale } from '../../core/technique/pianoScales'
import type { StrumSpec } from '../../core/technique/strumming'
import { scaleMark, type ScaleSpec } from '../../core/technique/scalePatterns'
import { playedQuizzes } from '../../core/quiz/modules'
import { dayKey } from '../../core/stats/stats'
import { SectionPicker } from '../../ui/SectionPicker'
import { useInstrument } from '../../ui/instrument'
import { errorText, repository, stopAudio } from '../../ui/services'
import { ListenScreen } from '../listen/ListenScreen'
import { TimingHistory } from '../practice/TimingHistory'
import { ExerciseScreen } from '../quiz/ExerciseScreen'
import { RangeScreen } from '../voice/RangeScreen'
import { Tuner } from '../tuner/Tuner'
import { ChordPicker, FIRST_CHANGES, type ChordChoice } from './ChordPicker'
import { KeyboardScreen } from './KeyboardScreen'
import { KitScreen } from './KitScreen'
import { DrumKeyEditor } from './DrumKeyEditor'
import { Metronome } from './Metronome'
import { PatternEditor } from './PatternEditor'
import { PatternScreen } from './PatternScreen'
import { KeyPicker, PianoChordPicker, PianoProgressionPicker, PianoScalePicker } from './PianoPickers'
import { FIRST_PICK, PickPicker } from './PickPicker'
import { FIRST_SCALE, ScalePicker } from './ScalePicker'
import { FIRST_STRUM, StrumPicker } from './StrumPicker'

interface Rated {
  pattern: Pattern
  tempo: number
  average: number
  at: number
}

const RECENT = 8

/** Only there once something was rated */
const CONTINUE = { id: 'continue', title: 'Continue' }
const quizSections = (instrument: InstrumentId) => playedQuizzes(instrument).map(({ id, title }) => ({ id, title }))
/** A voice begins with single notes, and the others with exercises to warm up. */
const allSections = (instrument: InstrumentId) => [
  ...(instrument === 'voice' ? [...quizSections(instrument), ...sectionsFor(instrument)] : [...sectionsFor(instrument), ...quizSections(instrument)]),
  ...(instrument === 'voice' ? [{ id: 'range', title: 'Your range' }] : []),
  { id: 'metronome', title: 'Metronome' },
  ...(instrument !== 'voice' ? [{ id: 'habits', title: 'Timing over time' }] : []),
  ...(hasStrings(instrument) ? [{ id: 'tuner', title: 'Tuner' }, { id: 'listening', title: 'Listening' }] : []),
  ...(instrument === 'drums' ? [{ id: 'drumkey', title: 'Drum key' }, { id: 'kit', title: 'Electronic kit' }] : []),
  ...(instrument === 'piano' ? [{ id: 'keyboard', title: 'Keyboard' }] : []),
]

async function loadLibrary(profileId: string, instrument: InstrumentId) {
  const [allCustom, ratings, scale, chords, strum, strums, picking, pianoScale, pianoChord, pianoKey, pianoProgression] = await Promise.all([
    repository.customPatterns(), repository.ratings(profileId, 'technique'),
    repository.preference<Partial<ScaleSpec>>(profileId, choiceKey(instrument, 'scalePicker'), {}),
    repository.preference<Partial<ChordChoice>>(profileId, 'chordPicker', {}),
    repository.preference<Partial<StrumSpec>>(profileId, 'strumPicker', {}), repository.strums(),
    repository.preference<Partial<PickSpec>>(profileId, 'pickPicker', {}),
    repository.preference<Partial<PianoScale>>(profileId, 'pianoScale', {}), repository.preference<Partial<PianoChord>>(profileId, 'pianoChord', {}),
    repository.preference(profileId, 'pianoKey', 'C'), repository.preference<Partial<PianoProgression>>(profileId, 'pianoProgression', {}),
  ])
  const custom = allCustom.filter((c) => instrumentOf(c) === instrument)
  const scoresOf = new Map<string, typeof ratings>()
  for (const r of ratings) scoresOf.set(r.itemId, [...(scoresOf.get(r.itemId) ?? []).slice(-4), r])
  const rated = (await Promise.all([...scoresOf].map(async ([id, last]): Promise<Rated[]> => {
    if (!id.startsWith('custom|') && playedOn(id) !== instrument) return []
    const pattern = findPattern(id, custom)
    if (!pattern) return []
    return [{
      pattern, at: last.at(-1)!.at, average: last.reduce((sum, r) => sum + r.score, 0) / last.length,
      tempo: await repository.preference(profileId, `tempo/${id}`, pattern.defaultTempo),
    }]
  }))).flat().sort((a, b) => b.at - a.at)
  return { custom, rated, scale: { ...FIRST_SCALE, ...scale, ...(hasStrings(instrument) ? scaleMark(instrument) : {}) }, chords: { ...FIRST_CHANGES, ...chords }, strum: { ...FIRST_STRUM, ...strum }, strums, picking: { ...FIRST_PICK, ...picking }, pianoScale: { ...FIRST_PIANO_SCALE, ...pianoScale }, pianoChord: { ...FIRST_PIANO_CHORD, ...pianoChord }, pianoKey, pianoProgression: { ...FIRST_PROGRESSION, ...pianoProgression } }
}

function PatternTable({ rows, onOpen }: { rows: readonly Rated[]; onOpen: (pattern: Pattern) => void }) {
  return (
    <div className="scroll"><table>
      <thead><tr><th>Pattern</th><th className="num">Tempo</th><th className="num">Last 5 scores</th><th className="num">Last rated</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.pattern.id}>
            <td><button className="link" onClick={() => onOpen(r.pattern)}>{r.pattern.name}</button></td>
            <td className="num">{r.tempo}</td>
            <td className="num">{r.average.toFixed(1)}</td>
            <td className="num">{dayKey(r.at)}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  )
}

export function TechniqueScreen({ profileId }: { profileId: string }) {
  const instrument = useInstrument()
  const [section, setSection] = useState<string>()
  const [library, setLibrary] = useState<Awaited<ReturnType<typeof loadLibrary>>>()
  const [view, setView] = useState<'practice' | 'progress'>('practice')
  const [open, setOpen] = useState<{ pattern: Pattern; progress?: boolean }>()
  const [editing, setEditing] = useState<{ pattern: CustomPattern; isNew: boolean }>()
  const [error, setError] = useState('')

  const reload = useCallback(() => {
    loadLibrary(profileId, instrument).then((loaded) => {
      setLibrary(loaded)
      // Chosen once, so that the first score does not lead away from the section it was given in.
      setSection((chosen) => chosen ?? (loaded.rated.length > 0 ? CONTINUE : allSections(instrument)[0]!).id)
    }, (e: unknown) => setError(errorText(e)))
  }, [profileId, instrument])
  useEffect(() => {
    reload()
    return stopAudio
  }, [reload])

  const show = (id: string) => {
    try {
      const pattern = findPattern(id, library?.custom ?? [])
      if (pattern) setOpen({ pattern })
    } catch (e) {
      setError(errorText(e))
    }
  }
  const openScale = (id: string, spec: ScaleSpec) => {
    repository.savePreference(profileId, choiceKey(instrument, 'scalePicker'), spec).catch((e: unknown) => setError(errorText(e)))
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
  const openPicking = (id: string, choice: PickSpec) => {
    repository.savePreference(profileId, 'pickPicker', choice).catch((e: unknown) => setError(errorText(e)))
    show(id)
  }
  const openPiano = (key: 'pianoScale' | 'pianoChord' | 'pianoProgression') => (id: string, choice: PianoScale | PianoChord | PianoProgression) => {
    repository.savePreference(profileId, key, choice).catch((e: unknown) => setError(errorText(e)))
    show(id)
  }
  const choosePianoKey = (root: string) => {
    repository.savePreference(profileId, 'pianoKey', root).catch((e: unknown) => setError(errorText(e)))
    setLibrary((l) => l && { ...l, pianoKey: root })
  }
  const back = () => {
    setOpen(undefined)
    setEditing(undefined)
    setLibrary(undefined)
    reload()
  }

  if (error) return <p role="alert" className="error">{error}</p>
  if (open) {
    const own = exerciseKey(open.pattern.id)
    const progression = parsePianoProgressionId(open.pattern.id)
    const changeProgression = (root: string) => {
      const next = { ...progression!, root }
      repository.savePreference(profileId, 'pianoProgression', next).catch((e: unknown) => setError(errorText(e)))
      setOpen({ ...open, pattern: pianoProgressionPattern(next) })
    }
    return <PatternScreen key={open.pattern.id} profileId={profileId} pattern={open.pattern} showProgress={open.progress} onBack={back}
      picker={progression ? <KeyPicker root={progression.root} minor={progression.minor} onChange={changeProgression} /> : own && <KeyPicker root={own.root} minor={own.minor} onChange={(root) => { choosePianoKey(root); setOpen({ ...open, pattern: inKey(own.base, root) }) }} />} />
  }
  if (editing) return <PatternEditor start={editing.pattern} isNew={editing.isNew} onDone={back} />
  if (!library) return <p>Loading…</p>
  const sections = library.rated.length > 0 ? [CONTINUE, ...allSections(instrument)] : allSections(instrument)
  // Continue goes away when the last score is deleted.
  const current = (sections.find((s) => s.id === section) ?? sections[0]!).id
  const quiz = playedQuizzes(instrument).find((e) => e.id === current)
  const hasProgress = !quiz && !['range', 'continue', 'metronome', 'habits', 'tuner', 'listening', 'drumkey', 'kit', 'keyboard'].includes(current)
  /** The section whose patterns are there to choose from */
  const choosing = hasProgress && view === 'progress' ? undefined : current
  const exercises = plainExercisesFor(instrument).find((g) => g.title === choosing)
  const rated = library.rated.filter((r) => sectionOf(r.pattern.id) === current)
  return (
    <>
      <SectionPicker sections={sections} current={current} onChange={(id) => { setSection(id); setView('practice') }} />
      {hasProgress && (
        <div className="row tabs">
          <button aria-pressed={view === 'practice'} onClick={() => setView('practice')}>Practice</button>
          <button aria-pressed={view === 'progress'} onClick={() => setView('progress')}>Progress</button>
        </div>
      )}
      {hasProgress && view === 'progress' && (
        <section>
          {rated.length > 0 ? (
            <>
              <p className="hint">Choose a pattern to see its scores over time.</p>
              <PatternTable rows={rated} onOpen={(pattern) => setOpen({ pattern, progress: true })} />
            </>
          ) : <p>No scores yet. While a pattern plays, give yourself a score from 1 to 10, and your progress will appear here.</p>}
        </section>
      )}
      {quiz && <ExerciseScreen key={quiz.id} profileId={profileId} exercise={quiz} />}
      {current === 'range' && <RangeScreen profileId={profileId} />}
      {current === 'metronome' && <Metronome profileId={profileId} />}
      {current === 'habits' && <section><TimingHistory profileId={profileId} /></section>}
      {current === 'tuner' && <Tuner profileId={profileId} />}
      {current === 'listening' && hasStrings(instrument) && <section><ListenScreen instrument={instrument} /></section>}
      {current === 'kit' && <section><KitScreen /></section>}
      {current === 'keyboard' && <section><KeyboardScreen /></section>}
      {current === 'drumkey' && <section><DrumKeyEditor /></section>}
      {current === 'continue' && (
        <section>
          <PatternTable rows={library.rated.slice(0, RECENT)} onOpen={(pattern) => setOpen({ pattern })} />
        </section>
      )}
      {/* These stay in place while hidden, so that choices are not lost when looking at something else. */}
      <section hidden={choosing !== 'scales'}>
        {instrument === 'piano' ? <PianoScalePicker start={library.pianoScale} onOpen={openPiano('pianoScale')} />
          : <ScalePicker start={library.scale} onOpen={openScale} />}
      </section>
      <section hidden={choosing !== 'chords'}>
        {instrument === 'piano' ? <PianoChordPicker start={library.pianoChord} onOpen={openPiano('pianoChord')} /> : <>
          <ChordPicker start={library.chords} onOpen={openChords} />
          <h3>{COMMON_CHANGES.title}</h3>
          <div className="row">
            {COMMON_CHANGES.patterns.map((p) => (
              <button key={p.id} onClick={() => setOpen({ pattern: p })}>{p.name.split(' · ')[0]}</button>
            ))}
          </div>
        </>}
      </section>
      <section hidden={choosing !== 'progressions'}>
        {instrument === 'piano' && <PianoProgressionPicker start={library.pianoProgression} onOpen={openPiano('pianoProgression')} />}
      </section>
      <section hidden={choosing !== 'strumming'}>
        <StrumPicker start={library.strum} saved={library.strums} ownChords={library.chords.chords} onOpen={openStrum} />
      </section>
      <section hidden={choosing !== 'picking'}>
        <PickPicker start={library.picking} ownChords={library.chords.chords} onOpen={openPicking} />
      </section>
      {exercises && (
        <section>
          {instrument === 'piano' && <KeyPicker root={library.pianoKey} onChange={choosePianoKey} />}
          <div className="row">
            {exercises.patterns.map((p) => <button key={p.id} onClick={() => setOpen({ pattern: instrument === 'piano' ? inKey(p, library.pianoKey) : p })}>{p.name}</button>)}
          </div>
        </section>
      )}
      {choosing === 'custom' && (
        <section>
          <div className="row">
            {library.custom.map((c) => (
              <span key={c.id} className="pair">
                <button onClick={() => show(`custom|${c.id}`)}>{c.name}</button>
                <button aria-label={`Edit ${c.name}`} onClick={() => setEditing({ pattern: c, isNew: false })}>Edit</button>
              </span>
            ))}
            <button onClick={() => setEditing({ pattern: emptyPattern(instrument), isNew: true })}>New pattern</button>
          </div>
        </section>
      )}
    </>
  )
}
