import type { model } from '@coderline/alphatab'
import type { DrumKind } from '../../core/events'
import { drumKind, type DrumKey, type Head } from '../../core/technique/drumKey'
import { hasStrings, type InstrumentId } from '../../core/instrument'
import type { Expected } from '../../core/listen/stringJudge'
import type { StringedId } from '../../core/theory/fretboard'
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

/** Drums as numbered in MIDI */
const MIDI_DRUMS: Partial<Record<number, DrumKind>> = {
  35: 'kick', 36: 'kick', 37: 'rim', 38: 'snare', 40: 'snare', 41: 'tom4', 43: 'tom3', 45: 'tom2', 47: 'tom2', 48: 'tom1', 50: 'tom1',
  42: 'hat', 44: 'pedal', 46: 'open', 49: 'crash', 57: 'crash2', 52: 'china', 55: 'splash', 51: 'ride', 59: 'ride', 53: 'bell',
}

/** Writes the drums that the user has moved in their own places. The others stay as they are in the file. */
export function applyDrumKey(at: typeof import('@coderline/alphatab'), score: model.Score, { places }: DrumKey): void {
  if (Object.keys(places).length === 0) return
  const { MusicFontSymbol: Symbol, InstrumentArticulation } = at.model
  const HEADS: Record<Head, model.MusicFontSymbol> = {
    round: Symbol.NoteheadBlack, x: Symbol.NoteheadXBlack, circle: Symbol.NoteheadCircleX, diamond: Symbol.NoteheadDiamondBlack, triangle: Symbol.NoteheadTriangleUpBlack,
  }
  for (const track of score.tracks) for (const staff of track.staves) {
    if (!staff.isPercussion) continue
    const moved = new Map<string, number>()
    const own = track.percussionArticulations
    for (const bar of staff.bars) for (const voice of bar.voices) for (const beat of voice.beats) for (const note of beat.notes) {
      const midi = note.realValue
      const drum = MIDI_DRUMS[midi]
      const place = drum && places[drum]
      if (!place) continue
      const before = own[note.percussionArticulation]
      const name = `${note.percussionArticulation}/${midi}`
      let index = moved.get(name)
      if (index === undefined) {
        const next = new InstrumentArticulation()
        Object.assign(next, before)
        next.elementType = before?.elementType ?? drumKind(drum).name
        next.outputMidiNumber = midi
        // The file counts lines in the same way as the drum key.
        next.staffLine = place.line
        next.noteHeadDefault = HEADS[place.head]
        if (place.head !== 'round' || !before) next.noteHeadHalf = next.noteHeadWhole = HEADS[place.head]
        index = own.push(next) - 1
        next.id = 1000 + index
        moved.set(name, index)
      }
      note.percussionArticulation = index
    }
  }
}

/** The sounds of each instrument, as numbered in MIDI */
const PROGRAMS: Record<StringedId, readonly [number, number]> = { guitar: [24, 31], bass: [32, 39] }

/** The part someone most likely wants to see: their own instrument, or else anything with tab. */
export function bestTrack(score: model.Score, instrument: InstrumentId = 'guitar'): number {
  const find = (test: (t: model.Track) => boolean) => score.tracks.findIndex(test)
  const hasNotes = (t: model.Track) => t.staves.some((s) => countNotes(s) > 0)
  const hasTab = (t: model.Track) => t.staves.some((s) => s.isStringed) && hasNotes(t)
  if (instrument === 'piano') {
    // A piano part has two staves, or at least the sound of a piano.
    const plain = (t: model.Track) => hasNotes(t) && !t.staves.some((s) => s.isPercussion || s.isStringed)
    return [find((t) => plain(t) && t.playbackInfo.program <= 7), find((t) => plain(t) && t.staves.length > 1), find(plain), find(hasNotes)].find((i) => i >= 0) ?? 0
  }
  if (instrument === 'voice') {
    // Often called that, or else it has the sound of a choir.
    const sung = (t: model.Track) => hasNotes(t) && !t.staves.some((s) => s.isPercussion)
    return [find((t) => sung(t) && /vo(ice|cal|x)|sing|melod|lyric/i.test(t.name)), find((t) => sung(t) && t.playbackInfo.program >= 52 && t.playbackInfo.program <= 54), find(sung)]
      .find((i) => i >= 0) ?? 0
  }
  if (!hasStrings(instrument)) {
    const drums = find((t) => t.staves.some((s) => s.isPercussion) && hasNotes(t))
    return drums >= 0 ? drums : Math.max(0, find(hasNotes))
  }
  const [low, high] = PROGRAMS[instrument]
  const own = find((t) => hasTab(t) && t.playbackInfo.program >= low && t.playbackInfo.program <= high)
  return [own, find(hasTab), find(hasNotes)].find((i) => i >= 0) ?? 0
}

