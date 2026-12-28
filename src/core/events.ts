/** A note placed in musical time. Beats become seconds only at playback. */
export interface NoteEvent {
  beat: number
  /** Length in beats */
  duration: number
  midi: number
}
