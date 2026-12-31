import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { TONES, type Tone } from '../../audio/tones'
import { scalesFor } from '../../core/backing/advice'
import { arrange, backingPass, type Arrangement, type Backing } from '../../core/backing/backing'
import { PERCENT } from '../../core/technique/coach'
import { midiAt, NECKS } from '../../core/theory/fretboard'
import { COMMON_ROOTS } from '../../core/theory/notes'
import { CountInLength, Countdown, countInBars } from '../../ui/countIn'
import { DrumSounds } from '../../ui/DrumSounds'
import { Panel } from '../../ui/Panel'
import { choiceKey, hasStrings, type InstrumentId } from '../../core/instrument'
import { useInstrument } from '../../ui/instrument'
import { audio, currentAudio, errorText, recorder, repository, stopAudio } from '../../ui/services'
import type { PlayerProps } from '../library/MediaPlayer'
import { PracticePanel } from '../library/PracticePanel'
import { ratingOf, usePractice, usePracticeKeys } from '../library/usePractice'
import { VolumeSlider } from '../library/VolumeSlider'
import { PlayerControls } from '../practice/PlayerControls'
import { useSession } from '../practice/session'
import { RecordingPanel } from '../recording/RecordingPanel'
import { useRecording } from '../recording/useRecording'
import { ChordBoxes } from '../technique/ChordBox'
import { useDropOut } from '../technique/useDropOut'
import { BackingNeck } from './BackingNeck'

interface Mix { guitar: number; bass: number; drums: number }
const EVEN: Mix = { guitar: 1, bass: 1, drums: 1 }
/** Who plays bass or drums does not need them to be played. Improvising on guitar goes well over another one. */
const USUAL: Record<InstrumentId, Mix> = { guitar: EVEN, bass: { ...EVEN, bass: 0 }, drums: { ...EVEN, drums: 0 }, piano: EVEN, voice: EVEN }
const PARTS: readonly { id: keyof Mix; name: string }[] = [
  { id: 'guitar', name: 'Guitar' }, { id: 'bass', name: 'Bass' }, { id: 'drums', name: 'Drums' },
]
const position = () => currentAudio()?.position() ?? null

export function BackingPlayer(props: PlayerProps) {
  const { source } = props.item
  const backing = source.type === 'backing' ? source.backing : undefined
  const made = useMemo(() => {
    try {
      return backing && { arrangement: arrange(backing), error: '' }
    } catch (e) {
      return { arrangement: undefined, error: errorText(e) }
    }
  }, [backing])
  if (!backing || !made?.arrangement) return <p role="alert" className="error">{made?.error}</p>
  return <Player {...props} backing={backing} arrangement={made.arrangement} />
}

