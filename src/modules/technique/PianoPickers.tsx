import { useEffect, useState } from 'react'
import { BACKING_PROGRESSIONS } from '../../core/backing/backing'
import { PROGRESSIONS } from '../../core/theory/progressions'
import { chordType } from '../../core/theory/chords'
import { COMMON_ROOTS } from '../../core/theory/notes'
import { CHORD_FORMS, formsFor, isMinorChord, PIANO_CHORDS, pianoChordId, type PianoChord } from '../../core/technique/pianoChords'
import {
  CHORD_STYLES, isMinorProgression, knownProgression, pianoProgressionId, PROGRESSION_BEATS, PROGRESSION_HANDS, VOICINGS, type PianoProgression,
} from '../../core/technique/pianoProgressions'
import { errorText, repository } from '../../ui/services'
import { HANDS, isMinor, PIANO_SCALES, pianoScaleId, rootName, type PianoScale } from '../../core/technique/pianoScales'
import { scaleOf, SUBDIVISIONS } from '../../core/technique/scalePatterns'
import { HelpButton } from '../help/Help'

interface SelectProps<T> { label: string; value: T; options: readonly { id: T; name: string }[]; set: (id: T) => void }
function Select<T extends string | number>({ label, value, options, set }: SelectProps<T>) {
  return (
    <label>{label}
      <select aria-label={label} value={value} onChange={(e) => set(options.find((o) => String(o.id) === e.target.value)!.id)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  )
}
const roots = (minor: boolean) => COMMON_ROOTS.map((id: string) => ({ id, name: rootName(id, minor) }))
/** For exercises that can be played in any key */
export const KeyPicker = ({ root, minor = false, onChange }: { root: string; minor?: boolean; onChange: (root: string) => void }) => (
  <div className="fields"><Select label="Key" value={root} options={roots(minor)} set={onChange} /></div>
)
const MOTIONS = [{ id: 'parallel', name: 'Same direction' }, { id: 'contrary', name: 'Opposite directions' }] as const
const OCTAVES = [{ id: 1, name: '1 octave' }, { id: 2, name: '2 octaves' }]

export function PianoScalePicker({ start, onOpen }: { start: PianoScale; onOpen: (id: string, spec: PianoScale) => void }) {
  const [spec, setSpec] = useState(start)
  const change = (part: Partial<PianoScale>) => setSpec({ ...spec, ...part })
  return (
    <>
      <div className="fields">
        <Select label="Key" value={spec.root} options={roots(isMinor(spec.scale))} set={(root) => change({ root })} />
        <div className="field">
          <Select label="Scale" value={spec.scale} options={PIANO_SCALES.map((id: string) => ({ id, name: scaleOf(id).name }))} set={(scale) => change({ scale })} />
          <HelpButton kind="scale" id={spec.scale} />
        </div>
        <Select label="Hands" value={spec.hands} options={HANDS} set={(hands) => change({ hands })} />
        <Select label="Length" value={spec.octaves} options={OCTAVES} set={(octaves) => change({ octaves })} />
        {spec.hands === 'both' && <Select label="Direction" value={spec.motion} options={MOTIONS} set={(motion) => change({ motion })} />}
        <Select label="Rhythm" value={spec.perBeat} options={SUBDIVISIONS} set={(perBeat) => change({ perBeat })} />
      </div>
      {spec.scale === 'melodicMinor' && <p className="hint">Goes up and down with the same notes. Classical books come down as natural minor.</p>}
      <button className="primary" onClick={() => onOpen(pianoScaleId(spec), spec)}>Practice this scale</button>
    </>
  )
}

export function PianoChordPicker({ start, onOpen }: { start: PianoChord; onOpen: (id: string, spec: PianoChord) => void }) {
  const [spec, setSpec] = useState(start)
  const change = (part: Partial<PianoChord>) => {
    const next = { ...spec, ...part }
    setSpec(formsFor(next.chord).some((f) => f.id === next.form) ? next : { ...next, form: 'blocked' })
  }
  const forms = formsFor(spec.chord)
  return (
    <>
      <div className="fields">
        <Select label="Root" value={spec.root} options={roots(isMinorChord(spec.chord))} set={(root) => change({ root })} />
        <div className="field">
          <Select label="Chord" value={spec.chord} options={PIANO_CHORDS.map((id: string) => ({ id, name: chordType(id).name }))} set={(chord) => change({ chord })} />
          <HelpButton kind="chord" id={spec.chord} />
        </div>
        <Select label="Exercise" value={spec.form} options={forms} set={(form) => change({ form })} />
        <Select label="Hands" value={spec.hands} options={HANDS} set={(hands) => change({ hands })} />
      </div>
      {forms.length < CHORD_FORMS.length && <p className="hint">Arpeggios are there for major and minor chords.</p>}
      <button className="primary" onClick={() => onOpen(pianoChordId(spec), spec)}>Practice this chord</button>
    </>
  )
}

const READY = [...BACKING_PROGRESSIONS.map((p) => p.text), ...PROGRESSIONS.map((p) => p.id).filter((id) => !knownProgression(id))]

export function PianoProgressionPicker({ start, onOpen }: { start: PianoProgression; onOpen: (id: string, spec: PianoProgression) => void }) {
  const [spec, setSpec] = useState(start)
  const [own, setOwn] = useState<string[]>([])
  useEffect(() => { void repository.customProgressions().then(setOwn, console.error) }, [])
  const change = (part: Partial<PianoProgression>) => setSpec({ ...spec, ...part })
  let id = ''
  let problem = ''
  try { id = pianoProgressionId(spec) } catch (e) { problem = errorText(e) }
  const listed = [...READY, ...own].includes(spec.progression)
  return (
    <>
      <div className="fields">
        <label>Progression
          <select aria-label="Progression" value={listed ? spec.progression : ''} onChange={(e) => { if (e.target.value) change({ progression: e.target.value }) }}>
            {!listed && <option value="">Your own chords</option>}
            {READY.map((text) => <option key={text} value={text}>{knownProgression(text) ?? text}</option>)}
            {own.length > 0 && <optgroup label="From ear training">{own.map((text) => <option key={text}>{text}</option>)}</optgroup>}
          </select>
        </label>
        <Select label="Key" value={spec.root} options={roots(isMinorProgression(spec.progression))} set={(root) => change({ root })} />
        <Select label="Chord shapes" value={spec.voicing} options={VOICINGS} set={(voicing) => change({ voicing })} />
        <Select label="How to play" value={spec.style} options={CHORD_STYLES} set={(style) => change({ style })} />
        <Select label="Time on each chord" value={spec.beats} options={PROGRESSION_BEATS} set={(beats) => change({ beats })} />
        <Select label="Hands" value={spec.hands} options={PROGRESSION_HANDS} set={(hands) => change({ hands })} />
      </div>
      <label className="line">Chords in roman numerals
        <input className="wide" value={spec.progression} onChange={(e) => change({ progression: e.target.value })} />
      </label>
      <p className="hint">Capitals are major and small letters minor, such as I → vi → ii7 → V7. Use b for flat: bVII. Nearest inversion moves your hand as little as possible.</p>
      {problem && <p role="alert">{problem}</p>}
      <button className="primary" disabled={!id} onClick={() => onOpen(id, spec)}>Practice this progression</button>
    </>
  )
}
