import { useEffect, useMemo, useState } from 'react'
import type { Repeat } from '../../core/recording/take'
import { describePart } from '../../core/voice/part'
import type { VoicePart } from '../../core/voice/patterns'
import { missesOf, PAGE, rangeOf, STEP, sungRound, type TakePitch } from '../../core/voice/recorded'
import { pitchAt, sungName } from '../../core/voice/voice'
import { errorText, repository } from '../../ui/services'
import { PartChart } from '../voice/PartChart'

/** High enough for a voice, and quick to look through */
const RATE = 24_000
/** Looks for pitches this long before the screen gets its turn, in milliseconds */
const TURN = 12
const TOLERANCE = 40

interface Props {
  takeId: string
  /** What was to be sung, if the app knows it */
  part?: VoicePart | undefined
  repeat: Repeat
  /** The moment that is heard, in seconds */
  now: number
  disabled: boolean
  onListen: (at: number) => void
}

/** The pitch of the voice in a recording, over the notes that were to be sung */
export function TakePitchLine({ takeId, part, repeat, now, disabled, onListen }: Props) {
  const [pitches, setPitches] = useState<TakePitch[]>()
  const [done, setDone] = useState(0)
  const [tolerance, setTolerance] = useState(TOLERANCE)
  const [error, setError] = useState('')
  useEffect(() => {
    let open = true
    const find = async () => {
      const [blob, within] = await Promise.all([repository.sound(takeId), repository.localSetting('voiceTolerance', TOLERANCE)])
      const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer())
      const samples = sound.getChannelData(0)
      const count = Math.floor(sound.duration / STEP)
      const found: TakePitch[] = []
      while (found.length < count && open) {
        const until = performance.now() + TURN
        while (found.length < count && performance.now() < until) {
          const at = found.length * STEP
          found.push({ at, midi: pitchAt(samples, sound.sampleRate, at) })
        }
        setDone(found.length / count)
        await new Promise((resolve) => setTimeout(resolve))
      }
      if (!open) return
      setTolerance(within)
      setPitches(found)
    }
    find().catch((e: unknown) => { if (open) setError(`The pitch could not be found: ${errorText(e)}`) })
    return () => { open = false }
  }, [takeId])

  const round = useMemo(() => (part && pitches ? sungRound(part, repeat, pitches, tolerance) : undefined), [part, pitches, repeat, tolerance])
  if (error) return <p role="alert" className="error">{error}</p>
  if (!pitches) return <p className="hint">Finding your pitch… {Math.round(done * 100)}%</p>
  if (!round) return <FreeLine pitches={pitches} now={now} />
  const misses = missesOf(round, repeat)
  return (
    <div data-testid="take-pitch">
      <PartChart part={{ melody: [], own: round.own, chords: [], lead: 0, beatsPerBar: 4, tolerance, anyOctave: false, guide: false, playChords: false }}
        readings={round.readings} results={round.results} beat={((now - repeat.from) * repeat.tempo) / 60} showVoice />
      <p>In {sungName(repeat.key!).replace(/-?\d+$/, '')}: <strong>{describePart(round.results).join(' ')}</strong></p>
      {misses.length > 0 && (
        <div className="row" role="group" aria-label="Notes that were off">Listen to
          {misses.map((m) => <button key={m.at} disabled={disabled} onClick={() => onListen(m.at)}>{m.text}</button>)}
        </div>
      )}
    </div>
  )
}

const [WIDTH, HEIGHT, LEFT] = [640, 240, 40]
/** Some seconds of a song, where only the voice itself is known */
function FreeLine({ pitches, now }: { pitches: readonly TakePitch[]; now: number }) {
  const page = Math.floor(now / PAGE)
  const { low, high, lines } = useMemo(() => {
    const shown = pitches.filter((p) => p.at >= page * PAGE && p.at < (page + 1) * PAGE)
    const [low, high] = rangeOf(shown)
    const lines: string[][] = [[]]
    let last: number | null = null
    for (const { at, midi } of shown) {
      const inside = midi !== null && midi >= low && midi <= high
      if (!inside || (last !== null && Math.abs(midi - last) > 9)) lines.push([])
      if (inside) lines.at(-1)!.push(`${across(at - page * PAGE).toFixed(1)},${up(midi, low, high).toFixed(1)}`)
      last = midi
    }
    return { low, high, lines: lines.filter((l) => l.length > 1) }
  }, [pitches, page])
  const steps = Array.from({ length: high - low + 1 }, (_, i) => low + i)
  const x = across(now - page * PAGE)
  return (
    <div data-testid="take-pitch">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="pitch-line" role="img" aria-label={`Your pitch, from ${sungName(low)} to ${sungName(high)}`}>
        {steps.map((midi) => <line key={midi} x1={LEFT} x2={WIDTH} y1={up(midi, low, high)} y2={up(midi, low, high)} className="step" />)}
        {/* The white keys have room for a name each. */}
        {steps.filter((midi) => high - low <= 14 || [0, 4, 7].includes(midi % 12)).filter((midi) => ![1, 3, 6, 8, 10].includes(midi % 12))
          .map((midi) => <text key={midi} x={4} y={up(midi, low, high) + 5}>{sungName(midi)}</text>)}
        {lines.map((l) => <polyline key={l[0]} points={l.join(' ')} />)}
        <line x1={x} x2={x} y1={0} y2={HEIGHT} className="note" />
      </svg>
      {lines.length === 0 && <p className="hint">No voice was found here.</p>}
    </div>
  )
}
const across = (seconds: number) => LEFT + (seconds / PAGE) * (WIDTH - LEFT)
const up = (midi: number, low: number, high: number) => HEIGHT - 10 - ((midi - low) / (high - low)) * (HEIGHT - 20)
