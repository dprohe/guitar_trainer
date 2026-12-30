import type { model } from '@coderline/alphatab'
import type { InstrumentId } from '../../core/instrument'
import { fileUrl } from '../../ui/files'

/** Loaded only when needed, because it is much larger than the rest of the app. */
export const loadAlphaTab = () => import('@coderline/alphatab')

const countNotes = (staff: model.Staff) => staff.bars.reduce((total, bar) =>
  total + bar.voices.reduce((n, voice) => n + voice.beats.reduce((m, beat) => m + beat.notes.length, 0), 0), 0)

/**
 * MuseScore writes a guitar part shown as notation plus tab as two staves with the same notes,
 * which would sound twice. Keeps the tab one, which can show both.
 */
export function mergeLinkedStaves(score: model.Score): void {
  for (const track of score.tracks) {
    if (track.staves.length !== 2) continue
    const tab = track.staves.find((s) => s.isStringed)
    const plain = track.staves.find((s) => !s.isStringed && !s.isPercussion)
    if (!tab || !plain || countNotes(tab) !== countNotes(plain)) continue
    tab.bars.forEach((bar, i) => {
      const other = plain.bars[i]
      if (other) Object.assign(bar, { clef: other.clef, clefOttava: other.clefOttava })
    })
    tab.displayTranspositionPitch = plain.displayTranspositionPitch
    track.staves = [tab]
    tab.index = 0
  }
}

export async function loadScore(path: string): Promise<model.Score> {
  const [{ importer }, response] = await Promise.all([loadAlphaTab(), fetch(fileUrl(path))])
  if (!response.ok) throw new Error('The file could not be opened.')
  const bytes = new Uint8Array(await response.arrayBuffer())
  let score: model.Score
  try {
    score = importer.ScoreLoader.loadScoreFromBytes(bytes)
  } catch {
    throw new Error('This file could not be read. It may be damaged or not a Guitar Pro or MusicXML file.')
  }
  mergeLinkedStaves(score)
  return score
}

/** The sounds of each instrument, as numbered in MIDI */
const PROGRAMS: Record<InstrumentId, readonly [number, number]> = { guitar: [24, 31], bass: [32, 39] }

/** The part someone most likely wants to see: their own instrument, or else anything with tab. */
export function bestTrack(score: model.Score, instrument: InstrumentId = 'guitar'): number {
  const find = (test: (t: model.Track) => boolean) => score.tracks.findIndex(test)
  const hasNotes = (t: model.Track) => t.staves.some((s) => countNotes(s) > 0)
  const hasTab = (t: model.Track) => t.staves.some((s) => s.isStringed) && hasNotes(t)
  const [low, high] = PROGRAMS[instrument]
  const own = find((t) => hasTab(t) && t.playbackInfo.program >= low && t.playbackInfo.program <= high)
  return [own, find(hasTab), find(hasNotes)].find((i) => i >= 0) ?? 0
}

export const trackName = (score: model.Score, index: number) => score.tracks[index]?.name.trim() || `Track ${index + 1}`
