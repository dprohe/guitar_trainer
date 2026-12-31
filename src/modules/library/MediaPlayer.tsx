import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { checkSection, formatTime, parseTime, type MediaItem } from '../../core/library/media'
import { PERCENT } from '../../core/technique/coach'
import { Panel } from '../../ui/Panel'
import { useInstrument } from '../../ui/instrument'
import { StartWait, startWait } from '../../ui/countIn'
import { audio, errorText, recorder, repository } from '../../ui/services'
import { PlayerControls } from '../practice/PlayerControls'
import { useSession, type SessionControl } from '../practice/session'
import { RecordingPanel } from '../recording/RecordingPanel'
import { useRecording } from '../recording/useRecording'
import { AudioDeck } from './AudioDeck'
import type { Deck, DeckEvents } from './deck'
import { PositionBar } from './PositionBar'
import { PracticePanel } from './PracticePanel'
import { ratingOf, usePractice, usePracticeKeys, type PlayerStart } from './usePractice'
import { YouTubeDeck } from './YouTubeDeck'

export interface PlayerProps {
  profileId: string
  item: MediaItem
  start: PlayerStart
  /** Start playing as soon as the recording is ready */
  autoPlay: boolean
  onItemSaved: (item: MediaItem) => void
  /** Called when it plays for the first time */
  onStarted: () => void
  /** Called when a recording that does not repeat has reached its end */
  onFinished?: () => void
  onLickMade?: ((lick: MediaItem) => void) | undefined
  session?: SessionControl | undefined
}

