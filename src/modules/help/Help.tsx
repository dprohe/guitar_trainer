import { useEffect, useRef, useState } from 'react'
import { formName, FORMS, shapesIn, type Form } from '../../core/theory/chordShapes'
import { comparison, KINDS, pickingExample, topic, topicsOf, type Topic, type TopicKind, type TopicRef } from '../../core/help/topics'
import { CHORDS, chordType } from '../../core/theory/chords'
import { NECKS } from '../../core/theory/fretboard'
import { INTERVALS } from '../../core/theory/intervals'
import { COMMON_ROOTS } from '../../core/theory/notes'
import { hasStrings } from '../../core/instrument'
import { positionNames, scaleMark, scaleOf, type System } from '../../core/technique/scalePatterns'
import { useInstrument } from '../../ui/instrument'
import { useBack } from '../../ui/back'
import { audio, errorText, repository, stopAudio } from '../../ui/services'
import { ChordBox, ChordBoxes } from '../technique/ChordBox'
import { NoteKeys } from '../technique/PianoKeys'
import { ScaleNeck } from '../technique/ScaleNeck'
import { TabView } from '../technique/TabView'
import { IntervalBoxes } from './IntervalBoxes'

const ALL_KINDS = Object.keys(KINDS) as TopicKind[]
const GUITAR_ONLY: readonly TopicKind[] = ['shape', 'picking']
const STRINGS_ONLY: readonly TopicKind[] = ['fingering']
/** Shown before the less common chords of a shape */
const FIRST_TYPES: readonly string[] = ['maj', 'min', '7', 'maj7', 'm7', 'dim', 'aug']
const stopped = () => null

/** While an explanation is open, the screen behind it waits and ignores the keyboard. */
export const helpIsOpen = () => document.querySelector('dialog[open]') !== null

interface ButtonProps {
  kind: TopicKind
  /** What to explain; without it, everything of this kind is listed */
  id?: string
  /** Shows the name instead of only a question mark */
  named?: boolean
}

/** Opens an explanation. Shows nothing if there is none. */
export function HelpButton({ kind, id, named }: ButtonProps) {
  const [open, setOpen] = useState(false)
  const found = id === undefined ? undefined : topic({ kind, id })
  if (id !== undefined && !found) return null
  const label = found ? `Explain ${found.name}` : `Explain ${KINDS[kind].title.toLowerCase()}`
  return (
    <>
      <button type="button" className={named ? undefined : 'help'} aria-label={label} title={label}
        onClick={() => setOpen(true)}>{named && found ? `? ${found.name}` : '?'}</button>
      {open && <HelpDialog kind={kind} start={found} onClose={() => setOpen(false)} />}
    </>
  )
}

