import type { model } from '@coderline/alphatab'
import { withDrumSounds } from '../../core/library/musicXml'
import { MIDI_DRUMS, TOGETHER, type SongNote } from '../../core/listen/songNotes'
import { drumKind, placeOf, type DrumKey, type Head } from '../../core/technique/drumKey'
import { hasStrings, type InstrumentId } from '../../core/instrument'
import type { Expected } from '../../core/listen/stringJudge'
import type { Hand } from '../../core/technique/piano'
import type { StringedId } from '../../core/theory/fretboard'
import { fileUrl } from '../../ui/files'

/** Loaded only when needed, because it is much larger than the rest of the app. */
export const loadAlphaTab = () => import('@coderline/alphatab')

const countNotes = (staff: model.Staff) => staff.bars.reduce((total, bar) =>
  total + bar.voices.reduce((n, voice) => n + voice.beats.reduce((m, beat) => m + beat.notes.length, 0), 0), 0)

/** Whether a staff can be shown as tab. Guitar Pro gives drums strings as well, although nothing is written on them. */
export const isTab = (staff: model.Staff) => staff.isStringed && !staff.isPercussion

/**
 * MuseScore writes a guitar part shown as notation plus tab as two staves with the same notes,
 * which would sound twice. Keeps the tab one, which can show both.
 */