/** Notes that begin within this many seconds are a chord, or a grace note with its main note. */
const TOGETHER = 0.045

export interface SongPart {
  notes: Expected[]
  /** In seconds at the original speed */
  length: number
  /** Where this position of the player lies in the section */
  secondsAt: (tick: number) => number
}

/** The notes of a track as they are heard, with repeats, swing and changes of tempo. Notes are only checked where there is one at a time. */
export function songPart(at: typeof import('@coderline/alphatab'), score: model.Score, track: number, bars: { from: number; to: number } | null): SongPart {
  const heard: { tick: number; midi: number }[] = []
  const tempos: { tick: number; tempo: number }[] = []
  const nothing = () => undefined
  const generator = new at.midi.MidiFileGenerator(score, null, {
    addTimeSignature: nothing, addRest: nothing, addControlChange: nothing, addProgramChange: nothing, addNoteBend: nothing, addBend: nothing,
    finishTrack: nothing, addTickShift: nothing, addMetronome: nothing,
    addNote: (of, tick, _length, midi) => { if (of === track) heard.push({ tick, midi }) },
    addTempo: (tick, tempo) => tempos.push({ tick, tempo }),
  })
  generator.generate()
  const lookup = generator.tickLookup
  const start = bars ? lookup.getMasterBarStart(score.masterBars[bars.from - 1]!) : 0
  const end = bars ? lookup.getMasterBar(score.masterBars[bars.to - 1]!).end : lookup.masterBars.at(-1)?.end ?? 0
  tempos.sort((a, b) => a.tick - b.tick)
  const QUARTER = 960
  const fromZero = (tick: number) => {
    let [seconds, before, tempo] = [0, 0, tempos[0]?.tempo ?? score.tempo]
    for (const change of tempos) {
      if (change.tick >= tick) break
      seconds += ((change.tick - before) / QUARTER) * (60 / tempo)
      before = change.tick
      tempo = change.tempo
    }
    return seconds + ((tick - before) / QUARTER) * (60 / tempo)
  }
  const zero = fromZero(start)
  const secondsAt = (tick: number) => fromZero(tick) - zero

  // Muted strings have no pitch to check.
  const dead = new Set<number>()
  for (const bar of lookup.masterBars) for (const staff of score.tracks[track]!.staves) for (const voice of staff.bars[bar.masterBar.index]?.voices ?? []) {
    for (const beat of voice.beats) if (beat.notes.some((n) => n.isDead)) dead.add(bar.start + beat.playbackStart)
  }
  const inside = heard.filter((n) => n.tick >= start && n.tick < end).sort((a, b) => a.tick - b.tick)
    .map((n): Expected => ({
      beat: secondsAt(n.tick), midi: n.midi, muted: dead.has(n.tick),
      bar: (lookup.masterBars.find((b) => n.tick >= b.start && n.tick < b.end)?.masterBar.index ?? 0) + 1,
    }))
  const notes = inside.map((n, i) => {
    const close = [inside[i - 1], inside[i + 1]].some((other) => other && Math.abs(other.beat - n.beat) < TOGETHER)
    return close ? { ...n, muted: true } : n
  })
  return { notes, length: secondsAt(end), secondsAt }
}

export const trackName = (score: model.Score, index: number) => score.tracks[index]?.name.trim() || `Track ${index + 1}`
