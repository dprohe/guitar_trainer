/** What the player needs from any kind of recording. Times are in seconds. */
export interface Deck {
  play(): void
  pause(): void
  seek(time: number): void
  /** 1 is full speed */
  setRate(rate: number): void
  time(): number
  duration(): number
}

export interface DeckEvents {
  onReady: (deck: Deck, title: string) => void
  /** Also fires when playback is controlled from inside the video itself */
  onState: (state: 'playing' | 'paused' | 'ended') => void
  /** The speed really in use, which may differ from the one asked for */
  onRate: (rate: number) => void
  onError: (message: string) => void
}
