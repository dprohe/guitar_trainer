import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AudioInput } from '../../audio/recorder'
import { voicePitch } from '../../core/voice/voice'
import { useKeepAwake } from '../../ui/device'
import { errorText, recorder, recordingSettings, repository } from '../../ui/services'
import { InputPicker, Level } from '../recording/InputPicker'
import { useInput } from '../recording/useInput'

const EVERY_MS = 40
/** With `fine`, the sound of this long ago is looked at as well. */
const BETWEEN_MS = 20

/**
 * Listens to the microphone and tells the pitch of the voice again and again, with the time in milliseconds.
 * `microphone` is what to show about it: the choice of input, the level, and anything that is wrong.
 * `fine` tells it twice as often, to follow quick moves.
 */
export function usePitch(onPitch: (at: number, midi: number | null) => void, fine = false): { ready: boolean; microphone: ReactNode } {
  /** The same input as for recording */
  const [input, setInput] = useState<AudioInput>()
  const [on, setOn] = useState(true)
  const [error, setError] = useState('')
  const { ready, inputs } = useInput(on ? input : undefined, (text) => { setOn(false); setError(text) })
  useKeepAwake(ready)
  const latest = useRef(onPitch)
  useEffect(() => { latest.current = onPitch })
  useEffect(() => {
    let current = true
    recordingSettings().then((s) => { if (current) setInput(s.input) }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [])
  useEffect(() => {
    if (!ready) return
    const timer = setInterval(() => {
      const sound = recorder.listen()
      const now = performance.now()
      if (fine) latest.current(now - BETWEEN_MS, sound ? voicePitch(sound.samples.slice(0, -Math.round((BETWEEN_MS / 1000) * sound.rate)), sound.rate) : null)
      latest.current(now, sound ? voicePitch(sound.samples, sound.rate) : null)
    }, EVERY_MS)
    return () => clearInterval(timer)
  }, [ready, fine])
  const change = (next: AudioInput) => {
    setInput(next)
    setError('')
    setOn(true)
    recordingSettings().then((s) => repository.saveLocalSetting('recording', { ...s, input: next })).catch((e: unknown) => setError(errorText(e)))
  }
  return {
    ready,
    microphone: (
      <>
        <div className="row"><InputPicker label="Listen to" inputs={inputs} input={input} onChange={change} />{ready && <Level />}</div>
        {error && <div className="row"><p role="alert" className="error">{error}</p>
          {!on && <button onClick={() => { setError(''); setOn(true) }}>Try again</button>}</div>}
      </>
    ),
  }
}
