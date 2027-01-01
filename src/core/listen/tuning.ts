/** What the user can change about finding notes, each from -5 to 5. 0 is what suits most. */
export interface HearingTuning {
  /** More finds softer strokes, less counts a stroke twice less often. */
  strokes: number
  /** More ignores louder sounds of fingers. */
  faint: number
  /** More ignores louder echoes. */
  echoes: number
  /** More finds quicker hammer-ons, less ignores a pitch that wobbles. */
  slurs: number
  /** More ignores louder hum and hiss. */
  noise: number
}
export const USUAL_TUNING: HearingTuning = { strokes: 0, faint: 0, echoes: 0, slurs: 0, noise: 0 }
export const MOST = 5
export const TUNING_KEYS = ['strokes', 'faint', 'echoes', 'slurs', 'noise'] as const

/** Reads what was saved, and leaves out anything that makes no sense */
export function readTuning(saved: Partial<Record<string, unknown>> | undefined): HearingTuning {
  const value = (key: string) => {
    const v = saved?.[key]
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(-MOST, Math.min(MOST, Math.round(v))) : 0
  }
  return { strokes: value('strokes'), faint: value('faint'), echoes: value('echoes'), slurs: value('slurs'), noise: value('noise') }
}

/** What the settings mean for the note finder */
export function limitsOf({ strokes, faint, echoes, slurs, noise }: HearingTuning) {
  const touch = 0.12 * 1.35 ** faint
  return {
    /** How much the spectrum has to grow for a new stroke, compared with what is usual around it */
    growth: 2.5 * 1.25 ** -strokes,
    least: 0.04 * 1.3 ** -strokes,
    /** Seconds within which there is only one stroke */
    apart: 0.045 * 1.12 ** Math.max(0, -strokes),
    /** Nobody plays the same note again within this time. Two strings that ring together can sound like it. */
    again: 0.075 * 1.12 ** Math.max(0, -strokes),
    /**
     * A finger that lands on the next fret already sounds the new note, but much more quietly than a stroke. Sounds below this share
     * of the usual strength are not strokes.
     */
    touch,
    /** Up to this share it may be a soft stroke. */
    soft: Math.max(touch, Math.min(0.6, 0.25 * 1.35 ** faint)),
    /** An echo has less than this share of the strength of its note. */
    echo: 0.4 + (echoes > 0 ? 0.1 : 0.08) * echoes,
    /** A new pitch without a stroke has to last this long, in seconds */
    settle: 0.03 * 1.25 ** -slurs,
    /** In half steps. Always less than one, or a hammer-on to the next fret would be lost */
    change: 0.6 + 0.06 * Math.max(0, -slurs),
    /** Hum and noise stay below this share of the loudest recent sound. */
    floor: 0.03 * 1.4 ** noise,
    /** Below this there is only noise, however quiet the input is */
    quiet: 0.0006 * 1.5 ** noise,
  }
}
