import { useEffect, useRef, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { Pattern } from '../../core/technique/patterns'
import { describePart, lower, octavesOff, type NoteResult, type PartReading } from '../../core/voice/part'
import { isDemo, judgeNotes, keyOf, partIn, rangeSummary, roundKeys, type SungNote, type VoiceMoves, type VoicePart } from '../../core/voice/patterns'
import { sungName, TOLERANCES, type VoiceRange } from '../../core/voice/voice'
import { errorText, repository } from '../../ui/services'
import { PartChart } from './PartChart'
import { DELAY, EVERY } from './timing'
import { usePitch } from './usePitch'

interface Props {
  pattern: Pattern
  part: VoicePart
  range: VoiceRange
  moves: VoiceMoves
  playing: boolean
  position: () => PassInfo | null
  onMoves: (moves: VoiceMoves) => void
  /** Hears how each round went, if the app may give scores */
  onRound: (results: NoteResult[], tolerance: number, tempo: number) => void
}

interface Round { number: number; tempo: number; readings: PartReading[] }
const TOLERANCE = 40

/** Shows each round of a pattern, with the voice drawn over it, and tells how close it was. */
export function VoiceRounds({ pattern, part, range, moves, playing, position, onMoves, onRound }: Props) {
  const [tolerance, setTolerance] = useState(TOLERANCE)
  const [scoring, setScoring] = useState(false)
  const [round, setRound] = useState<Round & { beat: number }>()
  const [last, setLast] = useState<{ key: number; lines: string[] }>()
  const [sung, setSung] = useState<SungNote[]>([])
  const [error, setError] = useState('')
  const current = useRef<Round | undefined>(undefined)
  useEffect(() => {
    void repository.localSetting('voiceScoring', false).then(setScoring, console.error)
    void repository.localSetting('voiceTolerance', TOLERANCE).then(setTolerance, console.error)
  }, [])

  let keys: number[] = []
  let problem = ''
  try { keys = roundKeys(part, range, moves) } catch (e) { problem = errorText(e) }
  const notesOf = (number: number) => partIn(part, keyOf(keys, number))

  const judge = ({ number, tempo, readings }: Round) => {
    const own = notesOf(number)
    return judgeNotes(own, lower(readings, 12 * octavesOff(own, readings)), (EVERY * tempo) / 60_000, tolerance)
  }
  const finish = (done: Round | undefined) => {
    if (!done || isDemo(done.number)) return
    const results = judge(done)
    // Someone who only listens is not scored.
    if (results.every((r) => r.cents === null)) return
    const own = notesOf(done.number)
    setLast({ key: keyOf(keys, done.number), lines: describePart(results) })
    setSung((s) => [...s, ...results.map((r, i) => ({ midi: own[i]!.midi, cents: r.cents, right: r.right }))])
    if (scoring) onRound(results, tolerance, done.tempo)
  }
  const follow = () => {
    const now = position()
    if (!now) return
    if (now.number !== current.current?.number) {
      finish(current.current)
      current.current = { number: now.number, tempo: now.tempo, readings: [] }
    }
    setRound({ ...current.current!, beat: now.beat - now.lead })
  }
  const latest = useRef(follow)
  useEffect(() => { latest.current = follow })
  useEffect(() => {
    if (!playing) return
    current.current = undefined
    const timer = setInterval(() => latest.current(), 40)
    return () => clearInterval(timer)
  }, [playing])

  const { microphone } = usePitch((at, midi) => {
    const now = playing ? position() : null
    const own = current.current
    if (!now || own?.number !== now.number) return
    const beat = now.beat - now.lead - ((performance.now() - at + DELAY) * now.tempo) / 60_000
    if (beat >= 0) own.readings = [...own.readings, { beat, midi }]
  }, true)

  if (problem) return <p role="alert" className="error">{problem}</p>
  const shown = round ?? { number: 1, tempo: 60, readings: [], beat: -1 }
  const own = notesOf(shown.number)
  const demo = isDemo(shown.number)
  // Each note is judged as soon as it is over.
  const results = demo ? undefined : judge(shown).filter((_, i) => shown.beat >= own[i]!.beat + own[i]!.duration * 0.95)
  const name = sungName(keyOf(keys, shown.number)).replace(/-?\d+$/, '')
  const summary = rangeSummary(sung, range)
  return (
    <div className="sing">
      {microphone}
      <p data-testid="round">
        {!playing ? 'Press Play. The first time you only listen; then it is your turn.'
          : <>{demo ? 'Listen' : shown.beat < 0 ? 'Get ready' : 'Sing!'} · Key: <strong>{name}</strong></>}
      </p>
      <PartChart part={{ melody: [], own, chords: [], lead: pattern.beatsPerBar, beatsPerBar: pattern.beatsPerBar, tolerance, anyOctave: false, guide: false, playChords: false }}
        readings={demo ? [] : lower(shown.readings, 12 * octavesOff(own, shown.readings))} beat={playing ? shown.beat : undefined} results={results} showVoice />
      {last && <p data-testid="last-round">Last round, in {sungName(last.key).replace(/-?\d+$/, '')}: <strong>{last.lines.join(' ')}</strong></p>}
      {summary.length > 0 && <ul data-testid="range-summary">{summary.map((line) => <li key={line}>{line}</li>)}</ul>}
      <div className="row">
        <label>Keys{' '}<select value={moves} onChange={(e) => onMoves(e.target.value as VoiceMoves)}>
          <option value="up">Up a half step each round, then down again</option><option value="stay">Stay in the middle of my range</option>
        </select></label>
        <label>In tune within{' '}<select value={tolerance} onChange={(e) => {
          setTolerance(Number(e.target.value))
          repository.saveLocalSetting('voiceTolerance', Number(e.target.value)).catch((x: unknown) => setError(errorText(x)))
        }}>{TOLERANCES.map((t) => <option key={t} value={t}>{t} cents</option>)}</select></label>
      </div>
      <label><input type="checkbox" checked={scoring} onChange={(e) => {
        setScoring(e.target.checked)
        repository.saveLocalSetting('voiceScoring', e.target.checked).catch((x: unknown) => setError(errorText(x)))
      }} /> Score me automatically</label>
      <p className="hint">{sungName(range[0])} to {sungName(range[1])} is your range. You can change it in Singing, under <strong>Your range</strong>. If you let the app play the notes while you sing, use headphones.</p>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  )
}
