import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { checkSection, formatTime, parseTime, type MediaItem } from '../../core/library/media'
import { clampTempo, PERCENT, TempoCoach, type AutoTempo, type Settled } from '../../core/technique/coach'
import { errorText, repository } from '../../ui/services'
import { AutoTempoSettings } from '../practice/AutoTempoSettings'
import { KeySettings } from '../practice/KeySettings'
import { isTyping, type KeyBindings } from '../practice/keys'
import { RatingRow } from '../practice/RatingRow'
import { TempoButtons } from '../practice/TempoButtons'
import { AudioDeck } from './AudioDeck'
import type { Deck, DeckEvents } from './deck'
import { PositionBar } from './PositionBar'
import { YouTubeDeck } from './YouTubeDeck'

export interface PlayerStart {
  speed: number
  auto: AutoTempo
  scores: number[]
  keys: KeyBindings
}

interface Props {
  profileId: string
  item: MediaItem
  start: PlayerStart
  /** Start playing as soon as the recording is ready */
  autoPlay: boolean
  onItemSaved: (item: MediaItem) => void
  /** Called when a recording that does not repeat has reached its end */
  onFinished?: () => void
  onLickMade?: (lick: MediaItem) => void
}

const TICK_MS = 25
/** Moving further than this between two looks at the clock means that the player was moved by hand */
const JUMP = 1
/** Shorter listens do not count as having played something */
const MIN_PLAY_SECONDS = 20

