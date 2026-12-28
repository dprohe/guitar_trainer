import { useEffect, useRef } from 'react'
import type { DeckEvents } from './deck'

/** The parts of YouTube's IFrame Player API used here. */
interface YouTubePlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  setPlaybackRate(rate: number): void
  getCurrentTime(): number
  getDuration(): number
  /** Not documented, so it may be missing */
  getVideoData?(): { title?: string }
  destroy(): void
}
interface YouTubeApi {
  Player: new (element: HTMLElement, options: object) => YouTubePlayer
}
declare global {
  interface Window {
    YT?: YouTubeApi
    onYouTubeIframeAPIReady?: () => void
  }
}

const ERRORS: Record<number, string> = {
  2: 'YouTube does not recognize this video. Check the link.',
  5: 'YouTube could not play this video here.',
  100: 'This video was removed or is private.',
  101: 'The owner of this video only allows it to be played on YouTube itself.',
  150: 'The owner of this video only allows it to be played on YouTube itself.',
  153: 'YouTube did not accept the request from this app.',
}
const STATES: Record<number, 'playing' | 'paused' | 'ended'> = { 0: 'ended', 1: 'playing', 2: 'paused' }

let api: Promise<YouTubeApi> | undefined
function loadApi(): Promise<YouTubeApi> {
  api ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      api = undefined // so that opening the song again tries once more
      script.remove()
      reject(new Error('YouTube could not be reached. Check the internet connection, then open this again.'))
    }
    document.head.append(script)
  })
  return api
}

export function YouTubeDeck({ videoId, events }: { videoId: string; events: DeckEvents }) {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef(events)
  useEffect(() => { latest.current = events }, [events])

  useEffect(() => {
    let player: YouTubePlayer | undefined
    let closed = false
    const parent = box.current!
    loadApi().then((yt) => {
      if (closed) return
      // YouTube replaces this element, so React must not know about it.
      const target = parent.appendChild(document.createElement('div'))
      const created = new yt.Player(target, {
        videoId, width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => {
            if (closed) return
            latest.current.onReady({
              play: () => created.playVideo(), pause: () => created.pauseVideo(),
              seek: (t) => created.seekTo(t, true), setRate: (r) => created.setPlaybackRate(r),
              time: () => created.getCurrentTime(), duration: () => created.getDuration(),
            }, created.getVideoData?.().title ?? '')
          },
          onStateChange: (e: { data: number }) => {
            const state = STATES[e.data]
            if (state && !closed) latest.current.onState(state)
          },
          onPlaybackRateChange: (e: { data: number }) => { if (!closed) latest.current.onRate(e.data) },
          onError: (e: { data: number }) => {
            if (!closed) latest.current.onError(ERRORS[e.data] ?? `YouTube reported error ${e.data}.`)
          },
        },
      })
      player = created
    }).catch((e: Error) => { if (!closed) latest.current.onError(e.message) })

    // Clicking the video moves the keyboard into it, which would disable the rating keys.
    const reclaim = () => setTimeout(() => {
      if (document.activeElement instanceof HTMLIFrameElement) document.activeElement.blur()
    })
    window.addEventListener('blur', reclaim)
    return () => {
      closed = true
      window.removeEventListener('blur', reclaim)
      player?.destroy()
      parent.replaceChildren()
    }
  }, [videoId])

  return <div className="video" ref={box} />
}
