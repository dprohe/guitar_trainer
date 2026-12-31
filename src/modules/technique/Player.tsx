import { useCallback, useEffect, useRef, useState } from 'react'
import { useKeyDown } from '../../ui/useKeyDown'
import { TONES, type Tone } from '../../audio/tones'
import { clampTempo, MAX_TEMPO, MIN_TEMPO, TempoCoach, type AutoTempo, type Settled } from '../../core/technique/coach'
import { parseChordChangeId } from '../../core/technique/chordChanges'
import { parsePickId } from '../../core/technique/fingerpicking'
import { rate as ratePass, type Timing } from '../../core/technique/timingJudge'
import { barGroup, TimingLog } from '../../core/technique/timingHistory'
import { handsOf, pianoEvents } from '../../core/technique/piano'
import { neckOf, patternPass, type Pattern } from '../../core/technique/patterns'
import { parseScalePatternId } from '../../core/technique/scalePatterns'
import { parseStrumId } from '../../core/technique/strumming'
import { keyOf, isDemo, partIn, rateRound, roundKeys, voicePass, type VoiceMoves } from '../../core/voice/patterns'
import type { VoiceRange } from '../../core/voice/voice'
import { GUITAR, pitchAt } from '../../core/theory/fretboard'
import { DrumSounds } from '../../ui/DrumSounds'
import { Panel } from '../../ui/Panel'
import { useInstrument } from '../../ui/instrument'
import { audio, currentAudio, errorText, recorder, repository, stopAudio } from '../../ui/services'
import { MIN_PLAY_SECONDS } from '../library/usePractice'
import { AutoTempoSettings } from '../practice/AutoTempoSettings'
import { KeySettings } from '../practice/KeySettings'
import { isTyping, type KeyBindings } from '../practice/keys'
import { PlayerControls } from '../practice/PlayerControls'
import { useSession, type SessionControl } from '../practice/session'
import { RatingRow } from '../practice/RatingRow'
import { RecordingPanel } from '../recording/RecordingPanel'
import { useRecording } from '../recording/useRecording'
import { CountInLength, Countdown, countInBars } from '../../ui/countIn'
import { useStringInput } from '../listen/useStringInput'
import { VoiceRounds } from '../voice/VoiceRounds'
import { ChordBoxes } from './ChordBox'
import { DrumKeyEditor } from './DrumKeyEditor'
import { DrumLegend } from './DrumStaff'
import { useDropOut } from './useDropOut'
import { useDrumPads } from './useDrumPads'
import type { CheckedPass } from './usePasses'
import { usePianoInput } from './usePianoInput'
import { PianoKeys } from './PianoKeys'
import { ScaleNeck } from './ScaleNeck'
import { StrumView } from './StrumGrid'
import { TabView } from './TabView'

export interface PlayerStart {
  tempo: number
  auto: AutoTempo
  /** Scores already given at this tempo */
  scores: number[]
  keys: KeyBindings
  tone: Tone
  voice: { range: VoiceRange; moves: VoiceMoves }
}

interface Props {
  profileId: string
  pattern: Pattern
  start: PlayerStart
  session?: SessionControl | undefined
}

const position = () => currentAudio()?.position() ?? null

/** Explains only the letters that are there */
const bassLegend = ({ notes }: Pattern) => [
  notes.some((n) => n.finger === 'i' || n.finger === 'm') && 'i: index finger',
  notes.some((n) => n.finger === 'm') && 'm: middle finger',
  notes.some((n) => n.finger === 'T') && 'T: slap with the thumb',
  notes.some((n) => n.finger === 'P') && 'P: pop',
  notes.some((n) => n.slur === 'h') && 'h: hammer-on',
  notes.some((n) => n.slur === 'p') && 'p: pull-off',
  notes.some((n) => n.muted) && '×: ghost note, muted with the other hand',
].filter(Boolean).join(' · ')