export function mergeLinkedStaves(score: model.Score): void {
  for (const track of score.tracks) {
    if (track.staves.length !== 2) continue
    const tab = track.staves.find(isTab)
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
  const response = await fetch(fileUrl(path))
  if (!response.ok) throw new Error('The file could not be opened.')
  return readScore(new Uint8Array(await response.arrayBuffer()))
}

export async function readScore(file: Uint8Array<ArrayBuffer>): Promise<model.Score> {
  const [{ importer }, bytes] = await Promise.all([loadAlphaTab(), withDrumSounds(file)])
  let score: model.Score
  try {
    score = importer.ScoreLoader.loadScoreFromBytes(bytes)
  } catch {
    throw new Error('This file could not be read. It may be damaged or not a Guitar Pro or MusicXML file.')
  }
  mergeLinkedStaves(score)
  return score
}

interface AsWritten { articulation: number; head: model.MusicFontSymbol | undefined }
/** How the drums of each open file were written in it */
const inFile = new WeakMap<model.Score, { notes: Map<model.Note, AsWritten>; drums: Map<model.Track, number> }>()

/** Ways to play a drum that the library knows by number, for files that do not describe their drums themselves */
const RIM_SHOT = 91
const HALF_OPEN = 92
const CHOKED = [94, 95, 97, 98, 29]
const ON_THE_EDGE = [93]

/** Writes all drums as in the drum key, or without one, as they are in the file. Marks such as those for ghost notes and rim shots stay. */
export function applyDrumKey(at: typeof import('@coderline/alphatab'), score: model.Score, key: DrumKey | null): void {
  const { MusicFontSymbol: Symbol, InstrumentArticulation, NoteStyle } = at.model
  const HEADS: Record<Head, readonly [model.MusicFontSymbol, model.MusicFontSymbol, model.MusicFontSymbol]> = {
    round: [Symbol.NoteheadBlack, Symbol.NoteheadHalf, Symbol.NoteheadWhole], x: [Symbol.NoteheadXBlack, Symbol.NoteheadXHalf, Symbol.NoteheadXWhole],
    circle: [Symbol.NoteheadCircleX, Symbol.NoteheadCircleX, Symbol.NoteheadCircleX],
    diamond: [Symbol.NoteheadDiamondBlack, Symbol.NoteheadDiamondHalf, Symbol.NoteheadDiamondWhole],
    triangle: [Symbol.NoteheadTriangleUpBlack, Symbol.NoteheadTriangleUpHalf, Symbol.NoteheadTriangleUpWhole],
  }
  const file = inFile.get(score) ?? { notes: new Map<model.Note, AsWritten>(), drums: new Map(score.tracks.map((t) => [t, t.percussionArticulations.length])) }
  inFile.set(score, file)
  const originals = file.notes
  // Without this the list would grow, until the numbers of drums that are not in it led to the wrong ones.
  for (const [track, count] of file.drums) track.percussionArticulations.length = count
  for (const [note, { articulation, head }] of originals) {
    note.percussionArticulation = articulation
    if (note.style) note.style.noteHead = head
  }
  if (!key) return
  const [open, closed] = [placeOf(key, 'open'), placeOf(key, 'hat')]
  const openLooksClosed = open.line === closed.line && open.head === closed.head
  for (const track of score.tracks) for (const staff of track.staves) {
    if (!staff.isPercussion) continue
    const own = track.percussionArticulations
    const written = new Map<string, number>()
    for (const bar of staff.bars) for (const voice of bar.voices) for (const beat of voice.beats) for (const note of beat.notes) {
      const midi = note.realValue
      const drum = MIDI_DRUMS[midi]
      if (!drum) continue
      const id = note.percussionArticulation
      const before = own[id]
      if (!originals.has(note)) originals.set(note, { articulation: id, head: note.style?.noteHead })
      const head = note.style?.noteHead ?? (before && before.noteHeadDefault >= 0 ? before.noteHeadDefault : undefined)
      // These look different from the usual stroke on purpose.
      const special = drum === 'snare' && (id === RIM_SHOT || (head !== undefined && !HEADS.round.includes(head))) ? head ?? Symbol.NoteheadDiamondWhite
        : drum === 'open' && (id === HALF_OPEN || head === Symbol.NoteheadCircleSlash) ? Symbol.NoteheadCircleSlash : undefined
      const name = `${id}/${midi}/${special}`
      let index = written.get(name)
      if (index === undefined) {
        const place = placeOf(key, drum)
        const next = new InstrumentArticulation()
        if (before) Object.assign(next, before)
        else {
          if (CHOKED.includes(id)) Object.assign(next, { techniqueSymbol: Symbol.ArticStaccatoAbove, techniqueSymbolPlacement: at.model.TechniqueSymbolPlacement.Outside })
          if (ON_THE_EDGE.includes(id)) Object.assign(next, { techniqueSymbol: Symbol.PictEdgeOfCymbal, techniqueSymbolPlacement: at.model.TechniqueSymbolPlacement.Above })
          next.elementType = drumKind(drum).name
        }
        next.outputMidiNumber = midi
        // The file counts lines in the same way as the drum key.
        next.staffLine = place.line
        const usual = HEADS[drum === 'open' && openLooksClosed ? 'circle' : place.head]
        ;[next.noteHeadDefault, next.noteHeadHalf, next.noteHeadWhole] = special === undefined ? usual : [special, special, special]
        index = own.push(next) - 1
        next.id = 1000 + index
        written.set(name, index)
      }
      note.percussionArticulation = index
      // MusicXML keeps the notehead with each note, which would come first.
      if (note.style?.noteHead !== undefined) {
        const colors = note.style.colors
        note.style = new NoteStyle()
        note.style.colors = colors
      }
    }
  }
}

/** The sounds of each instrument, as numbered in MIDI */
const PROGRAMS: Record<StringedId, readonly [number, number]> = { guitar: [24, 31], bass: [32, 39] }

/** The part someone most likely wants to see: their own instrument, or else anything with tab. */
export function bestTrack(score: model.Score, instrument: InstrumentId = 'guitar'): number {
  const find = (test: (t: model.Track) => boolean) => score.tracks.findIndex(test)
  const hasNotes = (t: model.Track) => t.staves.some((s) => countNotes(s) > 0)
  const hasTab = (t: model.Track) => t.staves.some(isTab) && hasNotes(t)
  if (instrument === 'piano') {
    // A piano part has the sound of a piano, or at least two staves. In Guitar Pro files it can have strings.
    const pitched = (t: model.Track) => hasNotes(t) && !t.staves.some((s) => s.isPercussion)
    const plain = (t: model.Track) => pitched(t) && !t.staves.some(isTab)
    return [find((t) => pitched(t) && t.playbackInfo.program <= 7), find((t) => plain(t) && t.staves.length > 1), find(plain), find(pitched), find(hasNotes)].find((i) => i >= 0) ?? 0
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

export interface SongPart {
  /** For a guitar or bass, of which only single notes can be told from the sound */
  notes: Expected[]
  /** Everything that is played, chords as well */
  all: SongNote[]
  isDrums: boolean
  /** In seconds at the original speed */
  length: number
  /** Where this position of the player lies in the section */
  secondsAt: (tick: number) => number
}

/** The notes of a track as they are heard, with repeats, swing and changes of tempo */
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
  const { staves } = score.tracks[track]!
  /** The upper staff of a piano is for the right hand. */
  const hands = new Map<string, Hand>()
  for (const bar of lookup.masterBars) for (const staff of staves) for (const voice of staff.bars[bar.masterBar.index]?.voices ?? []) {
    for (const beat of voice.beats) {
      if (beat.notes.some((n) => n.isDead)) dead.add(bar.start + beat.playbackStart)
      for (const n of beat.notes) hands.set(`${bar.start + beat.playbackStart}/${n.realValue}`, staff.index === 0 ? 'R' : 'L')
    }
  }
  const inside = heard.filter((n) => n.tick >= start && n.tick < end).sort((a, b) => a.tick - b.tick)
    .map((n): Expected & { tick: number } => ({
      tick: n.tick, beat: secondsAt(n.tick), midi: n.midi, muted: dead.has(n.tick),
      bar: (lookup.masterBars.find((b) => n.tick >= b.start && n.tick < b.end)?.masterBar.index ?? 0) + 1,
    }))
  const notes = inside.map((n, i) => {
    const close = [inside[i - 1], inside[i + 1]].some((other) => other && Math.abs(other.beat - n.beat) < TOGETHER)
    return close ? { ...n, muted: true } : n
  })
  // Grace notes and broken chords are not played exactly where they are written, so for them it is a guess.
  const all = inside.map(({ tick, beat, midi, bar }): SongNote => (
    { beat, midi, bar: bar!, ...(staves.length > 1 && { hand: hands.get(`${tick}/${midi}`) ?? (midi >= 60 ? 'R' : 'L') }) }))
  return { notes, all, isDrums: staves.some((s) => s.isPercussion), length: secondsAt(end), secondsAt }
}

export const trackName = (score: model.Score, index: number) => score.tracks[index]?.name.trim() || `Track ${index + 1}`