function Player({ profileId, item, start, autoPlay, onItemSaved, onStarted, onFinished, session, backing, arrangement }: PlayerProps & { backing: Backing; arrangement: Arrangement }) {
  const instrument = useInstrument()
  const mixKey = choiceKey(instrument, 'backingMix')
  const usual = USUAL[instrument]
  const practice = usePractice(profileId, item, start, onStarted)
  const { coach, speed, settle, setHasPlayed, setMessage, setError, addSeconds, report } = practice
  const [playing, setPlaying] = useState(false)
  const [mix, setMix] = useState<Mix>()
  const dropOut = useDropOut(profileId, backing.strum.beatsPerBar, playing)
  const { apply: dropBars } = dropOut
  const [tone, setTone] = useState<Tone>()
  const [clicks, setClicks] = useState(false)
  const [countdown, setCountdown] = useState(0)
  /** The chord that is heard now */
  const [current, setCurrent] = useState(-1)
  const recording = useRecording({ profileId, module: item.kind, itemId: practice.itemId, unit: '%', tempo: speed, playing })
  const bpm = item.bpm ?? 100
  const advice = useMemo(() => scalesFor(backing.progression), [backing.progression])

  useEffect(() => {
    let now = true
    Promise.all([repository.localSetting(mixKey, usual), repository.tone()]).then(([savedMix, savedTone]) => {
      if (now) { setMix(savedMix); setTone(savedTone) }
    }, report)
    return () => { now = false; stopAudio() }
  }, [report, mixKey, usual])

  const stop = useCallback(() => {
    stopAudio()
    setPlaying(false)
    settle()
  }, [settle])
  const control = useSession(session, playing, stop)

  const play = useCallback(async () => {
    if (!tone) return
    setError('')
    setPlaying(true)
    setHasPlayed(true)
    control.current?.onPlay()
    let lastSpeed: number | null = null
    let passes = 0
    try {
      audio().setTone(tone)
      const notes = [
        ...arrangement.pattern.notes.map((n) => ({ midi: midiAt(n), ...(n.muted ? { muted: true } : {}) })),
        ...arrangement.band.flatMap((e) => ('midi' in e ? [e] : [])),
      ]
      const started = await audio().loop(() => {
        settle()
        const limits = control.current
        if (limits && (limits.plays === null ? limits.due : passes >= limits.plays)) return null
        passes++
        const countIn = lastSpeed === null ? countInBars() : Number(coach.tempo !== lastSpeed)
        lastSpeed = coach.tempo
        return dropBars(backingPass(arrangement, (bpm * coach.tempo) / 100, countIn), passes)
      }, notes, () => {
        stop()
        onFinished?.()
        control.current?.onDone()
      })
      if (!started) setPlaying(false)
    } catch (e) {
      setPlaying(false)
      setError(errorText(e))
    }
  }, [arrangement, bpm, coach, control, dropBars, onFinished, setError, setHasPlayed, settle, stop, tone])

  const wantsPlay = useRef(autoPlay)
  useEffect(() => {
    if (!wantsPlay.current || !tone) return
    wantsPlay.current = false
    void play()
  }, [tone, play])
  const toggle = useCallback(() => { if (playing) stop(); else void play() }, [playing, play, stop])
  usePracticeKeys(practice, playing, toggle)

  useEffect(() => {
    if (!playing || !mix) return
    audio().setAudible({ notes: mix.guitar, clicks })
    audio().setBand(mix)
  }, [playing, mix, clicks])

  useEffect(() => {
    if (!playing) return
    let marked = 0
    let last = performance.now()
    const timer = setInterval(() => {
      const clock = performance.now()
      addSeconds((clock - last) / 1000)
      last = clock
      const now = position()
      const beat = now ? now.beat - now.lead : -1
      if (now && now.number > marked && beat >= 0) {
        marked = now.number
        recorder.mark(coach.tempo, clock - (beat * 60_000) / now.tempo)
      }
      setCountdown(now && beat < 0 ? Math.ceil(-beat) : 0)
      setCurrent(beat < 0 ? -1 : arrangement.chords.findLastIndex((c) => c.beat <= beat))
    }, 30)
    return () => { clearInterval(timer); setCountdown(0); setCurrent(-1) }
  }, [playing, arrangement, coach, addSeconds])

  const changeKey = (key: string) => {
    if (playing) stop()
    const next = { ...backing, key }
    // A name that ends in the key follows it; any other name is the user's.
    const title = item.title.endsWith(` in ${backing.key}`) ? item.title.slice(0, -backing.key.length) + key : item.title
    repository.saveMedia({ ...item, title, source: { type: 'backing', backing: next } }).then(onItemSaved, report)
  }
  const changeMix = (part: Partial<Mix>) => {
    const next = { ...usual, ...mix, ...part }
    setMix(next)
    repository.saveLocalSetting(mixKey, next).catch(report)
  }
  const { beatsPerBar } = backing.strum
  // Before playing, the first chord is the one to get ready for.
  const chord = arrangement.chords[Math.max(0, current)]!
  return (
    <>
      {practice.error && <p role="alert" className="error">{practice.error}</p>}
      <PlayerControls playing={playing} stopName="Stop" disabled={!tone} onToggle={toggle}
        tempo={{ value: speed, unit: '%', min: PERCENT.min, max: PERCENT.max, onChange: (value) => {
          practice.changeSpeed(value)
          if (playing) setMessage(`Changing to ${Math.round((bpm * coach.tempo) / 100)} BPM on the next repeat`)
        } }}
        record={recording.button} rating={ratingOf(practice, playing)}
        info={<><span>{Math.round((bpm * speed) / 100)} BPM</span>{' '}
          <span role="status">{countdown > 0 ? <Countdown left={countdown} beatsPerBar={beatsPerBar} /> : dropOut.status ?? practice.message}</span></>} />
      <div className="backing-chords" role="group" aria-label="Chords">
        {arrangement.chords.map((c, i) => (
          <span key={c.beat} className={`${i === current ? 'on' : ''} ${c.beat % beatsPerBar === 0 ? '' : 'inside'}`}>
            <strong>{c.name}</strong><small>{c.numeral}</small></span>
        ))}
      </div>
      <RecordingPanel recording={recording} name={item.title} playing={playing} />
      <Panel id="backing-sound" title="Key and sound">
        <div className="row">
          <label>Key{' '}
            <select aria-label="Key" value={backing.key} onChange={(e) => changeKey(e.target.value)}>{COMMON_ROOTS.map((r) => <option key={r}>{r}</option>)}</select>
          </label>
          <label>Guitar sound{' '}
            <select value={tone ?? 'pluck'} onChange={(e) => {
              if (playing) stop()
              setTone(e.target.value as Tone)
              repository.saveTone(e.target.value as Tone).catch(report)
              e.target.blur()
            }}>{TONES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          </label>
          <DrumSounds />
          <CountInLength />
          {dropOut.choice}
          <label><input type="checkbox" checked={clicks} onChange={(e) => setClicks(e.target.checked)} /> Metronome</label>
          <VolumeSlider onChange={(volume) => audio().setVolume(volume)} />
        </div>
        <div className="row">
          {PARTS.map((p) => (
            <label key={p.id}>{p.name}{' '}
              <input type="range" min={0} max={1.5} step={0.05} value={mix?.[p.id] ?? 1} onChange={(e) => changeMix({ [p.id]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
      </Panel>
      <PracticePanel practice={practice} playing={playing} improv={item.kind === 'improv'} />
      {instrument !== 'drums' && <BackingNeck neck={hasStrings(instrument) ? NECKS[instrument] : undefined} keyNote={backing.key} advice={advice} chord={chord} />}
      {instrument === 'guitar' && <Panel id="backing-shapes" title="Chord shapes" open={false}><ChordBoxes shapes={arrangement.shapes} /></Panel>}
    </>
  )
}