export function Player({ profileId, pattern, start, session }: Props) {
  const instrument = useInstrument()
  const [coach] = useState(() => new TempoCoach(start.tempo, start.auto, start.scores))
  const [tempo, setTempo] = useState(start.tempo)
  const [auto, setAuto] = useState(start.auto)
  const twoHands = pattern.piano !== undefined && handsOf(pattern.piano).length === 2
  const [keys, setKeys] = useState(start.keys)
  const [tone, setTone] = useState(start.tone)
  const [playing, setPlaying] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [clicks, setClicks] = useState(true)
  // Someone who sings should not lean on the notes, and the microphone would hear them.
  const [notes, setNotes] = useState(!pattern.voice)
  const [moves, setMoves] = useState(start.voice.moves)
  /** For a piano part with two hands, where `notes` is the right one */
  const [left, setLeft] = useState(true)
  const [volume, setVolume] = useState(0.8)
  const [pending, setPending] = useState<number | null>(null)
  const [recent, setRecent] = useState<{ score: number; tempo: number }[]>([])
  const [message, setMessage] = useState('')
  const [countdown, setCountdown] = useState(0)
  const [error, setError] = useState('')
  const dropOut = useDropOut(profileId, pattern.beatsPerBar, playing)
  const { apply: dropBars, shownPosition } = dropOut
  const recording = useRecording({ profileId, module: 'technique', itemId: pattern.id, unit: 'BPM', tempo, playing })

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
  /** For looking back on habits */
  const [log] = useState(() => new TimingLog())
  /** Counts towards the practice calendar */
  const seconds = useRef(0)
  useEffect(() => {
    if (!playing) return
    const from = performance.now()
    return () => { seconds.current += (performance.now() - from) / 1000 }
  }, [playing])
  useEffect(() => () => {
    const rows = log.take()
    if (seconds.current >= MIN_PLAY_SECONDS) {
      repository.addPlay({ profileId, module: 'technique', itemId: pattern.id, seconds: Math.round(seconds.current), ...(rows.length > 0 && { timing: { instrument, rows } }) }).catch(console.error)
    }
    seconds.current = 0
  }, [profileId, pattern.id, log, instrument])
  const control = useSession(session, playing, stop)

  const play = useCallback(async () => {
    setError('')
    setPlaying(true)
    setHasPlayed(true)
    control.current?.onPlay()
    let lastTempo: number | null = null
    try {
      const voiceKeys = pattern.voice && roundKeys(pattern.voice, start.voice.range, moves)
      let pass = 0
      audio().setTone(pattern.piano || pattern.voice ? 'piano' : neckOf(pattern) === GUITAR ? tone : 'bass')
      const started = await audio().loop(() => {
        record(coach.settle())
        if (control.current?.due) return null
        // A new speed gets a bar of clicks to settle into.
        const countIn = lastTempo === null ? countInBars() : Number(coach.tempo !== lastTempo)
        lastTempo = coach.tempo
        pass++
        if (voiceKeys) return voicePass(pattern, coach.tempo, keyOf(voiceKeys, pass), isDemo(pass), pass === 1 ? countInBars() : 1)
        return dropBars(patternPass(pattern, coach.tempo, countIn), pass)
      }, [...pattern.notes.map((n) => ({ midi: pitchAt(n, neckOf(pattern)), ...(n.muted ? { muted: true } : {}) })), ...(pattern.drums?.hits ?? []), ...(pattern.piano ? pianoEvents(pattern.piano) : []),
        ...(voiceKeys ?? []).flatMap((key) => [...partIn(pattern.voice!, key), ...pattern.voice!.chord.map((step) => ({ midi: key + step }))])], stop)
      if (!started) setPlaying(false)
    } catch (e) {
      setPlaying(false)
      setError(errorText(e))
    }
  }, [coach, pattern, record, tone, stop, control, start, moves, dropBars])

  useEffect(() => {
    if (!playing) return
    audio().setAudible({ notes, clicks, ...(twoHands && { left }), ...(pattern.voice && { left: true }) })
    audio().setBand({ bass: 1, drums: Number(notes) })
  }, [playing, notes, left, twoHands, clicks, pattern])
  useEffect(() => audio().setVolume(volume), [volume])

  useEffect(() => {
    if (!playing) return
    let marked = 0
    const timer = setInterval(() => {
      const now = position()
      if (now && now.number > marked && now.beat >= now.lead) {
        marked = now.number
        const key = pattern.voice && !isDemo(now.number) ? keyOf(roundKeys(pattern.voice, start.voice.range, moves), now.number) : undefined
        recorder.mark(now.tempo, performance.now() - ((now.beat - now.lead) * 60_000) / now.tempo, key)
      }
      setCountdown(now && now.beat < now.lead ? Math.ceil(now.lead - now.beat) : 0)
    }, 40)
    return () => { clearInterval(timer); setCountdown(0) }
  }, [playing, pattern, start, moves])

  const changeTempo = (value: number) => {
    const next = clampTempo(value)
    if (next === coach.tempo) return
    record(coach.setTempo(next))
    setPending(null)
    setTempo(next)
    saveTempo(next)
    setMessage(playing ? `Changing to ${next} BPM on the next repeat` : '')
  }

  /** This time through has a score from the user, which counts instead of the automatic one. */
  const byHand = useRef(false)
  const rate = useCallback((score: number) => {
    if (!hasPlayed) return
    byHand.current = playing
    setMessage('')
    coach.rate(score)
    if (playing) setPending(score)
    else record(coach.settle())
  }, [coach, hasPlayed, playing, record])

  const scoreWith = useCallback((score: number, playedAt: number) => {
    // The first time through after a change of tempo was begun at the old one, and does not count for the new.
    const scored = byHand.current
    byHand.current = false
    if (scored || coach.pending !== null || playedAt !== coach.tempo) return
    setMessage('')
    coach.rate(score)
    record(coach.settle())
  }, [coach, record])
  const { onBars, barsOf } = dropOut
  /** Playing without the beat is harder, so it is left to the user to score it. */
  const scorePass = useCallback((passScore: Timing, playedAt: number, pass: number) => {
    if (barsOf(pass)?.includes(true)) byHand.current = false
    else scoreWith(ratePass(passScore), playedAt)
  }, [scoreWith, barsOf])
  const onChecked = ({ number, tempo: playedAt, bars, notes: played }: CheckedPass) => {
    onBars(number, bars)
    const quiet = barsOf(number)
    log.add(playedAt, played.map(({ beat, late, groups }) => ({ late, groups: quiet ? [...groups, barGroup(quiet[Math.floor(beat / pattern.beatsPerBar + 1e-6)] === true)] : groups })))
  }
  const pads = useDrumPads(pattern, playing, position, scorePass, onChecked)
  const keysInput = usePianoInput(pattern, playing, position, scorePass, onChecked)
  const stringPanel = useStringInput(pattern, playing, position, scorePass, onChecked)
  useKeyDown((e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || isTyping(e.target)) return
    if (pads.onKey(e)) return
    const score = keys[e.code]
    if (e.code === 'Space') {
      if (playing) stop()
      else void play()
    } else if (score !== undefined) rate(score)
    else return
    e.preventDefault()
  })

  const changeAuto = (next: AutoTempo) => {
    coach.auto = next
    setAuto(next)
    repository.savePreference(profileId, 'autoTempo', next).catch(report)
  }
  const changes = parseChordChangeId(pattern.id)
  const spec = parseScalePatternId(pattern.id)
  const [strum] = useState(() => parseStrumId(pattern.id))
  const shapes = changes?.shapes ?? strum?.shapes ?? parsePickId(pattern.id)?.shapes

  return (
    <>
      <PlayerControls playing={playing} stopName="Stop" onToggle={() => (playing ? stop() : void play())}
        tempo={{ value: tempo, unit: 'BPM', min: MIN_TEMPO, max: MAX_TEMPO, onChange: changeTempo }}
        record={recording.button}
        rating={{ keys, disabled: !hasPlayed, pending, coach, onRate: rate }}
        info={<span role="status">{countdown > 0 ? <Countdown left={countdown} beatsPerBar={pattern.beatsPerBar} /> : dropOut.status ?? message}</span>} />
      <RecordingPanel recording={recording} name={pattern.name} playing={playing} voice={pattern.voice} />
      <Panel id="sound" title="Sound and metronome"><div className="row">
        <label><input type="checkbox" checked={clicks} onChange={(e) => setClicks(e.target.checked)} /> Metronome</label>
        <label><input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> {pattern.drums ? 'Play the drums' : twoHands ? 'Play the right hand' : pattern.voice ? 'Play the notes while I sing' : 'Play the notes'}</label>
        {twoHands && <label><input type="checkbox" checked={left} onChange={(e) => setLeft(e.target.checked)} /> Play the left hand</label>}
        <CountInLength />
        {!pattern.voice && dropOut.choice}
        <label>Volume{' '}<input type="range" min={0} max={1} step={0.05} value={volume}
          onChange={(e) => setVolume(Number(e.target.value))} /></label>
        {pattern.drums && <DrumSounds />}
        {!pattern.drums && !pattern.piano && !pattern.voice && neckOf(pattern) === GUITAR && <label>Sound{' '}
          <select value={tone} onChange={(e) => {
            stop()
            setTone(e.target.value as Tone)
            repository.saveTone(e.target.value as Tone).catch(report)
            e.target.blur()
          }}>
            {TONES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>}
      </div></Panel>
      {pattern.about && <p>{pattern.about}</p>}
      {shapes && shapes.length > 0 && <ChordBoxes shapes={shapes} />}
      {pattern.voice ? <VoiceRounds pattern={pattern} part={pattern.voice} range={start.voice.range} moves={moves} playing={playing} position={position}
        onMoves={(next) => {
          stop()
          setMoves(next)
          repository.savePreference(profileId, 'voiceMoves', next).catch(report)
        }} onRound={(results, tolerance, playedAt) => scoreWith(rateRound(results, tolerance), playedAt)} />
        : strum ? <StrumView pattern={pattern} strumming={strum} position={shownPosition} /> : <TabView pattern={pattern} position={shownPosition} />}
      {pattern.piano && <>
        <PianoKeys pattern={pattern} part={pattern.piano} position={shownPosition} pressed={keysInput.pressed} />
        <p className="hint">Fingers count from the thumb (1) to the little finger (5). {twoHands && 'On the keys, blue is the right hand and orange the left.'}</p>
      </>}
      {neckOf(pattern) !== GUITAR && <p className="hint">{bassLegend(pattern)}</p>}
      {pattern.drums && <DrumLegend part={pattern.drums} />}
      {pattern.drums && <Panel id="drum-key" title="Change where drums are written" open={false}><DrumKeyEditor /></Panel>}
      {pads.panel}
      {keysInput.panel}
      {stringPanel}
      {dropOut.note}
      {dropOut.result}
      <RatingRow keys={keys} disabled={!hasPlayed} pending={pending} recent={recent} coach={coach} onRate={rate} />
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
