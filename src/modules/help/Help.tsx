import { useEffect, useRef, useState } from 'react'
import { FORMS, shapesIn } from '../../core/theory/chordShapes'
import { comparison, KINDS, pickingExample, topic, topicsOf, type Topic, type TopicKind, type TopicRef } from '../../core/help/topics'
import type { System } from '../../core/technique/scalePatterns'
import { chordType } from '../../core/theory/chords'
import { hasStrings } from '../../core/instrument'
import { scaleMark, scaleOf } from '../../core/technique/scalePatterns'
import { useInstrument } from '../../ui/instrument'
import { useBack } from '../../ui/back'
import { audio, errorText, repository, stopAudio } from '../../ui/services'
import { ChordBoxes } from '../technique/ChordBox'
import { NoteKeys } from '../technique/PianoKeys'
import { ScaleNeck } from '../technique/ScaleNeck'
import { TabView } from '../technique/TabView'

const ALL_KINDS = Object.keys(KINDS) as TopicKind[]
const GUITAR_ONLY: readonly TopicKind[] = ['shape', 'picking']
const STRINGS_ONLY: readonly TopicKind[] = ['fingering']
const MAX_SHAPES = 4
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
  const top = useRef<HTMLDivElement>(null)
  const shown = current && topic(current)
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
        ? <Explanation key={`${shown.kind}:${shown.id}`} of={shown} onShow={show} />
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

function Explanation({ of, onShow }: { of: Topic; onShow: (next: TopicRef | undefined) => void }) {
  const [error, setError] = useState('')
  const others = comparison(of)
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
      <Diagram of={of} />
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

function Diagram({ of: { kind, id } }: { of: Topic }) {
  const instrument = useInstrument()
  if (instrument === 'piano' && (kind === 'scale' || kind === 'chord')) {
    return (
      <>
        <h3>On the keys</h3>
        <NoteKeys root="C" degrees={(kind === 'scale' ? scaleOf(id) : chordType(id)).degrees} label={`${kind === 'scale' ? 'Scale' : 'Chord'} on the keys`} />
      </>
    )
  }
  if (kind === 'scale' || kind === 'fingering') {
    return <ScaleNeck spec={{
      system: kind === 'fingering' ? id as System : 'caged', position: 0, root: 'C', scale: kind === 'scale' ? id : 'ionian',
      sequence: 'straight', perBeat: 2, articulation: 'picked', start: 'lowest', ...(hasStrings(instrument) ? scaleMark(instrument) : {}),
    }} />
  }
  if (kind === 'picking') return <TabView pattern={pickingExample(id)} position={stopped} />
  if ((kind !== 'chord' && kind !== 'shape') || instrument !== 'guitar') return null
  const shapes = kind === 'chord' ? shapesIn({ roots: ['C'], types: [id], forms: FORMS.map((f) => f.id) })
    : shapesIn({ roots: id === 'open' ? ['C', 'A', 'G', 'E', 'D'] : ['C', 'D'], types: ['maj', 'min'], forms: [id] })
  return shapes.length > 0 && (
    <>
      <h3>Shapes on the neck</h3>
      <ChordBoxes shapes={shapes.slice(0, kind === 'chord' ? MAX_SHAPES : undefined)} />
    </>
  )
}
