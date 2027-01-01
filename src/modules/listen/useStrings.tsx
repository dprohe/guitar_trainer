import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AudioInput } from '../../audio/recorder'
import type { StringedId } from '../../core/theory/fretboard'
import { BASS_HEARING, GUITAR_HEARING, NoteFinder, type HeardNote } from '../../core/listen/noteFinder'
import { readTuning, type HearingTuning } from '../../core/listen/tuning'
import { NEW_LISTENING, type StringListening } from '../../core/listen/stringJudge'
import { useKeepAwake } from '../../ui/device'
import { errorText, recorder, recordingSettings, repository } from '../../ui/services'
import { InputPicker, Level } from '../recording/InputPicker'
import { useInput } from '../recording/useInput'

/** What was set up on this device. Nothing is listened to until the user wants it. */
export function useListening(wanted = true) {
  const [settings, setSettings] = useState<StringListening>(NEW_LISTENING)
  useEffect(() => {
    if (wanted) void repository.localSetting<Partial<StringListening>>('stringListening', {}).then((saved) => setSettings({ ...NEW_LISTENING, ...saved }), console.error)
  }, [wanted])
  const change = useCallback((part: Partial<StringListening>) => {
    setSettings((s) => {
      const next = { ...s, ...part }
      repository.saveLocalSetting('stringListening', next).catch(console.error)
      return next
    })
  }, [])
  return { settings, change }
}

/**
 * Tells each note that a guitar or bass plays, with the performance.now() at which it began. `status` is what to show about it:
 * the choice of input, the level, and anything that is wrong. `onSound` gets the sound itself, with the moment each piece began.
 */
export function useStrings(on: boolean, instrument: StringedId, onNote: (note: HeardNote, at: number) => void, onSound?: (sound: Float32Array, rate: number, start: number) => void) {
  /** The same input as for recording */
  const [input, setInput] = useState<AudioInput>()
  const [failed, setFailed] = useState('')
  const { ready, inputs } = useInput(on && !failed ? input : undefined, setFailed)
  useKeepAwake(ready)
  const latest = useRef({ onNote, onSound })
  useEffect(() => { latest.current = { onNote, onSound } })
  // Inputs sound different, even those of one amplifier, so each has its own tuning.
  const [tunings, setTunings] = useState<Record<string, HearingTuning>>({})
  const place = `${instrument}/${input?.label ?? ''}`
  const tuning = useMemo(() => readTuning({ ...tunings[place] }), [tunings, place])
  const finder = useRef<NoteFinder | undefined>(undefined)
  const tuned = useRef(tuning)
  useEffect(() => {
    tuned.current = tuning
    finder.current?.tune(tuning)
  }, [tuning])
  const changeTuning = (next: HearingTuning) => {
    const all = { ...tunings, [place]: next }
    setTunings(all)
    repository.saveLocalSetting('hearingTuning', all).catch((e: unknown) => setFailed(errorText(e)))
  }
  useEffect(() => {
    if (!on) return
    let current = true
    recordingSettings().then((s) => { if (current) setInput(s.input) }, (e: unknown) => setFailed(errorText(e)))
    repository.localSetting<Record<string, HearingTuning>>('hearingTuning', {}).then((saved) => { if (current) setTunings(saved) }, console.error)
    return () => { current = false }
  }, [on])
  useEffect(() => {
    if (!ready) return
    finder.current = undefined
    let samples = 0
    return recorder.tap((sound, rate, start) => {
      finder.current ??= new NoteFinder(rate, instrument === 'bass' ? BASS_HEARING : GUITAR_HEARING, tuned.current)
      latest.current.onSound?.(sound, rate, start)
      const began = start - (samples / rate) * 1000
      samples += sound.length
      for (const note of finder.current.push(sound)) latest.current.onNote(note, began + note.at * 1000)
    }, (e) => setFailed(errorText(e)))
  }, [ready, instrument])
  const change = (next: AudioInput) => {
    setInput(next)
    setFailed('')
    recordingSettings().then((s) => repository.saveLocalSetting('recording', { ...s, input: next })).catch((e: unknown) => setFailed(errorText(e)))
  }
  const status = on && (
    <>
      <div className="row"><InputPicker label="Listen to" inputs={inputs} input={input} onChange={change} />{ready && <Level />}</div>
      {failed && <div className="row"><p role="alert" className="error">{failed}</p><button onClick={() => setFailed('')}>Try again</button></div>}
    </>
  )
  return { ready, status, tuning, changeTuning, input }
}
