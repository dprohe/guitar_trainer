import { useCallback, useEffect, useRef, useState } from 'react'
import { audioInputs, type AudioInput, type Captured } from '../../audio/recorder'
import { LEAD_IN, MIN_SECONDS, type Take } from '../../core/recording/take'
import { errorText, recorder, recordingSettings, repository, type RecordingSettings } from '../../ui/services'

interface What {
  profileId: string
  module: string
  itemId: string
  unit: 'BPM' | '%'
  tempo: number
  playing: boolean
}

function explain(e: unknown): string {
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError') return 'The app may not use the microphone. Allow it in the settings of this device.'
    if (e.name === 'NotFoundError') return 'No microphone or other input was found.'
    if (e.name === 'NotReadableError') return 'The input could not be opened. Another program may be using it.'
  }
  return errorText(e)
}

/** Records the user's playing while `playing` is true and recording is switched on. */
export function useRecording(what: What) {
  const { profileId, itemId, playing } = what
  const [settings, setSettings] = useState<RecordingSettings>()
  const [ready, setReady] = useState(false)
  const [inputs, setInputs] = useState<AudioInput[]>([])
  const [takes, setTakes] = useState<Take[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const latest = useRef(what)
  useEffect(() => { latest.current = what })
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const reload = useCallback(async () => {
    const found = await repository.takes(profileId, itemId)
    if (mounted.current) setTakes(found)
  }, [profileId, itemId])
  useEffect(() => {
    reload().catch((e: unknown) => setError(errorText(e)))
    recordingSettings().then(setSettings, (e: unknown) => setError(errorText(e)))
  }, [reload])

  const change = useCallback((next: RecordingSettings) => {
    setError('')
    setMessage('')
    setSettings(next)
    repository.saveLocalSetting('recording', next).catch((e: unknown) => setError(errorText(e)))
  }, [])

  // Hold the input open while recording is switched on.
  const on = settings?.on ?? false
  const inputId = settings?.input.id
  const inputLabel = settings?.input.label
  useEffect(() => {
    if (!on || inputId === undefined) return
    const input = { id: inputId, label: inputLabel ?? '' }
    let current = true
    const fail = (text: string) => {
      setReady(false)
      change({ on: false, input })
      setError(text)
    }
    recorder.onLost = () => fail('The input was disconnected. What was recorded so far is kept.')
    recorder.acquire(input).then(async () => {
      const found = await audioInputs()
      if (!current) return
      setInputs(found)
      setReady(true)
    }).catch((e: unknown) => { if (current) fail(explain(e)) })
    const refresh = () => void audioInputs().then((found) => { if (current) setInputs(found) })
    navigator.mediaDevices.addEventListener('devicechange', refresh)
    return () => {
      current = false
      setReady(false)
      recorder.onLost = undefined
      navigator.mediaDevices.removeEventListener('devicechange', refresh)
      recorder.release()
    }
  }, [on, inputId, inputLabel, change])

  const store = useCallback(async (captured: Promise<Captured>) => {
    const { profileId, module, itemId, unit } = latest.current
    try {
      const { blob, ...sound } = await captured
      if (sound.seconds - LEAD_IN < MIN_SECONDS) {
        if (mounted.current) setMessage('That was too short to keep.')
        return
      }
      await repository.addTake({
        ...sound, id: crypto.randomUUID(), profileId, module, itemId, unit, at: Date.now(), scores: {}, kept: false,
        // The delay of an input hardly changes, so the last correction is likely to fit again.
        shift: await repository.localSetting('recordingShift', 0),
      }, blob)
      await reload()
    } catch (e) {
      if (mounted.current) setError(`The recording was not saved: ${errorText(e)}`)
    }
  }, [reload])

  useEffect(() => {
    if (!playing || !ready) return
    const capture = recorder.begin(latest.current.tempo)
    if (!capture) return
    setMessage('')
    return () => { void store(capture.finish()) }
  }, [playing, ready, store])

  return {
    profileId, module: what.module, itemId, settings, ready, inputs, takes, message, error, reload, setError,
    setInput: (input: AudioInput) => change({ on: true, input }),
    button: {
      on, busy: !settings || (on && !ready),
      onToggle: () => { if (settings) change({ ...settings, on: !on }) },
    },
  }
}

export type Recording = ReturnType<typeof useRecording>
