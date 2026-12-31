import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Tone } from '../../audio/tones'
import type { DrumKind } from '../../core/events'
import { judge } from '../../core/quiz/common'
import { GOT_IT, NOT_YET, patience, phraseResponse, type Phrase } from '../../core/quiz/phrases'
import type { Question } from '../../core/quiz/types'
import { StringJudge } from '../../core/listen/stringJudge'
import { DRUM_KINDS } from '../../core/technique/drumKey'
import { DrumJudge } from '../../core/technique/drumJudge'
import { drumsOf, targetOf } from '../../core/technique/midiKit'
import { judgePart, lower, octavesOff, partResponse, type PartReading, type SungPart } from '../../core/voice/part'
import { useKeyboard } from '../../ui/device'
import { Keyboard, keyRange } from '../../ui/Keyboard'
import { midi } from '../../ui/midi'
import { audio, repository } from '../../ui/services'
import { Shortcut } from '../../ui/Shortcut'
import { useKeyDown } from '../../ui/useKeyDown'
import { helpIsOpen } from '../help/Help'
import { useListening, useStrings } from '../listen/useStrings'
import { THINKING } from '../listen/useStringInput'
import { Rhythm } from '../technique/DrumStaff'
import { DRUM_OF, PAD_KEYS } from '../technique/drumPadKeys'
import { KitStatus } from '../technique/KitStatus'
import { useKit } from '../technique/useKit'
import { useKeyboardSettings, useKeyPresses } from '../technique/usePianoKeyboard'
import { DELAY, EVERY } from '../voice/timing'
import { usePitch } from '../voice/usePitch'
import { useRounds, type Listener, type Outcome, type Stage } from './useRounds'

interface Props {
  question: Question
  phrase: Phrase
  tone: Tone
  answered: boolean
  /** Starts from the beginning whenever it changes */
  again: number
  onTurn: (at: number) => void
  /** The first answer, which counts */
  onAnswer: (response: string[]) => void
  /** Right after all, which does not count */
  onSolved: () => void
  onError: (text: string) => void
}

/** Notes may come this much too late, on top of the way they take to get here. */
const SLACK_MS = 260
/** How long a key on the screen sounds */
const KEY_MS = 450

const SAYS: Record<Stage, string> = { ready: 'Get ready…', call: 'Listen…', turn: 'Your turn!', waiting: 'Once more…', right: 'That was it!', stopped: 'I did not hear an answer. Press Play again to go on.' }

interface Common extends Props { turn: { current: number | null } }

function Rounds({ question, phrase, tone, answered, again, onTurn, onAnswer, onSolved, onError, turn, listener, self, children }: Common & {
  listener: Listener
  /** Nothing listens, so the player says how it went. */
  self?: boolean
  children: ReactNode
}) {
  const [last, setLast] = useState<Outcome>()
  const [shown, setShown] = useState(false)
  useEffect(() => { setLast(undefined); setShown(false) }, [question])
  const stage = useRounds(question, tone, again, turn, listener, {
    onTurn, onError,
    onAnswer: (outcome) => {
      const right = judge(question, outcome.response)
      setLast(outcome)
      if (!answered) onAnswer(outcome.response)
      else if (right) onSolved()
      return right
    },
  })
  const say = (response: string) => {
    if (!answered) onAnswer([response])
    else if (response === GOT_IT) onSolved()
  }
  useKeyDown((e) => {
    if (!self || (e.key !== '1' && e.key !== '2') || e.repeat || e.ctrlKey || e.altKey || e.metaKey || helpIsOpen() || e.target instanceof HTMLSelectElement) return
    e.preventDefault()
    say(e.key === '1' ? GOT_IT : NOT_YET)
  })
  const { firstNote, key, drums } = phrase
  const count = last?.marks.filter(Boolean).length
  return (
    <div className="sing">
      {(firstNote ?? key) !== undefined && <p>{firstNote && <>First note: <strong>{firstNote}</strong></>}{firstNote && key && ' · '}{key && <>Key: <strong>{key}</strong></>}</p>}
      <p className="ask" data-testid="phrase-status">{!listener.ready ? 'Waiting for your input…' : self && stage === 'stopped' ? 'Press Play again to go on.' : SAYS[stage]}</p>
      {children}
      {self && <div className="row">
        <button onClick={() => say(GOT_IT)}>I got it<Shortcut k="1" /></button>
        <button disabled={answered} onClick={() => say(NOT_YET)}>Not yet<Shortcut k="2" /></button>
      </div>}
      {last && <p data-testid="phrase-marks">
        <span aria-hidden="true">{last.marks.map((m) => (m ? '✓' : '✗')).join(' ')} </span>
        {count} of {last.marks.length} notes{last.extra > 0 && ` · ${last.extra} other${last.extra === 1 ? '' : 's'}`}
      </p>}
      {answered && (shown
        ? <div data-testid="phrase-notes" data-midi={phrase.notes.map((n) => n.midi).join(' ')}>{drums ? <Rhythm part={drums} /> : question.reveal}</div>
        : <div className="row"><button onClick={() => setShown(true)}>Show {drums ? 'the rhythm' : 'the notes'}</button></div>)}
    </div>
  )
}

