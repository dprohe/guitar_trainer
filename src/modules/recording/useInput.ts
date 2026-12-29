import { useEffect, useRef, useState } from 'react'
import { audioInputs, type AudioInput } from '../../audio/recorder'
import { errorText, recorder } from '../../ui/services'

function explain(e: unknown): string {
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError') return 'The app may not use the microphone. Allow it in the settings of this device.'
    if (e.name === 'NotFoundError') return 'No microphone or other input was found.'
    if (e.name === 'NotReadableError') return 'The input could not be opened. Another program may be using it.'
  }
  return errorText(e)
}

/** Holds an input open while there is one. `onFail` is also told when a cable is pulled out later. */
export function useInput(input: AudioInput | undefined, onFail: (text: string, input: AudioInput) => void) {
  const [ready, setReady] = useState(false)
  const [inputs, setInputs] = useState<AudioInput[]>([])
  const failed = useRef(onFail)
  useEffect(() => { failed.current = onFail })
  const id = input?.id
  const label = input?.label
  useEffect(() => {
    if (id === undefined) return
    const input = { id, label: label ?? '' }
    let current = true
    const fail = (text: string) => {
      setReady(false)
      failed.current(text, input)
    }
    const refresh = async () => {
      const found = await audioInputs()
      if (current) setInputs(found)
    }
    recorder.onLost = () => fail('The input was disconnected.')
    recorder.acquire(input).then(async () => {
      await refresh()
      if (current) setReady(true)
    }).catch(async (e: unknown) => {
      // Another input can then be chosen instead.
      await refresh().catch(() => undefined)
      if (current) fail(explain(e))
    })
    const changed = () => void refresh()
    navigator.mediaDevices.addEventListener('devicechange', changed)
    return () => {
      current = false
      setReady(false)
      recorder.onLost = undefined
      navigator.mediaDevices.removeEventListener('devicechange', changed)
      recorder.release()
    }
  }, [id, label])
  return { ready, inputs }
}
