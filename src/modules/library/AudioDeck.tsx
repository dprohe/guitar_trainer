import { useCallback, useEffect, useRef } from 'react'
import { fileUrl } from '../../ui/files'
import type { DeckEvents } from './deck'
import { LinkedFile } from './LinkedFile'
import { VolumeSlider } from './VolumeSlider'

interface Props {
  fileId: string
  name: string
  events: DeckEvents
}

export function AudioDeck({ fileId, name, events }: Props) {
  return (
    <LinkedFile fileId={fileId} name={name} type="audio">
      {(path) => <Player path={path} name={name} events={events} />}
    </LinkedFile>
  )
}

function Player({ path, name, events }: { path: string; name: string; events: DeckEvents }) {
  const element = useRef<HTMLAudioElement>(null)
  const latest = useRef(events)
  useEffect(() => { latest.current = events }, [events])
  const setVolume = useCallback((volume: number) => { if (element.current) element.current.volume = volume }, [])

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
      <audio ref={element} src={fileUrl(path)} preload="auto"
        onLoadedMetadata={(e) => ready(e.currentTarget)}
        onPlaying={() => latest.current.onState('playing')}
        // Reaching the end also reports a pause, just before the end itself.
        onPause={(e) => { if (!e.currentTarget.ended) latest.current.onState('paused') }}
        onEnded={() => latest.current.onState('ended')}
        onError={() => latest.current.onError(`“${name}” could not be played. It may be damaged or in a format this app cannot read.`)} />
      <span>🎵 {name}</span>
      <VolumeSlider onChange={setVolume} />
    </div>
  )
}
