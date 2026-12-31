import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ClickEvent, SoundEvent } from '../../core/events'
import type { Question } from '../../core/quiz/types'
import type { PassInfo } from '../../audio/scheduler'
import { pianoPattern } from '../../core/technique/piano'
import { beatsOf, chordEvents, describeKey, describePart, hearsApp, judgePart, lower, ownKey, partResponse, type NoteResult, type PartReading, type SungPart } from '../../core/voice/part'
import { audio, errorText, repository } from '../../ui/services'
import { countInBars } from '../../ui/countIn'
import { Shortcut } from '../../ui/Shortcut'
import { useKeyDown } from '../../ui/useKeyDown'
import { helpIsOpen } from '../help/Help'
import { TabView } from '../technique/TabView'
import { PartChart } from './PartChart'
import { DELAY, EVERY } from './timing'
import { missesOf } from '../../core/voice/recorded'
import { HearYourself, useOwnTake } from './useOwnTake'
import { usePitch } from './usePitch'

interface Props {
  question: Question
  part: SungPart
  answered: boolean
  isQuiet: () => boolean
  onSung: (response: string[]) => void
  onError: (text: string) => void
}

/** How loud the part to be sung is, as a help */
const GUIDE = 0.35

/** What is played while someone sings: a count-in, and the other part */
function accompaniment(part: SungPart, lead: number): SoundEvent[] {
  const { melody, own, beatsPerBar, guide, sheet, startNote } = part
  // At sight there is no other part to keep the time.
  const clicks = Array.from({ length: lead + (sheet ? beatsOf(own) : 0) }, (_, beat): ClickEvent => ({ beat, click: beat % beatsPerBar === 0 ? 'accent' : 'beat', countIn: true }))
  const later = (notes: SungPart['own'], gain: number) => notes.map((n) => ({ ...n, beat: n.beat + lead, gain }))
  return [...clicks, ...(startNote === undefined ? [] : [{ beat: lead - part.lead, duration: 2, midi: startNote }]), ...later(melody, 1), ...(guide ? later(own, GUIDE) : []), ...chordEvents(part).map((n) => ({ ...n, beat: n.beat + lead }))]
}

