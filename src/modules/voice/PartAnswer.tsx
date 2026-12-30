import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClickEvent, SoundEvent } from '../../core/events'
import type { Question } from '../../core/quiz/types'
import { beatsOf, chordEvents, describePart, hearsApp, judgePart, partResponse, type NoteResult, type PartReading, type SungPart } from '../../core/voice/part'
import { audio, errorText, repository } from '../../ui/services'
import { Shortcut } from '../../ui/Shortcut'
import { useKeyDown } from '../../ui/useKeyDown'
import { helpIsOpen } from '../help/Help'
import { PartChart } from './PartChart'
import { usePitch } from './usePitch'

interface Props {
  question: Question
  part: SungPart
  answered: boolean
  isQuiet: () => boolean
  onSung: (response: string[]) => void
  onError: (text: string) => void
}

/** From singing to a reading: the way through the microphone, and half of the piece of sound that is looked at. In milliseconds */
const DELAY = 50
/** Milliseconds between two readings, with some room for a busy computer */
const EVERY = 30
/** How loud the part to be sung is, as a help */
const GUIDE = 0.35

/** What is played while someone sings: a count-in, and the other part */
function accompaniment(part: SungPart): SoundEvent[] {
  const { melody, own, lead, beatsPerBar, guide } = part
  const clicks = Array.from({ length: lead }, (_, beat): ClickEvent => ({ beat, click: beat % beatsPerBar === 0 ? 'accent' : 'beat', countIn: true }))
  const later = (notes: SungPart['own'], gain: number) => notes.map((n) => ({ ...n, beat: n.beat + lead, gain }))
  return [...clicks, ...later(melody, 1), ...(guide ? later(own, GUIDE) : []), ...chordEvents(part).map((n) => ({ ...n, beat: n.beat + lead }))]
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
  const [singing, setSinging] = useState(false)
  const [echo, setEcho] = useState(false)
  const [live, setLive] = useState(true)
  useEffect(() => { void repository.localSetting('showPitch', true).then(setLive, console.error) }, [])
  useEffect(() => {
    take.current = undefined
    readings.current = []
    setEcho(false)
    setResults(undefined)
    setSinging(false)
  }, [question])

  const { ready, microphone } = usePitch((at, midi) => {
    const quiet = isQuiet()
    const own = take.current
    if (!own) {
      setView({ quiet, readings: readings.current })
      return
    }
    // Play again was pressed.
    if (!quiet) {
      take.current = undefined
      setSinging(false)
      return
    }
    if (own.start === null) return
    const beat = (at - DELAY - own.start) / msPerBeat
    if (beat >= 0) readings.current = [...readings.current, { beat, midi }]
    setView({ quiet, beat, readings: readings.current })
    if (beat < total) return
    take.current = undefined
    const found = judgePart(part, readings.current, EVERY / msPerBeat)
    setResults(found)
    setSinging(false)
    setEcho(hearsApp(readings.current, part.melody) && found.filter((r) => r.slipped).length > found.length / 2)
    if (!answered) onSung(partResponse(found))
  }, true)

  const canStart = ready && !singing && view?.quiet === true
  const start = useCallback(() => {
    const own: { start: number | null } = { start: null }
    take.current = own
    readings.current = []
    setResults(undefined)
    setSinging(true)
    const events = accompaniment(part)
    audio().play(events, question.tempo).then((playback) => {
      if (playback) own.start = playback.lastOnset - (Math.max(...events.map((e) => e.beat)) - part.lead) * msPerBeat
    }, (e: unknown) => { take.current = undefined; setSinging(false); onError(errorText(e)) })
  }, [part, question, msPerBeat, onError])
  useKeyDown((e) => {
    if (e.key !== 'Enter' || answered || !canStart || e.repeat || helpIsOpen() || e.target instanceof HTMLSelectElement) return
    e.preventDefault()
    start()
  })

  const count = singing && view?.beat !== undefined && view.beat < 0 ? Math.ceil(-view.beat) : undefined
  return (
    <div className="sing">
      {microphone}
      <PartChart part={part} readings={view?.readings ?? []} beat={singing ? view?.beat : undefined} results={results} showVoice={live || results !== undefined} />
      <p className="hint">Green is your part, and gray is the melody. The chords are at the top.</p>
      {ready && view && (
        <p data-testid="sing-status">
          {singing ? (count === undefined ? 'Sing!' : <>Get ready: <strong>{count}</strong></>)
            : !view.quiet ? 'Listen…' : answered ? 'Sing it again if you like; it is not counted.' : 'Ready when you are.'}
        </p>
      )}
      <div className="row"><button className="primary" disabled={!canStart} onClick={start}>{answered ? 'Sing it again' : <>Sing<Shortcut k="Enter" /></>}</button></div>
      {results && <ul data-testid="sung">{describePart(results).map((line) => <li key={line}>{line}</li>)}</ul>}
      {echo && <p role="alert">Most of what the microphone heard was the melody. If you did sing your part, use headphones, so that it does not hear the app.</p>}
      <label><input type="checkbox" checked={live} onChange={(e) => {
        setLive(e.target.checked)
        repository.saveLocalSetting('showPitch', e.target.checked).catch((error: unknown) => onError(errorText(error)))
      }} /> Show my pitch while I sing</label>
    </div>
  )
}
