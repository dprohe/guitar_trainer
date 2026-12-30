import { useEffect, useRef, useState } from 'react'
import { choiceKey } from '../../core/instrument'
import { useInstrument } from '../../ui/instrument'
import { detectPitch, Steady } from '../../core/tuner/pitch'
import { advice, compare, IN_TUNE, lowestHz, REFERENCE, targetsOf, tuningsFor, type Reading } from '../../core/tuner/tunings'
import type { AudioInput } from '../../audio/recorder'
import { Panel } from '../../ui/Panel'
import { useKeepAwake } from '../../ui/device'
import { audio, errorText, recorder, recordingSettings, repository, stopAudio } from '../../ui/services'
import { InputPicker, Level } from '../recording/InputPicker'
import { useInput } from '../recording/useInput'

const EVERY_MS = 50
/** The last reading stays for a while after the string has faded. */
const HOLD_MS = 2500
/** The app's own note takes this long to die away in the room. */
const ECHO_MS = 400
const NOTE_SECONDS = 2.5

interface Settings {
  tuning: string
  reference: number
}
const DEFAULTS: Settings = { tuning: 'standard', reference: REFERENCE.usual }

export function Tuner({ profileId }: { profileId: string }) {
  const instrument = useInstrument()
  const key = choiceKey(instrument, 'tuner')
  const tunings = tuningsFor(instrument)
  const [settings, setSettings] = useState<Settings>()
  /** The same input as for recording */
  const [input, setInput] = useState<AudioInput>()
  const [on, setOn] = useState(true)
  const [chosen, setChosen] = useState<number>()
  const [reading, setReading] = useState<Reading>()
  const [sounding, setSounding] = useState(false)
  const [error, setError] = useState('')
  const quietUntil = useRef(0)
  const { ready, inputs } = useInput(on ? input : undefined, (text) => {
    setOn(false)
    setReading(undefined)
    setError(text)
  })
  useKeepAwake(ready)

  useEffect(() => {
    let current = true
    Promise.all([repository.preference(profileId, key, DEFAULTS), recordingSettings()]).then(([saved, recording]) => {
      if (!current) return
      setSettings(saved)
      setInput(recording.input)
    }, (e: unknown) => setError(errorText(e)))
    return () => { current = false; stopAudio() }
  }, [profileId, key])

  const tuning = tunings.find((t) => t.id === settings?.tuning) ?? tunings[0]!
  const reference = settings?.reference ?? REFERENCE.usual
  useEffect(() => {
    if (!ready) return
    const all = targetsOf(tuning)
    const targets = chosen === undefined ? all : all.filter((t) => t.string === chosen)
    const lowest = lowestHz(all, reference, instrument)
    const steady = new Steady()
    let heardAt = 0
    const timer = setInterval(() => {
      const now = performance.now()
      const own = now < quietUntil.current
      setSounding(own)
      const sound = own ? undefined : recorder.listen()
      const hz = sound && detectPitch(sound.samples, sound.rate, lowest)
      if (hz) {
        heardAt = now
        setReading(compare(steady.add(hz), targets, reference))
      } else if (own || now - heardAt > HOLD_MS) {
        steady.clear()
        setReading(undefined)
      }
    }, EVERY_MS)
    return () => { clearInterval(timer); setReading(undefined) }
  }, [ready, tuning, reference, chosen, instrument])

  if (!settings) return error ? <p role="alert" className="error">{error}</p> : <p>Loading…</p>

  const change = (part: Partial<Settings>) => {
    const next = { ...settings, ...part }
    setSettings(next)
    repository.savePreference(profileId, key, next).catch((e: unknown) => setError(errorText(e)))
  }
  const changeInput = (next: AudioInput) => {
    setInput(next)
    setError('')
    setOn(true)
    recordingSettings().then((s) => repository.saveLocalSetting('recording', { ...s, input: next }))
      .catch((e: unknown) => setError(errorText(e)))
  }
  const targets = targetsOf(tuning)
  const target = targets.find((t) => t.string === chosen)
  const hear = async () => {
    if (!target) return
    // Otherwise the tuner would call its own note in tune.
    quietUntil.current = Infinity
    try {
      const midi = target.midi + 12 * Math.log2(reference / 440)
      audio().setTone(instrument === 'bass' ? 'bass' : await repository.tone())
      const playback = await audio().play([{ midi, beat: 0, duration: NOTE_SECONDS }], 60)
      if (playback) quietUntil.current = playback.end + ECHO_MS
    } catch (e) {
      quietUntil.current = 0
      setError(errorText(e))
    }
  }
  const good = reading && Math.abs(reading.cents) <= IN_TUNE
  const shown = reading?.target ?? target
  const place = reading ? Math.max(-50, Math.min(50, reading.cents)) : 0
  return (
    <section>
      <div className="row">
        <label>Tuning{' '}
          <select aria-label="Tuning" value={tuning.id} onChange={(e) => { setChosen(undefined); change({ tuning: e.target.value }) }}>
            {tunings.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <InputPicker label="Listen to" inputs={inputs} input={input} onChange={changeInput} />
        {ready && <Level />}
      </div>
      {error && (
        <div className="row"><p role="alert" className="error">{error}</p>
          {!on && <button onClick={() => { setError(''); setOn(true) }}>Try again</button>}</div>
      )}
      <div className={`tuner ${good ? 'good' : ''}`}>
        <div className="tuner-note" data-testid="tuner-note">{shown?.name ?? '–'}</div>
        <div className="tuner-scale" role="meter" aria-label="Distance from the note" aria-valuemin={-50} aria-valuemax={50}
          aria-valuenow={Math.round(place)} aria-valuetext={reading ? `${Math.round(reading.cents)} cents` : 'nothing heard'}>
          <span className="tuner-goal" />
          {reading && <span className="tuner-needle" style={{ left: `${place + 50}%` }} />}
        </div>
        <div className="row spread hint"><span>Too low</span><span>Too high</span></div>
        <p data-testid="tuner-advice">
          {reading ? <><strong>{advice(reading)}</strong> <span className="hint">{reading.cents > 0 ? '+' : ''}{Math.round(reading.cents)} cents</span></>
            : sounding ? 'Listen…' : ready ? 'Play one string.' : on ? 'Opening the input…' : 'Not listening'}
        </p>
      </div>
      {targets.length > 0 && (
        <>
          <div className="row strings" role="group" aria-label="Strings">
            <button aria-pressed={chosen === undefined} onClick={() => setChosen(undefined)}>Automatic</button>
            {targets.map((t) => (
              <button key={t.string} aria-label={`String ${t.string}, ${t.name}`} aria-pressed={chosen === t.string}
                className={reading?.target.string === t.string ? 'heard' : ''} onClick={() => setChosen(t.string!)}>
                {t.name}<span className="hint"> {t.string}</span>
              </button>
            ))}
            {target && <button onClick={() => void hear()}>Hear it</button>}
          </div>
          <p className="hint">Automatic finds the string by itself. For new or very slack strings, choose the string first.</p>
        </>
      )}
      <Panel id="tuner-reference" title={`Reference pitch: A = ${reference} Hz`} open={false}>
        <div className="row">
          <input type="range" aria-label="Reference pitch" min={REFERENCE.min} max={REFERENCE.max} value={reference}
            onChange={(e) => change({ reference: Number(e.target.value) })} />
          <button disabled={reference === REFERENCE.usual} onClick={() => change({ reference: REFERENCE.usual })}>Back to 440</button>
        </div>
        <p className="hint">Change this only to match a recording or an instrument that cannot be tuned. The rest of the app plays at 440.</p>
      </Panel>
    </section>
  )
}