const TICK_MS = 25
/** The last seconds before it starts can be heard, so that nobody has to look at the screen. */
const HEARD = 3
/** Moving further than this between two looks at the clock means that the player was moved by hand */
const JUMP = 1
export function MediaPlayer({ profileId, item, start, autoPlay, onItemSaved, onStarted, onFinished, onLickMade, session }: PlayerProps) {
  const instrument = useInstrument()
  const practice = usePractice(profileId, item, start, onStarted)
  const { coach, speed, hasPlayed, settle, setHasPlayed, setMessage, setError, addSeconds, report } = practice
  const [realRate, setRealRate] = useState<number>()
  const [deck, setDeck] = useState<Deck>()
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(item.kind !== 'song')
  const [gap, setGap] = useState(item.kind === 'lick' ? 1 : 0)
  const [startText, setStartText] = useState(item.start === null ? '' : formatTime(item.start))
  const [endText, setEndText] = useState(item.end === null ? '' : formatTime(item.end))
  const [now, setNow] = useState(0)
  const recording = useRecording({ profileId, module: item.kind, itemId: practice.itemId, unit: '%', tempo: speed, playing })
  const passes = useRef(0)

  /** Things the timer reads; they change without needing a new timer. */
  const live = useRef({ waiting: false, seeking: 0, ended: false, wantsPlay: autoPlay,
    /** Position at the last look */
    last: 0,
    /** Moved by hand while paused, so playing starts right there */
    moved: false,
    /** Moved past the end of the section, so playing goes on to the end of the recording */
    beyond: false,
  })
  const gapTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** Seconds until it starts */
  const [counting, setCounting] = useState(0)
  const countTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const section = useMemo(() => {
    try {
      const [from, to] = [parseTime(startText), parseTime(endText)]
      checkSection(from, to)
      return { from, to, problem: '' }
    } catch (e) {
      return { from: null, to: null, problem: errorText(e) }
    }
  }, [startText, endText])

  useEffect(() => () => { clearTimeout(gapTimer.current); clearTimeout(countTimer.current) }, [])
  const stopCounting = useCallback(() => {
    clearTimeout(countTimer.current)
    setCounting(0)
  }, [])

  const halt = useCallback(() => {
    clearTimeout(gapTimer.current)
    stopCounting()
    live.current.waiting = false
    deck?.pause()
    setPlaying(false)
  }, [deck, stopCounting])
  const control = useSession(session, playing || counting > 0, halt)

  const run = useCallback((target: Deck, fromStart: boolean) => {
    live.current.waiting = false
    live.current.ended = false
    live.current.moved = false
    live.current.beyond = !fromStart && section.to !== null && target.time() >= section.to
    if (fromStart) {
      live.current.seeking = performance.now()
      target.seek(section.from ?? 0)
    }
    target.setRate(coach.tempo / 100)
    target.play()
    recorder.mark(coach.tempo)
    setPlaying(true)
    setHasPlayed(true)
  }, [coach, section, setHasPlayed])

  /** Plays after the wait that was chosen. `fromStart` is asked at the end of it, because the position may change meanwhile. */
  const begin = (target: Deck, fromStart: () => boolean) => {
    stopCounting()
    setHasPlayed(true)
    const step = (left: number) => {
      setCounting(left)
      if (left === 0) return run(target, fromStart())
      if (left <= HEARD) audio().play([{ beat: 0, click: left === 1 ? 'accent' : 'beat', countIn: true }], 60).catch(console.error)
      countTimer.current = setTimeout(() => step(left - 1), 1000)
    }
    step(startWait())
  }

  const endOf = useCallback((target: Deck) => section.to ?? (target.duration() || Infinity), [section.to])

  const toggle = () => {
    if (!deck || section.problem) return
    if (playing || counting > 0) {
      halt()
      return
    }
    control.current?.onPlay()
    begin(deck, () => {
      const time = deck.time()
      const outside = time < (section.from ?? 0) - 0.3 || time >= endOf(deck) - 0.3
      return live.current.ended || (outside && !live.current.moved)
    })
  }

  const seek = (target: number) => {
    if (!deck) return
    const time = Math.min(Math.max(0, target), Math.max(0, deck.duration() - 0.05))
    const state = live.current
    deck.seek(time)
    Object.assign(state, { last: time, moved: true, ended: false, seeking: 0, beyond: section.to !== null && time >= section.to })
    setNow(time)
    if (state.waiting) {
      // Moving during the pause between repeats skips the rest of the pause.
      clearTimeout(gapTimer.current)
      state.waiting = false
      deck.play()
    }
  }

  // The position can also be changed inside a video while it is paused.
  useEffect(() => {
    if (!deck || playing) return
    const look = () => {
      const time = deck.time()
      if (Math.abs(time - live.current.last) > JUMP / 2) Object.assign(live.current, { moved: true, ended: false })
      live.current.last = time
      setNow(time)
    }
    const timer = setInterval(look, 200)
    return () => clearInterval(timer)
  }, [deck, playing])

  const finishPass = useCallback((target: Deck) => {
    settle()
    const limits = control.current
    passes.current++
    const again = !limits ? loop : limits.plays === null ? !limits.due : passes.current < limits.plays
    if (!again) {
      target.pause()
      live.current.ended = true
      setPlaying(false)
      onFinished?.()
      limits?.onDone()
    } else if (gap === 0) run(target, true)
    else {
      live.current.waiting = true
      target.pause()
      clearTimeout(gapTimer.current)
      gapTimer.current = setTimeout(() => run(target, true), gap * 1000)
    }
  }, [gap, loop, onFinished, settle, run, control])

  useEffect(() => {
    if (!deck || !playing) return
    let last = performance.now()
    const timer = setInterval(() => {
      const state = live.current
      const clock = performance.now()
      if (!state.waiting) addSeconds((clock - last) / 1000)
      last = clock
      const time = deck.time()
      setNow(time)
      const jumped = time - state.last > JUMP
      state.last = time
      if (state.waiting) return
      const sectionEnd = endOf(deck)
      if (time < sectionEnd - 0.1) state.beyond = false
      else if (jumped && !state.seeking) state.beyond = true
      const end = state.beyond ? deck.duration() || Infinity : sectionEnd
      if (state.seeking) {
        // Until the jump has happened, the old position is still reported.
        if (time < end - 0.1 && !state.ended) state.seeking = 0
        else if (clock - state.seeking > 2000) run(deck, true)
        else return
      }
      if (state.ended || time >= end - 0.03) finishPass(deck)
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [deck, playing, endOf, finishPass, run, addSeconds])

  const events: DeckEvents = {
    onReady: (ready, title) => {
      setDeck(ready)
      if (!item.title && title) repository.saveMedia({ ...item, title }).then(onItemSaved, report)
      if (live.current.wantsPlay) {
        live.current.wantsPlay = false
        begin(ready, () => true)
      }
    },
    onState: (state) => {
      if (state === 'ended') live.current.ended = true
      else if (state === 'playing') {
        live.current.ended = false
        // It may have been started inside the video.
        stopCounting()
        setHasPlayed(true)
        setPlaying(true)
      } else if (!live.current.waiting && !live.current.ended) setPlaying(false)
    },
    onRate: setRealRate,
    onError: setError,
  }

  useEffect(() => { deck?.setRate(speed / 100) }, [deck, speed])
  usePracticeKeys(practice, playing, toggle)

  const saveTimes = () => {
    repository.saveMedia({ ...item, start: section.from, end: section.to }).then((saved) => {
      onItemSaved(saved)
      setMessage('Times saved')
    }, report)
  }
  const makeLick = () => {
    const from = section.from ?? 0
    const to = section.to ?? (deck ? Math.floor(deck.duration() * 10) / 10 : null)
    const range = to === null ? formatTime(from) : `${formatTime(from)}–${formatTime(to)}`
    const at = Date.now()
    repository.saveMedia({
      ...item, id: crypto.randomUUID(), kind: 'lick', title: `${item.title || 'Lick'} (${range})`,
      start: section.from, end: section.to, parentId: item.id, instruments: [instrument], createdAt: at, updatedAt: at,
    }).then((lick) => onLickMade?.(lick), report)
  }
  const timesChanged = section.from !== item.start || section.to !== item.end
  const sectionName = section.problem || (section.from === null && section.to === null) ? ''
    : ` ${section.from === null ? 'start' : formatTime(section.from)}–${section.to === null ? 'end' : formatTime(section.to)}`
  const slower = realRate !== undefined && Math.abs(realRate * 100 - speed) > 1

  return (
    <>
      {item.source.type === 'youtube'
        ? <YouTubeDeck videoId={item.source.videoId} events={events} />
        : item.source.type === 'audio' && <AudioDeck fileId={item.source.fileId} name={item.source.name} events={events} />}
      {practice.error && <p role="alert" className="error">{practice.error}</p>}
      <PlayerControls playing={playing || counting > 0} stopName="Pause" disabled={!deck || section.problem !== ''} onToggle={toggle}
        onRestart={() => {
          clearTimeout(gapTimer.current)
          control.current?.onPlay()
          if (!deck) return
          if (playing) run(deck, true)
          else begin(deck, () => true)
        }}
        tempo={{ value: speed, unit: '%', min: PERCENT.min, max: PERCENT.max, onChange: practice.changeSpeed }}
        record={recording.button}
        rating={ratingOf(practice, playing)}
        info={<>
          {item.bpm && <span>{Math.round((item.bpm * speed) / 100)} BPM</span>}
          <span role="status">{counting > 0 ? <>Starts in <strong className="count">{counting}</strong></> : practice.message}</span>
        </>} />
      <RecordingPanel recording={recording} name={item.title} playing={playing} />
      <PositionBar now={now} duration={deck?.duration() || 0} from={section.from} to={section.to}
        slider={item.source.type === 'audio'} onSeek={seek} />
      {slower && hasPlayed && <p className="hint">This video is really playing at {Math.round(realRate * 100)}%.</p>}
      <Panel id="section" title={<>Section and repeats<span className="hint">{sectionName}</span></>}>
      <div className="row">
        <label>From <input className="time" value={startText} placeholder="start" onChange={(e) => setStartText(e.target.value)} /></label>
        <button disabled={!deck} onClick={() => setStartText(formatTime(deck!.time()))}>Set to now</button>
        <label>to <input className="time" value={endText} placeholder="end" onChange={(e) => setEndText(e.target.value)} /></label>
        <button disabled={!deck} onClick={() => setEndText(formatTime(deck!.time()))}>Set to now</button>
      </div>
      <div className="row">
        {!session && <label><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Repeat</label>}
        {(loop || session) && (
          <label>Pause between repeats{' '}
            <select value={gap} onChange={(e) => setGap(Number(e.target.value))}>
              {[0, 1, 2, 4, 8].map((s) => <option key={s} value={s}>{s === 0 ? 'None' : `${s} s`}</option>)}
            </select>
          </label>
        )}
        <StartWait />
        {timesChanged && !section.problem && <button onClick={saveTimes}>Save these times</button>}
        {onLickMade && !section.problem && (section.from !== null || section.to !== null) && (
          <button onClick={makeLick}>Send this part to Licks</button>
        )}
      </div>
      </Panel>
      {section.problem && <p role="alert" className="error">{section.problem}</p>}
      <PracticePanel practice={practice} playing={playing} improv={item.kind === 'improv'} />
    </>
  )
}