export function MediaPlayer({ profileId, item, start, autoPlay, onItemSaved, onFinished, onLickMade }: Props) {
  const improv = item.kind === 'improv'
  const [coach] = useState(() => new TempoCoach(start.speed, start.auto, start.scores, PERCENT))
  const [speed, setSpeed] = useState(start.speed)
  const [realRate, setRealRate] = useState<number>()
  const [auto, setAuto] = useState(start.auto)
  const [keys, setKeys] = useState(start.keys)
  const [deck, setDeck] = useState<Deck>()
  const [playing, setPlaying] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [loop, setLoop] = useState(item.kind !== 'song')
  const [gap, setGap] = useState(item.kind === 'lick' ? 1 : 0)
  const [startText, setStartText] = useState(item.start === null ? '' : formatTime(item.start))
  const [endText, setEndText] = useState(item.end === null ? '' : formatTime(item.end))
  const [now, setNow] = useState(0)
  const [pending, setPending] = useState<number | null>(null)
  const [recent, setRecent] = useState<{ score: number; tempo: number }[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  /** Things the timer reads; they change without needing a new timer. */
  const live = useRef({ waiting: false, seeking: 0, ended: false, seconds: 0, wantsPlay: autoPlay,
    /** Position at the last look */
    last: 0,
    /** Moved by hand while paused, so playing starts right there */
    moved: false,
    /** Moved past the end of the section, so playing goes on to the end of the recording */
    beyond: false,
  })
  const gapTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const section = useMemo(() => {
    try {
      const [from, to] = [parseTime(startText), parseTime(endText)]
      checkSection(from, to)
      return { from, to, problem: '' }
    } catch (e) {
      return { from: null, to: null, problem: errorText(e) }
    }
  }, [startText, endText])

  const report = useCallback((e: unknown) => setError(`Not saved: ${errorText(e)}`), [])
  const saveSpeed = useCallback((value: number) => {
    repository.savePreference(profileId, `speed/${item.id}`, value).catch(report)
  }, [profileId, item.id, report])

  const record = useCallback(({ rating, change }: Settled) => {
    if (rating) {
      repository.addRating({ profileId, module: item.kind, itemId: item.id, ...rating }).catch(report)
      setRecent((r) => [...r.slice(-9), rating])
      setPending(null)
    }
    if (change) {
      setSpeed(coach.tempo)
      saveSpeed(coach.tempo)
      setMessage(`${change === 'up' ? 'Speeding up' : 'Slowing down'} to ${coach.tempo}%`)
    }
  }, [coach, profileId, item.id, item.kind, report, saveSpeed])

  const recordRef = useRef(record)
  useEffect(() => { recordRef.current = record }, [record])
  useEffect(() => {
    const state = live.current
    return () => {
      clearTimeout(gapTimer.current)
      recordRef.current(coach.settle())
      if (state.seconds >= MIN_PLAY_SECONDS) {
        repository.addPlay({ profileId, itemId: item.id, seconds: Math.round(state.seconds) }).catch(console.error)
      }
      state.seconds = 0
    }
  }, [coach, profileId, item.id])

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
    setPlaying(true)
    setHasPlayed(true)
  }, [coach, section])

  const endOf = useCallback((target: Deck) => section.to ?? (target.duration() || Infinity), [section.to])

  const toggle = useCallback(() => {
    if (!deck || section.problem) return
    if (playing) {
      clearTimeout(gapTimer.current)
      live.current.waiting = false
      deck.pause()
      setPlaying(false)
      return
    }
    const time = deck.time()
    const outside = time < (section.from ?? 0) - 0.3 || time >= endOf(deck) - 0.3
    run(deck, live.current.ended || (outside && !live.current.moved))
  }, [deck, playing, section, run, endOf])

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
    record(coach.settle())
    if (!loop) {
      target.pause()
      live.current.ended = true
      setPlaying(false)
      onFinished?.()
    } else if (gap === 0) run(target, true)
    else {
      live.current.waiting = true
      target.pause()
      clearTimeout(gapTimer.current)
      gapTimer.current = setTimeout(() => run(target, true), gap * 1000)
    }
  }, [coach, gap, loop, onFinished, record, run])

  useEffect(() => {
    if (!deck || !playing) return
    let last = performance.now()
    const timer = setInterval(() => {
      const state = live.current
      const clock = performance.now()
      if (!state.waiting) state.seconds += (clock - last) / 1000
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
  }, [deck, playing, endOf, finishPass, run])

  const events: DeckEvents = {
    onReady: (ready, title) => {
      setDeck(ready)
      if (!item.title && title) repository.saveMedia({ ...item, title }).then(onItemSaved, report)
      if (live.current.wantsPlay) {
        live.current.wantsPlay = false
        run(ready, true)
      }
    },
    onState: (state) => {
      if (state === 'ended') live.current.ended = true
      else if (state === 'playing') {
        live.current.ended = false
        setHasPlayed(true)
        setPlaying(true)
      } else if (!live.current.waiting && !live.current.ended) setPlaying(false)
    },
    onRate: setRealRate,
    onError: setError,
  }

  const changeSpeed = (value: number) => {
    const next = clampTempo(value, PERCENT)
    if (next === coach.tempo) return
    record(coach.setTempo(next))
    setPending(null)
    setSpeed(next)
    saveSpeed(next)
    setMessage('')
    deck?.setRate(next / 100)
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
      if (e.code === 'Space') toggle()
      else if (score !== undefined) rate(score)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keys, toggle, rate])

  const changeAuto = (next: AutoTempo) => {
    coach.auto = next
    setAuto(next)
    repository.savePreference(profileId, 'autoSpeed', next).catch(report)
  }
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
      start: section.from, end: section.to, parentId: item.id, createdAt: at, updatedAt: at,
    }).then((lick) => onLickMade?.(lick), report)
  }
  const timesChanged = section.from !== item.start || section.to !== item.end
  const slower = realRate !== undefined && Math.abs(realRate * 100 - speed) > 1

  return (
    <>
      {item.source.type === 'youtube'
        ? <YouTubeDeck videoId={item.source.videoId} events={events} />
        : <AudioDeck fileId={item.source.fileId} name={item.source.name} events={events} />}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button className="primary" disabled={!deck || section.problem !== ''} onClick={toggle}>
          {playing ? 'Pause (Space)' : 'Play (Space)'}
        </button>
        <button disabled={!deck || section.problem !== ''} onClick={() => {
          clearTimeout(gapTimer.current)
          if (deck) run(deck, true)
        }}>From the start</button>
        <TempoButtons value={speed} unit="%" onChange={changeSpeed} />
        <input type="range" aria-label="Speed" min={PERCENT.min} max={PERCENT.max} value={speed}
          onChange={(e) => changeSpeed(Number(e.target.value))} />
        {item.bpm && <span>{Math.round((item.bpm * speed) / 100)} BPM</span>}
        <span role="status">{message}</span>
      </div>
      <PositionBar now={now} duration={deck?.duration() || 0} from={section.from} to={section.to}
        slider={item.source.type === 'audio'} onSeek={seek} />
      {slower && hasPlayed && <p className="hint">This video is really playing at {Math.round(realRate * 100)}%.</p>}
      <div className="row">
        <label>From <input className="time" value={startText} placeholder="start" onChange={(e) => setStartText(e.target.value)} /></label>
        <button disabled={!deck} onClick={() => setStartText(formatTime(deck!.time()))}>Set to now</button>
        <label>to <input className="time" value={endText} placeholder="end" onChange={(e) => setEndText(e.target.value)} /></label>
        <button disabled={!deck} onClick={() => setEndText(formatTime(deck!.time()))}>Set to now</button>
      </div>
      {section.problem && <p role="alert" className="error">{section.problem}</p>}
      <div className="row">
        <label><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Repeat</label>
        {loop && (
          <label>Pause between repeats{' '}
            <select value={gap} onChange={(e) => setGap(Number(e.target.value))}>
              {[0, 1, 2, 4, 8].map((s) => <option key={s} value={s}>{s === 0 ? 'None' : `${s} s`}</option>)}
            </select>
          </label>
        )}
        {timesChanged && !section.problem && <button onClick={saveTimes}>Save these times</button>}
        {onLickMade && !section.problem && (section.from !== null || section.to !== null) && (
          <button onClick={makeLick}>Send this part to Licks</button>
        )}
      </div>
      <RatingRow keys={keys} disabled={!hasPlayed} pending={pending} recent={recent} coach={coach} onRate={rate} />
      {!improv && <AutoTempoSettings value={auto} onChange={changeAuto} unit="%" />}
      <KeySettings keys={keys} onChange={(next) => {
        setKeys(next)
        repository.saveLocalSetting('scoreKeys', next).catch(report)
      }} />
    </>
  )
}
