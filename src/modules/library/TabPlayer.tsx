import type { AlphaTabApi, model } from '@coderline/alphatab'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { choiceKey, hasStrings, INSTRUMENTS, type InstrumentId } from '../../core/instrument'
import { isFor, parseBars, trackOf, withTrack, type BarRange } from '../../core/library/media'
import { PERCENT } from '../../core/technique/coach'
import { CountInLength, Countdown, countInBars } from '../../ui/countIn'
import { useNarrow, useTouch } from '../../ui/device'
import { Panel } from '../../ui/Panel'
import { useInstrument } from '../../ui/instrument'
import { audio, errorText, recorder, repository, stopAudio } from '../../ui/services'
import { useSession } from '../practice/session'
import { PlayerControls } from '../practice/PlayerControls'
import { RecordingPanel } from '../recording/RecordingPanel'
import { useRecording } from '../recording/useRecording'
import { useSongCheck } from '../listen/useSongCheck'
import { LinkedFile } from './LinkedFile'
import type { PlayerProps } from './MediaPlayer'
import { PracticePanel } from './PracticePanel'
import { useDrumKey } from '../../ui/drumKey'
import { applyDrumKey, bestTrack, isTab, loadAlphaTab, loadScore, trackName } from './tabFile'
import { ratingOf, usePractice, usePracticeKeys } from './usePractice'
import { VolumeSlider } from './VolumeSlider'

type CountIn = 'every' | 'start' | 'never'
type Notation = 'tab' | 'both' | 'notes'
/** Whether drums are written as in the user's drum key or as in the file */
type DrumsAs = 'key' | 'file'
/** Tab says nothing to a pianist or singer, so their choice is kept apart. */
const notationKey = (instrument: InstrumentId) => (hasStrings(instrument) ? 'tabNotation' : choiceKey(instrument, 'tabNotation'))
interface Mix { mute: number[]; solo: number[] }

/**
 * alphaTab passes its sound through the UI thread. This much is kept in reserve, so that a busy
 * moment does not drop beats. Changes to the sound take about as long to be heard.
 */
const BUFFER_MS = 1200
const CLICK_VOLUME = 0.8
/** Milliseconds from starting alphaTab until its first click is heard, as measured. The very first time it takes a little longer. */
const START_MS = 56

/** The beats of a bar as they are counted, and how long one takes in milliseconds at the original speed */
function beatsIn(score: model.Score, bar: number): { beats: number; ms: number } {
  const { timeSignatureNumerator: beats, timeSignatureDenominator: unit } = score.masterBars[bar - 1]!
  const bpm = score.masterBars.slice(0, bar).findLast((b) => b.tempoAutomations.length > 0)?.tempoAutomations.at(-1)!.value ?? score.tempo
  return { beats, ms: (60_000 / bpm) * (4 / unit) }
}

export function TabPlayer(props: PlayerProps) {
  const { source } = props.item
  if (source.type !== 'tab') return null
  return (
    <LinkedFile fileId={source.fileId} name={source.name} type="tab">
      {(path) => <Player key={path} {...props} path={path} />}
    </LinkedFile>
  )
}

