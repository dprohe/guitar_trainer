import { useCallback, useEffect, useRef, useState } from 'react'
import { TONES, type Tone } from '../../audio/tones'
import { clampTempo, MAX_TEMPO, MIN_TEMPO, TempoCoach, type AutoTempo, type Settled } from '../../core/technique/coach'
import { patternPass, type Pattern } from '../../core/technique/patterns'
import { parseScalePatternId } from '../../core/technique/scalePatterns'
import { midiAt } from '../../core/theory/fretboard'
import { audio, currentAudio, errorText, repository, stopAudio } from '../../ui/services'
import { AutoTempoSettings } from './AutoTempoSettings'
import { KeySettings } from './KeySettings'
import { isTyping, keyName, SCORES, type KeyBindings } from './keys'
import { ScaleNeck } from './ScaleNeck'
import { TabView } from './TabView'

export interface PlayerStart {
  tempo: number
  auto: AutoTempo
  /** Scores already given at this tempo */
  scores: number[]
  keys: KeyBindings
  tone: Tone
}

interface Props {
  profileId: string
  pattern: Pattern
  start: PlayerStart
}

const position = () => currentAudio()?.position() ?? null

export function Player({ profileId, pattern, start }: Props) {
  const [coach] = useState(() => new TempoCoach(start.tempo, start.auto, start.scores))
  const [tempo, setTempo] = useState(start.tempo)
  const [auto, setAuto] = useState(start.auto)
  const [keys, setKeys] = useState(start.keys)
  const [tone, setTone] = useState(start.tone)
  const [playing, setPlaying] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [clicks, setClicks] = useState(true)
  const [notes, setNotes] = useState(true)
  const [volume, setVolume] = useState(0.8)
  const [pending, setPending] = useState<number | null>(null)
  const [recent, setRecent] = useState<{ score: number; tempo: number }[]>([])
  const [message, setMessage] = useState('')
  const [countdown, setCountdown] = useState(0)
  const [error, setError] = useState('')

  const report = useCallback((e: unknown) => setError(`Not saved: ${errorText(e)}`), [])
  const saveTempo = useCallback((value: number) => {
    repository.savePreference(profileId, `tempo/${pattern.id}`, value).catch(report)
  }, [profileId, pattern.id, report])

  const record = useCallback(({ rating, change }: Settled) => {
    if (rating) {
      repository.addRating({ profileId, module: 'technique', itemId: pattern.id, ...rating }).catch(report)
      setRecent((r) => [...r.slice(-9), rating])
      setPending(null)
    }
    if (change) {
      setTempo(coach.tempo)
      saveTempo(coach.tempo)
      setMessage(`${change === 'up' ? 'Speeding up' : 'Slowing down'} to ${coach.tempo} BPM`)
    }
  }, [coach, profileId, pattern.id, report, saveTempo])

  /** Saves a rating that is still being held when the player closes. */
  const recordRef = useRef(record)
  useEffect(() => { recordRef.current = record }, [record])
  useEffect(() => () => {
    stopAudio()
    recordRef.current(coach.settle())
  }, [coach])

  const stop = useCallback(() => {
    stopAudio()
    setPlaying(false)
    record(coach.settle())
  }, [coach, record])

  const play = useCallback(async () => {
    setError('')
    setPlaying(true)
    setHasPlayed(true)
    let lastTempo: number | null = null
    try {
      audio().setTone(tone)
      const started = await audio().loop(() => {
        record(coach.settle())
        // A new speed gets a bar of clicks to settle into.
        const countIn = coach.tempo !== lastTempo
        lastTempo = coach.tempo
        return patternPass(pattern, coach.tempo, countIn)
      }, pattern.notes.map((n) => ({ midi: midiAt(n) })))
      if (!started) setPlaying(false)
    } catch (e) {
      setPlaying(false)
      setError(errorText(e))
    }
  }, [coach, pattern, record, tone])

  useEffect(() => { if (playing) audio().setAudible({ notes, clicks }) }, [playing, notes, clicks])
  useEffect(() => audio().setVolume(volume), [volume])

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      const now = position()
      setCountdown(now && now.beat < now.lead ? Math.floor(now.beat) + 1 : 0)
    }, 40)
    return () => { clearInterval(timer); setCountdown(0) }
  }, [playing])

  const changeTempo = (value: number) => {
    const next = clampTempo(value)
    if (next === coach.tempo) return
    record(coach.setTempo(next))
    setPending(null)
    setTempo(next)
    saveTempo(next)
    setMessage(playing ? `Changing to ${next} BPM on the next repeat` : '')
  }

  const rate = useCallback((score: number) => {
    if (!hasPlayed) return
    setMessage('')
    coach.rate(score)
    if (playing) setPending(score)
    else record(coach.settle())
  }, [coach, hasPlayed, playing, record])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || isTyping(e.target)) return
      const score = keys[e.code]
      if (e.code === 'Space') {
        if (playing) stop()
        else void play()
      } else if (score !== undefined) rate(score)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keys, playing, play, stop, rate])

  const changeAuto = (next: AutoTempo) => {
    coach.auto = next
    setAuto(next)
    repository.savePreference(profileId, 'autoTempo', next).catch(report)
  }
  const spec = parseScalePatternId(pattern.id)

  return (
    <>
      <div className="row">
        <button className="primary" onClick={() => (playing ? stop() : void play())}>
          {playing ? 'Stop (Space)' : 'Play (Space)'}
        </button>
        <button aria-label="Slower" onClick={() => changeTempo(tempo - 1)}>−</button>
        <strong data-testid="tempo" className="tempo">{tempo} BPM</strong>
        <button aria-label="Faster" onClick={() => changeTempo(tempo + 1)}>+</button>
        <input type="range" aria-label="Tempo" min={MIN_TEMPO} max={MAX_TEMPO} value={tempo}
          onChange={(e) => changeTempo(Number(e.target.value))} />
        <span role="status">{countdown > 0 ? <strong className="count">{countdown}</strong> : message}</span>
      </div>
      <div className="row">
        <label><input type="checkbox" checked={clicks} onChange={(e) => setClicks(e.target.checked)} /> Metronome</label>
        <label><input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Play the notes</label>
        <label>Volume{' '}<input type="range" min={0} max={1} step={0.05} value={volume}
          onChange={(e) => setVolume(Number(e.target.value))} /></label>
        <label>Sound{' '}
          <select value={tone} onChange={(e) => {
            stop()
            setTone(e.target.value as Tone)
            repository.saveTone(e.target.value as Tone).catch(report)
            e.target.blur()
          }}>
            {TONES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      <TabView pattern={pattern} position={position} />
      <h3>How did it go?</h3>
      <div className="scores">
        {SCORES.map((s) => (
          <button key={s} disabled={!hasPlayed} aria-pressed={pending === s} aria-label={`Score ${s}`} onClick={() => rate(s)}>
            {s}<kbd>{Object.keys(keys).filter((c) => keys[c] === s).slice(0, 1).map(keyName)}</kbd>
          </button>
        ))}
      </div>
      <p className="hint">
        1 is poor, 10 is perfect. {pending !== null
          ? 'Saved when this repeat ends. Press another key to change it.'
          : 'Rate any repeat you like; the others are not counted.'}
      </p>
      {recent.length > 0 && (
        <p data-testid="recent">This session: {recent.map((r) => r.score).join(', ')}
          {auto.enabled && coach.upStreak > 0 && ` · ${coach.upStreak} of ${auto.up.streak} towards speeding up`}
          {auto.enabled && coach.downStreak > 0 && ` · ${coach.downStreak} of ${auto.down.streak} towards slowing down`}
        </p>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <AutoTempoSettings value={auto} onChange={changeAuto} />
      <KeySettings keys={keys} onChange={(next) => {
        setKeys(next)
        repository.saveLocalSetting('scoreKeys', next).catch(report)
      }} />
      {spec && <ScaleNeck spec={spec} />}
    </>
  )
}