/** Compares single notes with the phrase. Another octave is right too. */
function useNoteJudge(question: Question, phrase: Phrase, turn: Common['turn']) {
  const judged = useMemo(() => ({ current: undefined as StringJudge | undefined, heard: false }), [])
  return {
    begin: () => {
      judged.current = new StringJudge(phrase.notes, phrase.length, patience(phrase.notes, question.tempo))
      judged.heard = false
    },
    hear: (note: { midi: number; picked: boolean; unsure?: boolean }, at: number) => {
      if (turn.current === null || !judged.current) return
      const result = judged.current.hear(1, ((at - turn.current) * question.tempo) / 60_000, note, question.tempo)
      if (result !== null) judged.heard = true
    },
    result: (): Outcome | null => {
      if (!judged.current || !judged.heard) return null
      const { hit, total, extra } = judged.current.score(1)
      const right = new Set(judged.current.played(1).map((p) => p.note.beat))
      return { response: phraseResponse(total, hit, extra), marks: phrase.notes.map((n) => right.has(n.beat)), extra }
    },
  }
}

function StringPhrase(props: Common & { on: 'guitar' | 'bass' }) {
  const { question, phrase, turn, on } = props
  const { settings, change } = useListening()
  const { begin, hear, result } = useNoteJudge(question, phrase, turn)
  const { ready, status } = useStrings(settings.on, on, (note, at) => hear({ midi: note.midi, picked: note.picked, unsure: note.unsure ?? false }, at - settings.delay))
  return (
    <Rounds {...props} self={!settings.on} listener={{ ready: ready || !settings.on, wait: settings.delay + THINKING + SLACK_MS, begin, result }}>
      <label><input type="checkbox" checked={settings.on} onChange={(e) => change({ on: e.target.checked })} /> Listen to my {on}</label>
      {status}
      {!settings.on && <p className="hint">The app does not listen now, so say yourself how it went. With <strong>Listen to my {on}</strong>, it finds out by itself.</p>}
    </Rounds>
  )
}

function KeysPhrase(props: Common) {
  const { question, phrase, turn } = props
  const { settings, change } = useKeyboardSettings()
  const { begin, hear, result } = useNoteJudge(question, phrase, turn)
  const [down, setDown] = useState<ReadonlySet<number>>(new Set())
  const mark = (note: number, on: boolean) => setDown((d) => { const next = new Set(d); if (on) next.add(note); else next.delete(note); return next })
  useKeyPresses(settings, ({ note, at }) => { hear({ midi: note, picked: true }, at - settings.delay); mark(note, true) }, (note) => mark(note, false))
  const click = (note: number) => {
    const end = audio().press(note)
    hear({ midi: note, picked: true }, performance.now())
    mark(note, true)
    setTimeout(() => { end(); mark(note, false) }, KEY_MS)
  }
  return (
    <Rounds {...props} listener={{ ready: true, wait: (settings.on ? settings.delay : 0) + SLACK_MS, begin, result }}>
      <Keyboard range={KEYS} label="Piano keys" onPress={click} mark={(k) => (down.has(k) ? { text: '', look: 'strong', held: true, says: 'pressed' } : undefined)} />
      <KitStatus kit={settings} change={change} what="keyboard" />
      <p className="hint">Play it on your keyboard or click the keys. Any octave is right.</p>
    </Rounds>
  )
}
const KEYS = keyRange(57, 79)