function Player({ profileId, item, start, autoPlay, path, onItemSaved, onStarted, onFinished, onLickMade, session }: PlayerProps & { path: string }) {
  const instrument = useInstrument()
  const practice = usePractice(profileId, item, start, onStarted)
  const { itemId, speed, settle, setHasPlayed, setMessage, setError, addSeconds, report } = practice
  const box = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [api, setApi] = useState<AlphaTabApi>()
  const [score, setScore] = useState<model.Score>()
  const [ready, setReady] = useState(false)
  const [renders, setRenders] = useState(0)
  const [track, setTrack] = useState(trackOf(item, instrument))
  const [notation, setNotation] = useState<Notation>()
  const [drumsAs, setDrumsAs] = useState<DrumsAs>('key')
  const library = useRef<Awaited<ReturnType<typeof loadAlphaTab>>>(undefined)
  const [mix, setMix] = useState<Mix>({ mute: [], solo: [] })
  const [metronome, setMetronome] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(item.kind !== 'song')
  const [countIn, setCountIn] = useState<CountIn>(item.kind === 'lick' ? 'every' : 'start')
  const [fromText, setFromText] = useState(item.bars ? String(item.bars.from) : '')
  const [toText, setToText] = useState(item.bars ? String(item.bars.to) : '')
  const [now, setNow] = useState({ bar: 1, bpm: 0 })
  /** The bar that was last tapped, until playing moves on */
  const [tapped, setTapped] = useState<number>()
  const here = tapped ?? now.bar
  const touch = useTouch()
  const scale = useNarrow() ? 0.85 : 1
  const passes = useRef(0)
  const recording = useRecording({ profileId, module: item.kind, itemId: practice.itemId, unit: '%', tempo: speed, playing })
  /** The next sign of movement is where a time through begins, for the recording */
  const beginning = useRef(false)
  /** Bars of clicks before alphaTab counts the last one itself */
  const [counting, setCounting] = useState<{ left: number; beats: number }>()
  const timers = useRef<number[]>([])
  const stopCounting = useCallback(() => {
    if (timers.current.length === 0) return
    for (const t of timers.current) clearTimeout(t)
    timers.current = []
    stopAudio()
    setCounting(undefined)
  }, [])
  useEffect(() => stopCounting, [stopCounting])
  const pause = useCallback(() => { stopCounting(); api?.pause() }, [api, stopCounting])
  const control = useSession(session, playing || counting !== undefined, pause)
  /** With how many bars of count-in to begin again as soon as the player has stopped */
  const restart = useRef<number | null>(null)

  const total = score?.masterBars.length ?? 0
  const section = useMemo((): { bars: BarRange | null; problem: string } => {
    try {
      return { bars: total ? parseBars(fromText, toText, total) : null, problem: '' }
    } catch (e) {
      return { bars: null, problem: errorText(e) }
    }
  }, [fromText, toText, total])
  const from = section.bars?.from
  const to = section.bars?.to

  // Open the file.
  const { key: drumKey } = useDrumKey()
  const savedTrack = useRef(trackOf(item, instrument))
  useEffect(() => {
    let closed = false
    let created: AlphaTabApi | undefined
    const open = async () => {
      const [at, loaded, view, savedMix, click, drums] = await Promise.all([
        loadAlphaTab(), loadScore(path), repository.preference<Notation>(profileId, notationKey(instrument), hasStrings(instrument) ? 'tab' : 'notes'),
        repository.preference<Mix>(profileId, `mix/${itemId}`, { mute: [], solo: [] }),
        repository.preference(profileId, 'tabMetronome', false),
        repository.preference<DrumsAs>(profileId, 'tabDrums', 'key'),
      ])
      if (closed) return
      library.current = at
      created = new at.AlphaTabApi(box.current!, {
        core: { fontDirectory: '/font/' },
        player: {
          playerMode: at.PlayerMode.EnabledSynthesizer, soundFont: '/soundfont/sonivox.sf3', bufferTimeInMilliseconds: BUFFER_MS,
          scrollElement: scroller.current!, enablePlaybackRangeSelection: false, enableSeekToClick: false,
        },
      })
      created.error.on((e) => { if (!closed) setError(e.message) })
      created.playerReady.on(() => { if (!closed) setReady(true) })
      created.postRenderFinished.on(() => { if (!closed) setRenders((n) => n + 1) })
      setScore(loaded)
      setTrack(savedTrack.current !== undefined && loaded.tracks[savedTrack.current] ? savedTrack.current : bestTrack(loaded, instrument))
      setNotation(view)
      setDrumsAs(drums)
      setMix(savedMix)
      setMetronome(click)
      setNow({ bar: 1, bpm: loaded.tempo })
      setApi(created)
    }
    open().catch((e: unknown) => { if (!closed) setError(errorText(e)) })
    return () => {
      closed = true
      created?.destroy()
    }
  }, [path, profileId, itemId, instrument, setError])

  // Show the chosen part.
  useEffect(() => {
    if (!api || !score || track === undefined || !notation) return
    for (const staff of score.tracks[track]!.staves) {
      if (!isTab(staff)) continue
      staff.showTablature = notation !== 'notes'
      staff.showStandardNotation = notation !== 'tab'
    }
    applyDrumKey(library.current!, score, drumsAs === 'key' ? drumKey : null)
    api.settings.display.scale = scale
    api.updateSettings()
    api.renderScore(score, [track])
  }, [api, score, track, notation, scale, drumsAs, drumKey])

  useEffect(() => { if (api) api.playbackSpeed = speed / 100 }, [api, speed])
  useEffect(() => { if (api) api.metronomeVolume = metronome ? CLICK_VOLUME : 0 }, [api, metronome])
  useEffect(() => { if (api) api.isLooping = (session ? !session.due && session.plays === null : loop) && countIn !== 'every' }, [api, loop, countIn, session])
  useEffect(() => {
    if (!api || !score || !ready) return
    score.tracks.forEach((t, i) => {
      api.changeTrackMute([t], mix.mute.includes(i))
      api.changeTrackSolo([t], mix.solo.includes(i))
    })
  }, [api, score, ready, mix])

  // The section to play. Setting it also moves the player to its start.
  useEffect(() => {
    if (!api || !score || !ready) return
    const cache = api.tickCache
    api.playbackRange = cache && from && to
      ? { startTick: cache.getMasterBarStart(score.masterBars[from - 1]!), endTick: cache.getMasterBar(score.masterBars[to - 1]!).end }
      : null
  }, [api, score, ready, from, to])

  const highlight = useCallback((first: number, last: number) => {
    const bars = score!.tracks[track!]!.staves[0]!.bars
    const start = bars[first - 1]!.voices[0]!.beats[0]
    const end = bars[last - 1]!.voices[0]!.beats.at(-1)
    if (start && end) api!.highlightPlaybackRange(start, end)
  }, [api, score, track])
  useEffect(() => {
    if (!api || !score || track === undefined || renders === 0) return
    if (from && to) highlight(from, to)
    else api.clearPlaybackRangeHighlight()
  }, [api, score, track, renders, from, to, highlight])

  // Click to move, drag to choose bars.
  useEffect(() => {
    if (!api || !score) return
    let first: model.Beat | undefined
    let last: model.Beat | undefined
    const barOf = (beat: model.Beat) => beat.voice.bar.index + 1
    const off = [
      api.beatMouseDown.on((beat) => { first = last = beat }),
      api.beatMouseMove.on((beat) => {
        if (!first || beat === last) return
        last = beat
        highlight(Math.min(barOf(first), barOf(beat)), Math.max(barOf(first), barOf(beat)))
      }),
      api.beatMouseUp.on(() => {
        if (!first || !last) return
        if (first === last) {
          setTapped(barOf(first))
          const tick = api.tickCache?.getBeatStart(first) ?? 0
          const range = api.playbackRange
          if (!range || (tick >= range.startTick && tick < range.endTick)) api.tickPosition = tick
          else setMessage('That is outside the chosen bars.')
        } else {
          setFromText(String(Math.min(barOf(first), barOf(last))))
          setToText(String(Math.max(barOf(first), barOf(last))))
        }
        first = last = undefined
      }),
    ]
    return () => off.forEach((stop) => stop())
  }, [api, score, highlight, setMessage])

  const play = useCallback((bars: number) => {
    if (!api || !score) return
    stopCounting()
    const begin = () => {
      timers.current = []
      setCounting(undefined)
      api.countInVolume = bars > 0 ? CLICK_VOLUME : 0
      api.play()
      beginning.current = true
    }
    setHasPlayed(true)
    if (bars <= 1) return begin()
    const at = api.tickCache?.masterBars.findLast((b) => b.start <= api.tickPosition)?.masterBar.index ?? 0
    const { beats, ms } = beatsIn(score, at + 1)
    const beatMs = (ms * 100) / speed
    const clicks = Array.from({ length: (bars - 1) * beats }, (_, beat) => ({ beat, click: beat % beats === 0 ? 'accent' as const : 'beat' as const, countIn: true }))
    const later = (when: number, then: () => void) => { timers.current.push(window.setTimeout(then, when - performance.now())) }
    timers.current = [0]
    setCounting({ left: bars * beats, beats })
    audio().play(clicks, 60_000 / beatMs).then((playback) => {
      if (!playback || timers.current.length === 0) return
      const first = playback.lastOnset - (clicks.length - 1) * beatMs
      clicks.forEach((c) => later(first + c.beat * beatMs, () => setCounting({ left: bars * beats - c.beat, beats })))
      later(first + clicks.length * beatMs - START_MS, begin)
    }, (e: unknown) => { stopCounting(); setError(errorText(e)) })
  }, [api, score, speed, setHasPlayed, setError, stopCounting])

  /** Goes back to the start of the section and plays from there. */
  const playFromStart = useCallback((bars: number) => {
    stopCounting()
    restart.current = bars
    api?.stop()
  }, [api, stopCounting])

  useEffect(() => {
    if (!api) return
    const off = [
      api.playerFinished.on(() => {
        const changed = settle()
        beginning.current = true
        const limits = control.current
        passes.current++
        const again = !limits ? loop : limits.plays === null ? !limits.due : passes.current < limits.plays
        if (!again) {
          onFinished?.()
          if (limits) {
            // It may already have been set to repeat before the time was up.
            if (api.isLooping) api.stop()
            limits.onDone()
          }
        }
        // A new speed always gets a count-in, as in Technique.
        else if (countIn === 'every') restart.current = 1
        else if (changed) playFromStart(1)
        else if (limits && limits.plays !== null) restart.current = 0
      }),
      api.playerStateChanged.on((e) => {
        const next = restart.current
        if (e.stopped && next !== null) {
          restart.current = null
          play(next)
        } else setPlaying(e.state === 1)
      }),
      api.playerPositionChanged.on((e) => {
        // The last notes may ring on slightly past the end of the section.
        const tick = Math.min(e.currentTick, (api.playbackRange?.endTick ?? Infinity) - 1)
        const bar = api.tickCache?.masterBars.find((b) => tick >= b.start && tick < b.end)
        if (!bar) return
        if (beginning.current && api.playerState === 1) {
          beginning.current = false
          recorder.mark(practice.coach.tempo)
        }
        const next = { bar: bar.masterBar.index + 1, bpm: Math.round(e.modifiedTempo) }
        if (api.playerState === 1) setTapped(undefined)
        setNow((old) => (old.bar === next.bar && old.bpm === next.bpm ? old : next))
      }),
    ]
    return () => off.forEach((stop) => stop())
  }, [api, loop, countIn, settle, onFinished, play, playFromStart, control, practice.coach])

  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => addSeconds(1), 1000)
    return () => clearInterval(timer)
  }, [playing, addSeconds])

  const check = useSongCheck({
    api, score, track, bars: section.bars, instrument, playing, speed, wanted: item.kind !== 'improv',
    onPass: (timing, playedAt) => {
      // A new speed always gets a count-in.
      if (practice.scoreWith(timing, playedAt) && api?.playerState === 1) playFromStart(1)
    },
    onBar: (bar) => { setFromText(String(bar)); setToText(String(bar)) },
  })

  const usable = ready && !section.problem
  const toggle = useCallback(() => {
    if (!api || !usable) return
    if (playing || counting) pause()
    else {
      control.current?.onPlay()
      play(countIn === 'never' ? 0 : countInBars())
    }
  }, [api, usable, playing, counting, pause, play, countIn, control])
  usePracticeKeys(practice, playing, toggle, check.onKey)

  const wantsPlay = useRef(autoPlay)
  useEffect(() => {
    if (!usable || !wantsPlay.current) return
    wantsPlay.current = false
    play(countIn === 'never' ? 0 : countInBars())
  }, [usable, play, countIn])

  const setVolume = useCallback((volume: number) => { if (api) api.masterVolume = volume }, [api])
  const changeMix = (part: keyof Mix, index: number, on: boolean) => {
    const next = { ...mix, [part]: on ? [...mix[part], index] : mix[part].filter((i) => i !== index) }
    setMix(next)
    repository.savePreference(profileId, `mix/${itemId}`, next).catch(report)
  }
  const changeTrack = (index: number) => {
    setTrack(index)
    repository.saveMedia(withTrack(item, instrument, index)).then(onItemSaved, report)
  }
  /** For any instrument, without having to switch to it */
  const changeTrackFor = (other: InstrumentId, index: number) => {
    if (other === instrument) changeTrack(index)
    else repository.saveMedia(withTrack(item, other, index)).then(onItemSaved, report)
  }
  const players = INSTRUMENTS.filter((i) => isFor(item, i.id))
  const changeNotation = (next: Notation) => {
    setNotation(next)
    repository.savePreference(profileId, notationKey(instrument), next).catch(report)
  }
  const saveBars = () => {
    repository.saveMedia({ ...item, bars: section.bars }).then((saved) => {
      onItemSaved(saved)
      setMessage('Bars saved')
    }, report)
  }
  const makeLick = () => {
    const at = Date.now()
    repository.saveMedia({
      ...withTrack(item, instrument, track!), instruments: [instrument], id: crypto.randomUUID(), kind: 'lick', title: `${item.title} (${from === to ? `bar ${from}` : `bars ${from}–${to}`})`,
      bars: section.bars, parentId: item.id, createdAt: at, updatedAt: at,
    }).then((lick) => onLickMade?.(lick), report)
  }
  const barsChanged = from !== item.bars?.from || to !== item.bars?.to
  const hasDrums = score && track !== undefined && score.tracks[track]!.staves.some((s) => s.isPercussion)
  const hasTab = score && track !== undefined && score.tracks[track]!.staves.some(isTab)

  return (
    <>
      {practice.error && <p role="alert" className="error">{practice.error}</p>}
      <PlayerControls playing={playing || counting !== undefined} stopName="Pause" disabled={!usable} onToggle={toggle}
        onRestart={() => {
          control.current?.onPlay()
          playFromStart(countIn === 'never' ? 0 : countInBars())
        }}
        tempo={{ value: speed, unit: '%', min: PERCENT.min, max: PERCENT.max, onChange: practice.changeSpeed }}
        record={recording.button}
        rating={ratingOf(practice, playing)}
        info={<>
          <span data-testid="now">Bar {now.bar} of {total || '…'}{now.bpm > 0 && ` · ${playing ? now.bpm : Math.round((score!.tempo * speed) / 100)} BPM`}</span>
          <span role="status">{counting ? <Countdown left={counting.left} beatsPerBar={counting.beats} /> : practice.message}</span>
        </>} />
      <RecordingPanel recording={recording} name={item.title} playing={playing} />
      {check.panel}
      <Panel id="section" title={<>Bars and playback{from && to && <span className="hint"> {from === to ? `bar ${from}` : `bars ${from}–${to}`}</span>}</>}>
      <div className="row">
        <label>Bars <input className="bar" aria-label="From bar" inputMode="numeric" value={fromText} placeholder="1"
          onChange={(e) => setFromText(e.target.value)} /></label>
        <label>to <input className="bar" aria-label="To bar" inputMode="numeric" value={toText} placeholder={total ? String(total) : 'end'}
          onChange={(e) => setToText(e.target.value)} /></label>
        {(fromText || toText) && <button onClick={() => { setFromText(''); setToText('') }}>Whole song</button>}
        {barsChanged && !section.problem && <button onClick={saveBars}>Save these bars</button>}
        {onLickMade && section.bars && <button onClick={makeLick}>Send these bars to Licks</button>}
        {touch ? (
          <>
            <button disabled={!total} onClick={() => setFromText(String(here))}>Start at bar {here}</button>
            <button disabled={!total} onClick={() => setToText(String(here))}>End at bar {here}</button>
            <span className="hint">Tap a bar in the music, then use these buttons.</span>
          </>
        ) : <span className="hint">Drag across the music to choose bars, or click to move there.</span>}
      </div>
      <div className="row">
        {!session && <label><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Repeat</label>}
        <label>Count-in{' '}
          <select value={countIn} onChange={(e) => setCountIn(e.target.value as CountIn)}>
            <option value="every">Before every repeat</option><option value="start">Only at the start</option><option value="never">Never</option>
          </select>
        </label>
        {countIn !== 'never' && <CountInLength />}
        <label><input type="checkbox" checked={metronome} onChange={(e) => {
          setMetronome(e.target.checked)
          repository.savePreference(profileId, 'tabMetronome', e.target.checked).catch(report)
        }} /> Metronome</label>
        {hasTab && (
          <label>Show{' '}
            <select value={notation} onChange={(e) => changeNotation(e.target.value as Notation)}>
              <option value="tab">Tab</option><option value="both">Tab and notation</option><option value="notes">Notation</option>
            </select>
          </label>
        )}
        {hasDrums && (
          <label>Drums written{' '}
            <select value={drumsAs} onChange={(e) => {
              const next = e.target.value as DrumsAs
              setDrumsAs(next)
              repository.savePreference(profileId, 'tabDrums', next).catch(report)
            }}>
              <option value="key">As in my drum key</option><option value="file">As in the file</option>
            </select>
          </label>
        )}
        <VolumeSlider key={api ? 'ready' : 'loading'} onChange={setVolume} />
      </div>
      </Panel>
      {section.problem && <p role="alert" className="error">{section.problem}</p>}
      {!api && !practice.error && <p>Loading…</p>}
      <div className="score" ref={scroller}><div ref={box} /></div>
      {score && (
        <Panel id="tracks" title={<>Tracks<span className="hint"> {trackName(score, track!)}</span></>} open={score.tracks.length > 1}>
          <table className="tracks"><thead><tr><th>Show</th><th>Track</th><th>Mute</th><th>Solo</th></tr></thead><tbody>
            {score.tracks.map((_, i) => {
              const name = trackName(score, i)
              return (
                <tr key={i}>
                  <td><input type="radio" name="track" aria-label={`Show ${name}`} checked={i === track} onChange={() => changeTrack(i)} /></td>
                  <td>{name}</td>
                  {(['mute', 'solo'] as const).map((part) => (
                    <td key={part}><input type="checkbox" aria-label={`${part === 'mute' ? 'Mute' : 'Solo'} ${name}`}
                      checked={mix[part].includes(i)} onChange={(e) => changeMix(part, i, e.target.checked)} /></td>
                  ))}
                </tr>
              )
            })}
          </tbody></table>
          {score.tracks.length > 1 && (players.length > 1 || players[0]!.id !== instrument) && (
            <>
              <p>Each instrument opens on its own track:</p>
              <div className="fields">
                {players.map(({ id, name }) => {
                  const saved = id === instrument ? track! : trackOf(item, id)
                  return (
                    <label key={id}>{name}
                      <select aria-label={`Track for ${name.toLowerCase()}`} value={saved !== undefined && score.tracks[saved] ? saved : bestTrack(score, id)}
                        onChange={(e) => changeTrackFor(id, Number(e.target.value))}>
                        {score.tracks.map((_, i) => <option key={i} value={i}>{trackName(score, i)}</option>)}
                      </select>
                    </label>
                  )
                })}
              </div>
            </>
          )}
          <p className="hint">Mute a part to play it yourself. Changes to the sound take about a second to be heard.</p>
        </Panel>
      )}
      <PracticePanel practice={practice} playing={playing} improv={item.kind === 'improv'} />
    </>
  )
}
