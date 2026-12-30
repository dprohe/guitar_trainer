/** A note placed in musical time. Beats become seconds only at playback. */
export interface NoteEvent {
  beat: number
  /** Length in beats */
  duration: number
  midi: number
  /** Loudness relative to a normal note */
  gain?: number
  /** A short thud instead of a ringing note */
  muted?: boolean
  /** Played by the bass instead of the chosen instrument, or by the left hand on a piano */
  part?: 'bass' | 'left'
}

export type DrumKind =
  | 'kick' | 'snare' | 'rim' | 'hat' | 'open' | 'pedal' | 'ride' | 'bell' | 'crash' | 'crash2' | 'splash' | 'china' | 'tom1' | 'tom2' | 'tom3' | 'tom4'

export interface DrumEvent {
  beat: number
  drum: DrumKind
  gain: number
}

export type ClickKind = 'accent' | 'beat' | 'sub'

export interface ClickEvent {
  beat: number
  click: ClickKind
  /** Count-in clicks are heard even when the metronome is off */
  countIn?: boolean
}

export type SoundEvent = NoteEvent | ClickEvent | DrumEvent

/** One time through a repeating pattern. */
export interface LoopPass {
  events: readonly SoundEvent[]
  /** Total length, including the count-in */
  beats: number
  /** Beats of count-in before the pattern itself */
  lead: number
  tempo: number
}
