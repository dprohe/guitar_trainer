import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { BASS_HEARING, GUITAR_HEARING, type HeardNote } from '../../core/listen/noteFinder'
import { compare, TestTake, testPhrase, wantedOf, wavFile, type Comparison } from '../../core/listen/testTake'
import { MOST, TUNING_KEYS, USUAL_TUNING, type HearingTuning } from '../../core/listen/tuning'
import { dayKey } from '../../core/stats/stats'
import { patternPass } from '../../core/technique/patterns'
import type { StringedId } from '../../core/theory/fretboard'
import { CountInLength, countInBars } from '../../ui/countIn'
import { Panel } from '../../ui/Panel'
import { audio, currentAudio, errorText, stopAudio } from '../../ui/services'
import { saveFile } from '../../ui/syncDevice'
import { TabView } from '../technique/TabView'
import { TakeChart } from './TakeChart'

export type SoundTap = (sound: Float32Array, rate: number, start: number) => void

/** Works this long before the screen gets its turn, in milliseconds */
const TURN = 12
/** Seconds kept before the phrase, and the longest recording of anything else */
const BEFORE = 1
const LONGEST = 30
/** Milliseconds until the last note of the phrase has surely arrived */
const TAIL = 900

const SLIDERS: Record<keyof HearingTuning, { name: string; less: string; more: string }> = {
  strokes: { name: 'Stroke sensitivity', less: 'Move left if one pluck counts twice.', more: 'Move right if notes are missed.' },
  faint: { name: 'Ignore faint sounds', less: 'Move left if soft notes are missed.', more: 'Move right if fingers landing on frets count as notes.' },
  echoes: { name: 'Ignore echoes', less: 'Move left if repeated notes are missed.', more: 'Move right if a delay or reverb adds notes.' },
  slurs: { name: 'Hammer-on sensitivity', less: 'Move left if bends and vibrato add notes.', more: 'Move right if hammer-ons and pull-offs are missed.' },
  noise: { name: 'Ignore background noise', less: 'Move left if quiet notes are missed.', more: 'Move right if hum or hiss is heard as notes.' },
}

interface Recorded { take: TestTake; file: Blob; url: string }
interface Props {
  instrument: StringedId
  inputName: string
  /** Where to put the function that gets the sound */
  sound: RefObject<SoundTap | null>
  tuning: HearingTuning
  onChange: (tuning: HearingTuning) => void
}

/** Runs long work in small pieces. Gives undefined if it is no longer wanted. */
async function inTurns<T>(work: Generator<number, T>, wanted: () => boolean, onProgress: (done: number) => void): Promise<T | undefined> {
  for (;;) {
    const until = performance.now() + TURN
    let step = work.next()
    while (!step.done && performance.now() < until) step = work.next()
    if (!wanted()) return undefined
    if (step.done) return step.value
    onProgress(step.value)
    await new Promise((resolve) => setTimeout(resolve))
  }
}

