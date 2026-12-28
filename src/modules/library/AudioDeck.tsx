import { useEffect, useRef, useState } from 'react'
import { audioUrl, canUseFiles, findFile, pickAudio, relinkFile } from '../../ui/files'
import { errorText, repository } from '../../ui/services'
import type { DeckEvents } from './deck'

interface Props {
  fileId: string
  /** Name of the file, shown when it has to be found again */
  name: string
  events: DeckEvents
}

export function AudioDeck({ fileId, name, events }: Props) {
  const element = useRef<HTMLAudioElement>(null)
  const latest = useRef(events)
  useEffect(() => { latest.current = events }, [events])
  /** null means the file is not where it used to be */
  const [path, setPath] = useState<string | null>()
  const [volume, setVolume] = useState<number>()
  const [message, setMessage] = useState('')

  useEffect(() => {
    let current = true
    Promise.all([findFile(fileId), repository.localSetting('mediaVolume', 0.8)]).then(([found, saved]) => {
      if (!current) return
      setVolume(saved)
      setPath(found)
    }, (e: unknown) => { if (current) latest.current.onError(errorText(e)) })
    return () => { current = false }
  }, [fileId])

  useEffect(() => {
    if (element.current && volume !== undefined) element.current.volume = volume
  }, [volume, path])

  const find = async () => {
    try {
      const [file] = await pickAudio(false)
      if (!file) return
      const others = await relinkFile(fileId, file.path)
      setMessage(others ? `Also found ${others} other ${others === 1 ? 'file' : 'files'} from the same folder.` : '')
      setPath(file.path)
    } catch (e) {
      latest.current.onError(errorText(e))
    }
  }

  if (path === undefined) return null
  if (path === null) {
    return canUseFiles()
      ? <p role="alert">“{name}” is not where it used to be. <button onClick={() => void find()}>Find the file</button></p>
      : <p role="alert">Audio files can only be played in the Windows app.</p>
  }
  const ready = (audio: HTMLAudioElement) => latest.current.onReady({
    // Pausing before playback has begun rejects the promise, which is harmless. Real problems reach onError.
    play: () => { audio.play().catch(() => undefined) },
    pause: () => audio.pause(),
    seek: (time) => { audio.currentTime = time },
    setRate: (rate) => { audio.playbackRate = rate },
    time: () => audio.currentTime,
    duration: () => audio.duration,
  }, '')
  return (
    <div className="row">
      <audio ref={element} src={audioUrl(path)} preload="auto"
        onLoadedMetadata={(e) => ready(e.currentTarget)}
        onPlaying={() => latest.current.onState('playing')}
        // Reaching the end also reports a pause, just before the end itself.
        onPause={(e) => { if (!e.currentTarget.ended) latest.current.onState('paused') }}
        onEnded={() => latest.current.onState('ended')}
        onError={() => latest.current.onError(`“${name}” could not be played. It may be damaged or in a format this app cannot read.`)} />
      <span>🎵 {name}</span>
      <label>Volume{' '}
        <input type="range" min={0} max={1} step={0.05} value={volume}
          onChange={(e) => {
            const next = Number(e.target.value)
            setVolume(next)
            repository.saveLocalSetting('mediaVolume', next).catch((x: unknown) => latest.current.onError(errorText(x)))
          }} />
      </label>
      <span role="status">{message}</span>
    </div>
  )
}