function DrumPhrase(props: Common) {
  const { question, phrase, turn } = props
  const drums = phrase.drums!
  const keyboard = useKeyboard()
  const { kit, change } = useKit()
  const [padDelay, setPadDelay] = useState(0)
  const [last, setLast] = useState<{ drum: DrumKind; count: number }>()
  const judged = useRef<{ judge: DrumJudge; heard: boolean }>(undefined)
  useEffect(() => { void repository.localSetting('padDelay', 0).then(setPadDelay, console.error) }, [])
  useEffect(() => { void audio().prepareDrums(phrase.pads!) }, [phrase])
  const strike = (can: readonly DrumKind[], at: number) => {
    setLast((l) => ({ drum: can[0]!, count: (l?.count ?? 0) + 1 }))
    if (turn.current === null || !judged.current) return
    const result = judged.current.judge.strike(1, ((at - turn.current) * question.tempo) / 60_000, can, question.tempo)
    if (result !== null) judged.current.heard = true
  }
  const latest = useRef(strike)
  useEffect(() => { latest.current = strike })
  useEffect(() => {
    if (!kit.on) return
    return midi.onStroke((s) => {
      const can = drumsOf(targetOf(kit, s.note))
      if (can.length === 0) return
      if (kit.sound) audio().hit(can[0]!, s.velocity / 100)
      latest.current(can, s.at - kit.delay)
    })
  }, [kit])
  const tap = (drum: DrumKind, at: number) => {
    audio().hit(drum)
    strike([drum], at - padDelay)
  }
  useKeyDown((e) => {
    const drum = DRUM_OF.get(e.code)
    if (!drum || !phrase.pads!.includes(drum) || e.repeat || e.ctrlKey || e.altKey || e.metaKey || helpIsOpen() || e.target instanceof HTMLSelectElement) return
    tap(drum, e.timeStamp)
  })
  const listener: Listener = {
    ready: true, wait: Math.max(kit.on ? kit.delay : 0, padDelay) + SLACK_MS,
    begin: () => { judged.current = { judge: new DrumJudge(drums, phrase.length), heard: false } },
    result: () => {
      if (!judged.current?.heard) return null
      const { hit, total, extra } = judged.current.judge.score(1)
      const right = new Set(judged.current.judge.played(1).map((p) => p.hit))
      return { response: phraseResponse(total, hit, extra), marks: drums.hits.map((h) => right.has(h)), extra }
    },
  }
  return (
    <Rounds {...props} listener={listener}>
      <div className="pads">
        {phrase.pads!.map((d) => (
          <button key={d} className={last?.drum === d ? `struck${last.count % 2}` : ''}
            onPointerDown={(e) => { e.preventDefault(); tap(d, e.timeStamp) }}
            // Only for a screen reader or the Enter key; a finger or mouse has already played it.
            onClick={(e) => { if (e.detail === 0) tap(d, e.timeStamp) }}>
            {DRUM_KINDS.find((k) => k.id === d)!.name}{keyboard && <kbd>{PAD_KEYS[d]?.join(' or ')}</kbd>}
          </button>
        ))}
      </div>
      <KitStatus kit={kit} change={change} />
    </Rounds>
  )
}

function VoicePhrase(props: Common) {
  const { question, phrase, turn } = props
  const readings = useRef<PartReading[]>([])
  const msPerBeat = 60_000 / question.tempo
  const { ready, microphone } = usePitch((at, midi) => {
    if (turn.current === null) return
    const beat = (at - DELAY - turn.current) / msPerBeat
    if (beat >= 0) readings.current.push({ beat, midi })
  }, true)
  const part: SungPart = {
    melody: [], own: phrase.notes, chords: [], lead: 0, beatsPerBar: 4, tolerance: phrase.tolerance!, anyOctave: false, guide: false, playChords: false,
  }
  const listener: Listener = {
    ready, wait: DELAY + 100, begin: () => { readings.current = [] },
    result: () => {
      const results = judgePart(part, lower(readings.current, 12 * octavesOff(part.own, readings.current)), EVERY / msPerBeat)
      if (results.every((r) => r.cents === null)) return null
      return { response: partResponse(results), marks: results.map((r) => r.right), extra: 0 }
    },
  }
  return <Rounds {...props} listener={listener}>{microphone}<p className="hint">Hold each note as long as you heard it. Another octave is fine too.</p></Rounds>
}

/** A phrase to play or sing back by ear, again and again until it is right */
export function PhraseAnswer(props: Props) {
  const turn = useRef<number | null>(null)
  const own = { ...props, turn }
  switch (props.phrase.on) {
    case 'guitar': case 'bass': return <StringPhrase {...own} on={props.phrase.on} />
    case 'piano': return <KeysPhrase {...own} />
    case 'drums': return <DrumPhrase {...own} />
    case 'voice': return <VoicePhrase {...own} />
  }
}
