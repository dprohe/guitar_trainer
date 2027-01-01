import type { model } from '@coderline/alphatab'
import type { WrittenBars, WrittenNote } from '../../core/technique/importPattern'

const QUARTER = 960

/** The notes of some bars of a track as they are written: once, and without swing. `skipped` counts those that are not plain notes. */
export function writtenBars(score: model.Score, track: number, { from, to }: { from: number; to: number }): WrittenBars & { skipped: number } {
  const masters = score.masterBars.slice(from - 1, to)
  const lengthOf = (m: model.MasterBar) => (m.timeSignatureNumerator * 4) / m.timeSignatureDenominator
  const beatsPerBar = lengthOf(masters[0]!)
  if (masters.some((m) => lengthOf(m) !== beatsPerBar)) throw new Error('The time signature changes within these bars. Choose bars that all have the same one.')
  const staves = score.tracks[track]!.staves
  const notes: WrittenNote[] = []
  let skipped = 0
  for (const staff of staves) masters.forEach((master, index) => {
    for (const voice of staff.bars[master.index]?.voices ?? []) for (const beat of voice.beats) for (const note of beat.notes) {
      if (note.isTieDestination && note.tieOrigin) {
        // The note before goes on.
        const before = notes.findLast((n) => n.midi === note.realValue && Math.abs(n.beat + n.duration - (index * beatsPerBar + beat.displayStart / QUARTER)) < 0.01)
        if (before) before.duration += beat.displayDuration / QUARTER
        continue
      }
      // Grace notes have no time of their own, and muted strings no pitch.
      if (beat.graceType !== 0 || note.isDead) { skipped++; continue }
      const origin = note.isHammerPullDestination ? note.hammerPullOrigin : null
      notes.push({
        beat: index * beatsPerBar + beat.displayStart / QUARTER, duration: beat.displayDuration / QUARTER, midi: note.realValue,
        ...(staff.isStringed && !staff.isPercussion && { string: staff.tuning.length - note.string + 1, fret: note.fret }),
        ...(origin && { slur: note.fret > origin.fret ? 'h' as const : 'p' as const }),
        ...(staves.length > 1 && { hand: staff.index === 0 ? 'R' as const : 'L' as const }),
        ...(note.isGhost && { ghost: true }), ...(note.accentuated !== 0 && { accent: true }),
      })
    }
  })
  const bar = staves[0]!.bars[from - 1]!
  const title = score.title.trim()
  const range = from === to ? `bar ${from}` : `bars ${from} to ${to}`
  return { name: (title ? `${title}, ${range}` : `Imported ${range}`).slice(0, 80), bars: masters.length, beatsPerBar, fifths: bar.keySignature, minor: Number(bar.keySignatureType) === 1, notes, skipped }
}