function HelpDialog({ kind, start, onClose }: { kind: TopicKind; start: TopicRef | undefined; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => dialog.current?.close()
  useBack(close)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  return (
    <dialog ref={dialog} aria-label="Explanation" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="dialog-body">
        <div className="dialog-top"><button type="button" onClick={close}>Close</button></div>
        <Guide kinds={[kind]} start={start} />
      </div>
    </dialog>
  )
}

/** Lists what can be explained, and explains it. */
export function Guide({ kinds, start }: { kinds?: readonly TopicKind[]; start?: TopicRef }) {
  const instrument = useInstrument()
  const listed = kinds ?? ALL_KINDS.filter((k) => instrument === 'guitar' || (!GUITAR_ONLY.includes(k) && (hasStrings(instrument) || !STRINGS_ONLY.includes(k))))
  const [current, setCurrent] = useState(start)
  // Kept here, so that going from one chord to another keeps the root.
  const [root, setRoot] = useState('C')
  const top = useRef<HTMLDivElement>(null)
  const shown = current && topic(current, root)
  useEffect(() => stopAudio, [])
  const show = (next: TopicRef | undefined) => {
    stopAudio()
    setCurrent(next)
    top.current?.scrollIntoView({ block: 'end' })
  }
  // In a dialog, Back closes it instead.
  useBack(shown && !start ? () => show(undefined) : undefined)
  return (
    <div className="guide">
      <div ref={top} />
      {shown
        ? <Explanation key={`${shown.kind}:${shown.id}`} of={shown} root={root} onRoot={(next) => { stopAudio(); setRoot(next) }} onShow={show} />
        : listed.map((kind) => (
          <div key={kind}>
            <h2>{KINDS[kind].title}</h2>
            <p>{KINDS[kind].intro}</p>
            <ul className="guide-list">
              {topicsOf(kind).map((t) => (
                <li key={t.id}><button type="button" className="link" onClick={() => show(t)}>{t.name}</button></li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  )
}

function Explanation({ of, root, onRoot, onShow }: {
  of: Topic; root: string; onRoot: (root: string) => void; onShow: (next: TopicRef | undefined) => void
}) {
  const [error, setError] = useState('')
  const others = comparison(of, root)
  const listen = async (t: Topic) => {
    try {
      const tone = await repository.tone()
      audio().setTone(tone)
      await audio().play(t.events, t.tempo)
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <>
      <button type="button" className="link" onClick={() => onShow(undefined)}>‹ {KINDS[of.kind].title}</button>
      <h2>{of.name}</h2>
      {of.also && <p className="hint">Also: {of.also}</p>}
      <p>{of.text}</p>
      {of.kind === 'chord' && <RootSelect value={root} onChange={onRoot} />}
      {of.parts.length > 0 && (
        <>
          <h3>{of.example}</h3>
          <div className="parts" data-testid="parts">
            {of.parts.map((p, i) => <span key={i}>{p.note}<small>{p.role}</small></span>)}
          </div>
        </>
      )}
      {of.events.length > 0 && <button type="button" className="primary" onClick={() => void listen(of)}>Listen</button>}
      {error && <p role="alert" className="error">{error}</p>}
      <Diagram of={of} root={root} />
      {others.length > 0 && (
        <>
          <h3>Compare</h3>
          <div className="scroll"><table><tbody>
            {others.map((t) => (
              <tr key={t.id}>
                <td>{t.id === of.id ? <strong>{t.name}</strong>
                  : <button type="button" className="link" onClick={() => onShow(t)}>{t.name}</button>}</td>
                {t.formula && <td>{t.formula}</td>}
                {t.events.length > 0 && (
                  <td className="num"><button type="button" aria-label={`Listen to ${t.name}`} onClick={() => void listen(t)}>▶</button></td>
                )}
              </tr>
            ))}
          </tbody></table></div>
        </>
      )}
      {of.parts.length > 0 && <p className="hint">{KINDS[of.kind].intro}</p>}
    </>
  )
}

interface SelectProps<T> {
  label: string
  value: T
  options: readonly { id: T; name: string }[]
  onChange: (value: T) => void
}

function Select<T extends string | number>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <div className="fields">
      <label>{label}
        <select aria-label={label} value={value} onChange={(e) => onChange(options.find((o) => String(o.id) === e.target.value)!.id)}>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>
    </div>
  )
}

function Diagram({ of: { kind, id }, root }: { of: Topic; root: string }) {
  const instrument = useInstrument()
  if (instrument === 'piano' && (kind === 'scale' || kind === 'chord')) {
    return (
      <>
        <h3>On the keys</h3>
        <NoteKeys root={kind === 'chord' ? root : 'C'} degrees={(kind === 'scale' ? scaleOf(id) : chordType(id)).degrees}
          label={`${kind === 'scale' ? 'Scale' : 'Chord'} on the keys`} />
      </>
    )
  }
  if (kind === 'interval' && hasStrings(instrument)) {
    return <IntervalBoxes interval={INTERVALS.find((i) => i.id === id)!} neck={NECKS[instrument]} />
  }
  if (kind === 'scale') return <ScaleShapes system="caged" scale={id} />
  if (kind === 'fingering') return <ScaleShapes system={id as System} scale="ionian" />
  if (kind === 'picking') return <TabView pattern={pickingExample(id)} position={stopped} />
  if (instrument !== 'guitar') return null
  if (kind === 'chord') return <ChordPlaces type={id} root={root} />
  if (kind === 'shape') return <FormChords form={id as Form} />
  return null
}

/** One shape of a scale in C at a time */
function ScaleShapes({ system, scale }: { system: System; scale: string }) {
  const instrument = useInstrument()
  const [position, setPosition] = useState(0)
  return (
    <>
      <Select label={system === 'caged' ? 'Shape' : 'Position'} value={position} onChange={setPosition}
        options={positionNames(system, scale).map((name, i) => ({ id: i, name }))} />
      <ScaleNeck spec={{
        system, position, root: 'C', scale, sequence: 'straight', perBeat: 2, articulation: 'picked', start: 'lowest',
        ...(hasStrings(instrument) ? scaleMark(instrument) : {}),
      }} />
    </>
  )
}

/** One chord in every shape that has it */
function ChordPlaces({ type, root }: { type: string; root: string }) {
  const shapes = shapesIn({ roots: [root], types: [type], forms: FORMS.map((f) => f.id) })
  return shapes.length > 0 && (
    <>
      <h3>Shapes on the neck</h3>
      <div className="chords">
        {shapes.map((s) => <ChordBox key={s.id} shape={s} caption={s.form === 'open' ? 'Open' : formName(s.form)} />)}
      </div>
    </>
  )
}

/** Every chord that one shape has: these are the ones the quizzes ask for. */
function FormChords({ form }: { form: Form }) {
  const [root, setRoot] = useState('C')
  // Open chords exist for a few roots only, so all of them are shown.
  const roots = form === 'open' ? COMMON_ROOTS : [root]
  const shapesOf = (types: readonly string[]) => types.flatMap((type) => shapesIn({ roots, types: [type], forms: [form] }))
  const others = shapesOf(CHORDS.map((c) => c.id).filter((id) => !FIRST_TYPES.includes(id)))
  return (
    <>
      <h3>Chords in this shape</h3>
      {form !== 'open' && <RootSelect value={root} onChange={setRoot} />}
      <ChordBoxes shapes={shapesOf(FIRST_TYPES)} />
      {others.length > 0 && (
        <>
          <h3>More chords</h3>
          <ChordBoxes shapes={others} />
        </>
      )}
    </>
  )
}

const RootSelect = ({ value, onChange }: { value: string; onChange: (root: string) => void }) => (
  <Select label="Root" value={value} options={COMMON_ROOTS.map((r) => ({ id: r as string, name: r }))} onChange={onChange} />
)
