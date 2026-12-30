import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatTime } from '../../core/library/media'
import { listeningGain, PEAKS_PER_SECOND, repeatAt, repeatsOf, type Take } from '../../core/recording/take'
import { playedOn } from '../../core/instrument'
import type { VoicePart } from '../../core/voice/patterns'
import { dayKey } from '../../core/stats/stats'
import { DeleteButton } from '../../ui/DeleteButton'
import { errorText, repository } from '../../ui/services'
import { saveFile } from '../../ui/syncDevice'
import { TakePitchLine } from './TakePitchLine'

interface Props {
  take: Take
  /** Name of the song or exercise, for saved files */
  name: string
  /** The song or exercise itself is playing */
  blocked: boolean
  /** What was to be sung */
  voice?: VoicePart | undefined
  onChanged: () => Promise<void>
  onError: (text: string) => void
}

const SHIFTS = [-0.25, -0.05, 0.05, 0.25]
const WIDTH = 600
const HEIGHT = 60

let context: AudioContext | undefined

export function TakePlayer({ take, name, blocked, voice, onChanged, onError }: Props) {
  const element = useRef<HTMLAudioElement>(null)
  const [url, setUrl] = useState<string>()
  const [playing, setPlaying] = useState(false)
  // The first time through a pattern to sing is only listened to.
  const [now, setNow] = useState(() => repeatsOf(take).find((r) => r.key !== undefined)?.from ?? 0)
  const [shift, setShift] = useState(take.shift)
  const [over, setOver] = useState(false)
  const [rate, setRate] = useState(1)
  const [score, setScore] = useState('')
  const [kept, setKept] = useState(take.kept)
  const repeats = useMemo(() => repeatsOf({ ...take, shift }), [take, shift])
  const current = repeatAt(repeats, now)!
  const report = useCallback((e: unknown) => onError(errorText(e)), [onError])

  useEffect(() => {
    let made: string | undefined
    let open = true
    repository.sound(take.id).then((blob) => {
      if (!open) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    }, report)
    return () => {
      open = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [take.id, report])

  // Recordings are often quiet, so they are played louder.
  const gain = useMemo(() => listeningGain(take.peaks), [take.peaks])
  const connected = useRef(false)
  const play = async (from?: number) => {
    const audio = element.current!
    try {
      context ??= new AudioContext()
      await context.resume()
      if (!connected.current) {
        connected.current = true
        const level = context.createGain()
        level.gain.value = gain
        context.createMediaElementSource(audio).connect(level).connect(context.destination)
      }
      if (from !== undefined) audio.currentTime = from
      else if (audio.ended) audio.currentTime = 0
      audio.playbackRate = rate
      await audio.play()
    } catch (e) {
      // Pausing before playback has begun rejects the promise, which is harmless.
      if (!(e instanceof DOMException && e.name === 'AbortError')) report(e)
    }
  }

  useEffect(() => { if (blocked) element.current?.pause() }, [blocked])

  // Which repeat goes around is settled when it starts, so that reaching its end does not move on to the next.
  const around = useRef(current)
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      const audio = element.current!
      if (over && audio.currentTime >= around.current.to) audio.currentTime = around.current.from
      setNow(audio.currentTime)
    }, 25)
    return () => clearInterval(timer)
  }, [playing, over])

  const goTo = (time: number, start = false) => {
    const at = Math.min(take.seconds, Math.max(0, time))
    around.current = repeatAt(repeats, at)!
    setNow(at)
    setScore('')
    if (start) void play(at)
    else element.current!.currentTime = at
  }
  const move = (by: number) => {
    const next = Math.round((shift + by) * 100) / 100
    setShift(next)
    around.current = repeatsOf({ ...take, shift: next })[around.current.number - 1]!
    Promise.all([repository.updateTake(take.id, { shift: next }), repository.saveLocalSetting('recordingShift', next)])
      .then(onChanged, report)
  }
  const saveScore = async () => {
    try {
      const { profileId, module, itemId } = take
      await repository.addRating({ profileId, module, itemId, tempo: current.tempo, score: Number(score) })
      await repository.updateTake(take.id, { scores: { ...take.scores, [current.number]: Number(score) } })
      setScore('')
      await onChanged()
    } catch (e) {
      report(e)
    }
  }
  const save = async () => {
    try {
      const blob = await repository.sound(take.id)
      const clean = name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'Recording'
      const made = new Date(take.at)
      const time = [made.getHours(), made.getMinutes()].map((n) => String(n).padStart(2, '0')).join('-')
      await saveFile(`${clean} ${dayKey(take.at)} ${time}.${blob.type.includes('webm') ? 'webm' : 'm4a'}`, blob)
    } catch (e) {
      report(e)
    }
  }
  const given = take.scores[current.number]
  const x = (time: number) => (time / take.seconds) * WIDTH

  return (
    <div role="group" aria-label="Recording">
      <audio ref={element} src={url} preload="auto" onLoadedMetadata={() => { if (now > 0) element.current!.currentTime = now }} onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setNow(take.seconds) }}
        onError={() => { if (url) onError('This recording could not be played.') }} />
      <div className="wave">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="wave-shape" d={shape(take.peaks, take.seconds, gain)} />
          {repeats.length > 1 && <rect className="wave-repeat" x={x(current.from)} width={Math.max(0, x(current.to) - x(current.from))} y={0} height={HEIGHT} />}
          {repeats.map((r) => <line key={r.number} className="wave-mark" x1={x(r.from)} x2={x(r.from)} y1={0} y2={HEIGHT} />)}
          <line className="wave-now" x1={x(now)} x2={x(now)} y1={0} y2={HEIGHT} />
        </svg>
        <input type="range" aria-label="Place in the recording" min={0} max={take.seconds} step={0.05} value={now}
          aria-valuetext={formatTime(now, 1)} onChange={(e) => goTo(Number(e.target.value))} />
      </div>
      {playedOn(take.itemId) === 'voice' && <TakePitchLine takeId={take.id} part={voice} repeat={current} now={now} disabled={blocked || !url} onListen={(at) => goTo(at, true)} />}
      <div className="row">
        <button className="primary" disabled={blocked || !url} onClick={() => {
          if (playing) element.current!.pause()
          else {
            if (!over) around.current = current
            void play()
          }
        }}>{playing ? 'Pause recording' : 'Play recording'}</button>
        <span data-testid="take-time">{formatTime(now, 1)} of {formatTime(take.seconds, 1)}</span>
        <label>Speed{' '}
          <select value={rate} onChange={(e) => {
            setRate(Number(e.target.value))
            element.current!.playbackRate = Number(e.target.value)
          }}>
            {[1, 0.75, 0.5].map((r) => <option key={r} value={r}>{r * 100}%</option>)}
          </select>
        </label>
      </div>
      {repeats.length > 1 && (
        <>
          <div className="row" role="group" aria-label="Repeats">Repeat
            {repeats.map((r) => (
              <button key={r.number} aria-label={`Play repeat ${r.number}`} aria-pressed={r.number === current.number}
                disabled={blocked || !url} onClick={() => goTo(r.from, true)}>
                {r.number}{take.scores[r.number] !== undefined && <span className="hint"> ({take.scores[r.number]})</span>}</button>
            ))}
            <label><input type="checkbox" checked={over} onChange={(e) => { around.current = current; setOver(e.target.checked) }} /> Over and over</label>
          </div>
          <div className="row">Move repeat points
            {SHIFTS.slice(0, 2).map((s) => <Shift key={s} by={s} onMove={move} />)}
            <span className="tempo" data-testid="shift">{shift > 0 ? '+' : ''}{shift.toFixed(2)} s</span>
            {SHIFTS.slice(2).map((s) => <Shift key={s} by={s} onMove={move} />)}
          </div>
        </>
      )}
      <div className="row">
        {given !== undefined ? <span>{repeats.length > 1 ? `Repeat ${current.number}: s` : 'S'}core {given}</span> : (
          <>
            <label>Score{repeats.length > 1 ? ` for repeat ${current.number}` : ''}{' '}
              <select value={score} onChange={(e) => setScore(e.target.value)}>
                <option value="">–</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
            {score && <button onClick={() => void saveScore()}>Save score</button>}
          </>
        )}
        <label><input type="checkbox" checked={kept} onChange={(e) => {
          setKept(e.target.checked)
          repository.updateTake(take.id, { kept: e.target.checked }).then(onChanged, report)
        }} /> Keep</label>
        <button onClick={() => void save()}>Save as a file</button>
        <DeleteButton onDelete={() => void repository.deleteTakes([take.id]).then(onChanged, report)} />
      </div>
      {!kept && <p className="hint">Only the last three recordings stay unless you mark them to keep.</p>}
    </div>
  )
}