/** Lets the user record something, and change how the app listens until it hears all of it */
export function TuneListening({ instrument, inputName, sound, tuning, onChange }: Props) {
  const phrase = useMemo(() => testPhrase(instrument), [instrument])
  const [doing, setDoing] = useState<'listening' | 'phrase' | 'free'>()
  const [recorded, setRecorded] = useState<Recorded>()
  const [heard, setHeard] = useState<HeardNote[]>()
  /** What takes long, and how far it is */
  const [working, setWorking] = useState<{ what: string; done: number }>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [before, setBefore] = useState<HearingTuning>()
  const job = useRef(0)
  const parts = useRef<{ sounds: Float32Array[]; rate: number; start: number; phraseAt?: number }>({ sounds: [], rate: 1, start: 0 })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const end = () => {
    sound.current = null
    clearTimeout(timer.current)
    setDoing(undefined)
  }
  useEffect(() => () => {
    job.current++
    sound.current = null
    clearTimeout(timer.current)
    stopAudio()
  }, [sound])
  const url = recorded?.url
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  const listen = async (take: TestTake, t: HearingTuning) => {
    const own = ++job.current
    const found = await inTurns(take.listen(t), () => own === job.current, () => undefined)
    if (found) setHeard(found)
  }
  const change = (next: HearingTuning) => {
    onChange(next)
    setMessage('')
    if (recorded) void listen(recorded.take, next)
  }

  const collect = () => {
    parts.current = { sounds: [], rate: 1, start: 0 }
    sound.current = (piece, rate, start) => {
      const p = parts.current
      if (p.sounds.length === 0) Object.assign(p, { rate, start })
      p.sounds.push(piece)
      // The clock of the sound is compared anew with each beat, and the latest is as good as any.
      const now = currentAudio()?.position()
      if (now) p.phraseAt = performance.now() - ((now.beat - now.lead) * 60_000) / now.tempo
    }
  }
  const done = async (isPhrase: boolean) => {
    end()
    const { sounds, rate, start, phraseAt } = parts.current
    const all = new Float32Array(sounds.reduce((sum, s) => sum + s.length, 0))
    let at = 0
    for (const s of sounds) { all.set(s, at); at += s.length }
    if (all.length < rate || (isPhrase && phraseAt === undefined)) return setError('Nothing was recorded. Check the input, and try again.')
    const from = isPhrase ? Math.max(0, Math.round(((phraseAt! - start) / 1000 - BEFORE) * rate)) : 0
    const kept = all.slice(from)
    const wanted = isPhrase ? wantedOf(phrase, (phraseAt! - start) / 1000 - from / rate) : undefined
    const take = new TestTake(kept, rate, instrument === 'bass' ? BASS_HEARING : GUITAR_HEARING, wanted)
    const file = new Blob([wavFile(kept, rate)], { type: 'audio/wav' })
    setHeard(undefined)
    setRecorded(undefined)
    const own = ++job.current
    const found = await inTurns(take.listen(tuning), () => own === job.current, (d) => setWorking({ what: 'Listening to the recording', done: d }))
    if (own !== job.current) return
    setWorking(undefined)
    setRecorded({ take, file, url: URL.createObjectURL(file) })
    setHeard(found)
  }
  const play = async (what: 'listening' | 'phrase') => {
    setError('')
    setMessage('')
    setDoing(what)
    const all = patternPass(phrase, phrase.defaultTempo, what === 'phrase' ? countInBars() : 1)
    const events = all.events.filter((e) => what === 'listening' || 'click' in e).map((e) => ('click' in e ? { ...e, countIn: true } : e))
    if (what === 'phrase') collect()
    let planned = false
    try {
      const started = await audio().loop(() => {
        if (planned) return null
        planned = true
        return { ...all, events }
      }, [], () => {
        if (what === 'phrase') timer.current = setTimeout(() => void done(true), TAIL)
        else end()
      })
      if (!started) end()
    } catch (e) {
      end()
      setError(errorText(e))
    }
  }
  const record = () => {
    setError('')
    setMessage('')
    setDoing('free')
    collect()
    timer.current = setTimeout(() => void done(false), LONGEST * 1000)
  }
  const stop = () => {
    if (doing === 'free') return void done(false)
    end()
    stopAudio()
  }

  const result = useMemo(() => (recorded?.take.wanted && heard ? compare(recorded.take.wanted, heard) : undefined), [recorded, heard])
  const search = async () => {
    const { take } = recorded!
    const old = mistakes(result!)
    setMessage('')
    const own = ++job.current
    const found = await inTurns(take.search(), () => own === job.current, (d) => setWorking({ what: 'Trying settings', done: d }))
    if (!found) return
    const notes = await inTurns(take.listen(found), () => own === job.current, () => undefined)
    if (!notes) return
    setWorking(undefined)
    const left = mistakes(compare(take.wanted!, notes))
    if (left >= old) return setMessage(old === 0 ? 'There are no mistakes to fix.' : 'No better settings were found. Try a cleaner sound, or another recording.')
    setBefore(tuning)
    onChange(found)
    setHeard(notes)
    setMessage(`${old} ${old === 1 ? 'mistake' : 'mistakes'} before, ${left} now. Record the phrase again to make sure.`)
  }
  const save = () => {
    const name = `Listening test ${instrument} ${inputName}`.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()
    const now = new Date()
    const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0')).join('-')
    saveFile(`${name} ${dayKey(now.getTime())} ${time}.wav`, recorded!.file).catch((e: unknown) => setError(errorText(e)))
  }
  const busy = doing !== undefined || working !== undefined
  const usual = TUNING_KEYS.every((k) => tuning[k] === 0)
  return (
    <Panel id="tune-listening" open={false} title={<>Advanced: tune the listening{!usual && <span className="hint"> changed</span>}</>}>
      <p>If notes are missed or counted twice, play a test and change the settings until all of it is heard. They only count for your {instrument} on <strong>{inputName || 'this input'}</strong>.</p>
      <TabView pattern={phrase} position={() => (doing && doing !== 'free' ? currentAudio()?.position() ?? null : null)} />
      <div className="row">
        {doing ? <button onClick={stop}>{doing === 'free' ? 'Stop recording' : 'Stop'}</button> : (
          <>
            <button disabled={busy} onClick={() => void play('listening')}>Hear the phrase</button>
            <button className="primary" disabled={busy} onClick={() => void play('phrase')}>Record the phrase</button>
            <button disabled={busy} onClick={record}>Record anything</button>
          </>
        )}
        <CountInLength />
      </div>
      {doing === 'phrase' && <p role="status">Play the phrase with the clicks, after the count-in.</p>}
      {doing === 'free' && <p role="status">Play single notes, for {LONGEST} seconds at most.</p>}
      {working && <p role="status">{working.what}… {Math.round(working.done * 100)}%</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {recorded && heard && (
        <>
          <p data-testid="tune-result"><strong>{result ? inWords(result) : `${heard.filter((h) => !h.unsure).length} notes were heard.`}</strong></p>
          <TakeChart take={recorded.take} heard={heard} result={result} />
          <div className="row">
            <audio controls src={recorded.url} aria-label="The recording" />
            <button onClick={save}>Save the recording</button>
          </div>
        </>
      )}
      <div className="row">
        {result && <button className="primary" disabled={busy} onClick={() => void search()}>Find the best settings</button>}
        <button disabled={busy || usual} onClick={() => { setBefore(tuning); change(USUAL_TUNING) }}>Back to the usual settings</button>
        {before && <button disabled={busy} onClick={() => { change(before); setBefore(undefined) }}>Undo</button>}
      </div>
      {message && <p role="status">{message}</p>}
      <div className="tuning">
        {TUNING_KEYS.map((key) => {
          const { name, less, more } = SLIDERS[key]
          return (
            <div key={key}>
              <label>{name}{' '}
                <input type="range" min={-MOST} max={MOST} step={1} value={tuning[key]} disabled={busy} aria-describedby={`tune-${key}`}
                  onChange={(e) => change({ ...tuning, [key]: Number(e.target.value) })} />
              </label>{' '}
              <span>{tuning[key] === 0 ? 'usual' : tuning[key] > 0 ? `+${tuning[key]}` : `−${-tuning[key]}`}</span>
              <p className="hint" id={`tune-${key}`}>{less} {more}</p>
            </div>
          )
        })}
      </div>
    </Panel>
  )
}

const mistakes = (c: Comparison) => c.missed + c.twice + c.extra

function inWords({ hit, missed, twice, extra }: Comparison): string {
  if (missed + twice + extra === 0) return `All ${hit.length} notes were heard, each of them once.`
  return [`${hit.length - missed} of ${hit.length} notes were heard`, twice > 0 && `${twice} counted twice`, extra > 0 && `${extra} that should not be there`].filter(Boolean).join(' · ')
}