/** Plays the melody and listens to the harmony that is sung to it. After the answer it can be tried again without counting. */
export function PartAnswer({ question, part, answered, isQuiet, onSung, onError }: Props) {
  const msPerBeat = 60_000 / question.tempo
  const total = beatsOf(part.own)
  /** When the first note is heard, while someone sings; null while the sound is being prepared */
  const take = useRef<{ start: number | null } | undefined>(undefined)
  const readings = useRef<PartReading[]>([])
  const [view, setView] = useState<{ quiet: boolean; beat?: number; readings: PartReading[] }>()
  const [results, setResults] = useState<NoteResult[]>()
  const [moved, setMoved] = useState(0)
  const [singing, setSinging] = useState(false)
  const reportError = useCallback((e: unknown) => onError(errorText(e)), [onError])
  const recorded = useOwnTake(reportError)
  const { drop, stop: stopListening } = recorded
  const written = useMemo(() => part.sheet && pianoPattern('sight', '', part.sheet.notes, { fifths: part.sheet.fifths, beatsPerBar: part.beatsPerBar }), [part])
  /** For the line on the staff */
  const position = useCallback((): PassInfo | null => {
    const start = take.current?.start
    return start === undefined || start === null ? null : { number: 1, beat: (performance.now() - start) / msPerBeat, lead: 0, tempo: question.tempo }
  }, [msPerBeat, question])
  const [echo, setEcho] = useState(false)
  const [live, setLive] = useState(true)
  useEffect(() => { void repository.localSetting('showPitch', true).then(setLive, console.error) }, [])
  useEffect(() => {
    take.current = undefined
    readings.current = []
    // Whether it is quiet was found out for the question before.
    setView(undefined)
    setEcho(false)
    setResults(undefined)
    setSinging(false)
    drop()
  }, [question, drop])

  const { ready, microphone } = usePitch((at, midi) => {
    const quiet = isQuiet()
    const own = take.current
    if (!own) {
      if (!quiet) stopListening()
      setView({ quiet, readings: readings.current })
      return
    }
    // Play again was pressed.
    if (!quiet) {
      take.current = undefined
      setSinging(false)
      drop()
      return
    }
    if (own.start === null) return
    const beat = (at - DELAY - own.start) / msPerBeat
    if (beat >= 0) readings.current = [...readings.current, { beat, midi }]
    setView({ quiet, beat, readings: readings.current })
    if (beat < total) return
    take.current = undefined
    recorded.finish(own.start, question.tempo)
    const by = ownKey(part, readings.current)
    const found = judgePart(part, lower(readings.current, by), EVERY / msPerBeat)
    setMoved(by)
    setResults(found)
    setSinging(false)
    setEcho(hearsApp(readings.current, part.melody) && found.filter((r) => r.slipped).length > found.length / 2)
    if (!answered) onSung(partResponse(found))
  }, true)

  const canStart = ready && !singing && view?.quiet === true && recorded.now === undefined
  const start = () => {
    // It may have begun to play since the last look.
    if (!isQuiet()) return
    const own: { start: number | null } = { start: null }
    take.current = own
    readings.current = []
    setResults(undefined)
    setSinging(true)
    recorded.begin(question.tempo)
    const lead = part.lead + (countInBars() - 1) * part.beatsPerBar
    const events = accompaniment(part, lead)
    audio().play(events, question.tempo).then((playback) => {
      if (playback) own.start = playback.lastOnset - (Math.max(...events.map((e) => e.beat)) - lead) * msPerBeat
    }, (e: unknown) => { take.current = undefined; setSinging(false); onError(errorText(e)) })
  }
  useKeyDown((e) => {
    if (e.key !== 'Enter' || answered || !canStart || e.repeat || helpIsOpen() || e.target instanceof HTMLSelectElement) return
    e.preventDefault()
    start()
  })

  /** Where the recording is, as the line of the voice shows it */
  const heardBeat = recorded.now === undefined ? undefined : (recorded.now * 1000 - DELAY) / msPerBeat
  const misses = results ? missesOf({ own: part.own, results }, { from: DELAY / 1000, tempo: question.tempo }) : []
  const count = singing && view?.beat !== undefined && view.beat < 0 ? Math.ceil(-view.beat) : undefined
  return (
    <div className="sing">
      {microphone}
      {written && <TabView pattern={written} position={position} />}
      {/* It would show how high the notes are. */}
      {(!written || results) && <PartChart part={part} readings={lower(view?.readings ?? [], results ? moved : 0)} beat={singing ? view?.beat : heardBeat} results={results} showVoice={live || results !== undefined} />}
      {!written && <p className="hint">Green is your part, and gray is the melody. The chords are at the top.</p>}
      {ready && view && (
        <p data-testid="sing-status">
          {singing ? (count === undefined ? 'Sing!' : <>Get ready: <strong>{count}</strong></>)
            : !view.quiet ? 'Listen…' : answered ? 'Sing it again if you like; it is not counted.' : 'Ready when you are.'}
        </p>
      )}
      <div className="row"><button className="primary" disabled={!canStart} onClick={start}>{answered ? 'Sing it again' : <>Sing<Shortcut k="Enter" /></>}</button></div>
      {results && <ul data-testid="sung">{[...describePart(results), describeKey(part, moved)].filter((line) => line !== undefined).map((line) => <li key={line}>{line}</li>)}</ul>}
      {results && recorded.ready && (
        <div className="row" role="group" aria-label="Your recording">
          <HearYourself own={recorded} from={-0.3} />
          {misses.length > 0 && <>Listen to {misses.map((m) => <button key={m.at} onClick={() => recorded.play(m.at)}>{m.text}</button>)}</>}
        </div>
      )}
      {echo && <p role="alert">Most of what the microphone heard was the melody. If you did sing your part, use headphones, so that it does not hear the app.</p>}
      {!written && <label><input type="checkbox" checked={live} onChange={(e) => {
        setLive(e.target.checked)
        repository.saveLocalSetting('showPitch', e.target.checked).catch((error: unknown) => onError(errorText(error)))
      }} /> Show my pitch while I sing</label>}
    </div>
  )
}