function Shift({ by, onMove }: { by: number; onMove: (by: number) => void }) {
  const size = Math.abs(by)
  return (
    <button aria-label={`${by < 0 ? 'Earlier' : 'Later'} by ${size} seconds`} onClick={() => onMove(by)}>{by < 0 ? '−' : '+'}{size}</button>
  )
}

/** Outline of the loudness, mirrored around the middle. Long recordings show the loudest part of each step. */
function shape(peaks: readonly number[], seconds: number, gain: number): string {
  const steps = Math.min(WIDTH / 2, Math.max(1, peaks.length))
  const per = (seconds * PEAKS_PER_SECOND) / steps
  const heights = Array.from({ length: steps }, (_, i) =>
    Math.max(0.01, ...peaks.slice(Math.floor(i * per), Math.floor((i + 1) * per))) * gain * (HEIGHT / 2 - 1))
  const at = (i: number) => ((i / steps) * WIDTH).toFixed(1)
  const top = heights.map((h, i) => `L${at(i)} ${(HEIGHT / 2 - h).toFixed(1)}`)
  const bottom = heights.map((h, i) => `L${at(i)} ${(HEIGHT / 2 + h).toFixed(1)}`).reverse()
  return `M0 ${HEIGHT / 2}${top.join('')}L${WIDTH} ${HEIGHT / 2}${bottom.join('')}Z`
}
