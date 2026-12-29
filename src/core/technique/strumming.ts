import { parseShapeId, shapePositions, shapeSymbol, type ChordShape } from '../theory/chordShapes'
import { chordGain } from './chordChanges'
import type { Pattern, TabNote } from './patterns'

/** One or two bars of strumming, without chords. Backing tracks can use the same. */
export interface Strumming {
  /** One character per step: d is down, u is up, x is muted and . is nothing. Capitals are accents. */
  steps: string
  beatsPerBar: number
  /** 2 for eighth notes, 3 for triplets, 4 for sixteenth notes */
  perBeat: number
  /** Long-short instead of even */
  swing: boolean
}

/** A strum that the user has saved. Shared by all profiles, and synced. */
export interface SavedStrum extends Strumming {
  id: string
  name: string
  updatedAt: number
  deleted?: boolean
}

export interface StrumSpec extends Strumming {
  /** Shape ids in playing order. Without any, all strings are muted. */
  chords: readonly string[]
  barsEach: number
}

export const STRUM_NOTES: readonly { id: number; name: string }[] = [
  { id: 2, name: 'Eighth notes' }, { id: 3, name: 'Triplets' }, { id: 4, name: 'Sixteenth notes' },
]
export const STRUM_BEATS = { min: 2, max: 7 }
export const STRUM_BARS = [1, 2]
const MAX_CHORDS = 8

const strum = (id: string, name: string, steps: string, beatsPerBar = 4, perBeat = 2, swing = false) =>
  ({ id, name, steps, beatsPerBar, perBeat, swing })

export const STRUMS_READY: readonly (Strumming & { id: string; name: string })[] = [
  strum('beats', 'Down on every beat', 'd.d.d.d.'),
  strum('eighths', 'Down and up', 'dudududu'),
  strum('folk', 'Folk strum', 'd.du.udu'),
  strum('build', 'Two beats down, then down-up', 'd.d.dudu'),
  strum('backbeat', 'Accents on 2 and 4', 'duDuduDu'),
  strum('muted', 'Muted on 2 and 4', 'd.xu.uxu'),
  strum('offbeat', 'Offbeats only', '.u.u.u.u'),
  strum('shuffle', 'Shuffle', 'dudududu', 4, 2, true),
  strum('waltz', 'Waltz', 'D.dudu', 3),
  strum('six-eight', '6/8 ballad', 'DudDud', 2, 3),
  strum('sixteenths', 'Sixteenth-note pop', 'd...d.du.u.ud.du', 4, 4),
  strum('funk', 'Funk sixteenths', 'Dux.xuDux.xudux.', 4, 4),
]

export const canSwing = (perBeat: number) => perBeat !== 3
const sameStrum = (a: Strumming, b: Strumming) => a.steps === b.steps && a.beatsPerBar === b.beatsPerBar
  && a.perBeat === b.perBeat && (a.swing && canSwing(a.perBeat)) === (b.swing && canSwing(b.perBeat))
export const findStrum = <T extends Strumming>(list: readonly T[], s: Strumming) => list.find((other) => sameStrum(other, s))
export const barsOf = (s: Strumming) => s.steps.length / (s.beatsPerBar * s.perBeat)

/** Throws a readable error if it cannot be played. */
export function checkStrum(s: Strumming): void {
  const whole = STRUM_BARS.includes(barsOf(s)) && STRUM_NOTES.some((n) => n.id === s.perBeat)
    && Number.isInteger(s.beatsPerBar) && s.beatsPerBar >= STRUM_BEATS.min && s.beatsPerBar <= STRUM_BEATS.max
  if (!whole || !/^[duxDUX.]+$/.test(s.steps)) throw new Error('This strum cannot be played.')
  if (!/[^.]/.test(s.steps)) throw new Error('Add at least one strum.')
}

export function strumId(s: StrumSpec): string {
  // With a single chord these are the same thing, and should share one history.
  const barsEach = s.chords.length > 1 ? s.barsEach : 1
  return ['strum', s.steps, s.beatsPerBar, s.perBeat, s.swing && canSwing(s.perBeat) ? 'swing' : 'even', barsEach,
    s.chords.join(',') || 'muted'].join('|')
}

export function parseStrumId(id: string): (StrumSpec & { shapes: ChordShape[] }) | undefined {
  const [kind, steps, beats, perBeat, feel, each, list, ...rest] = id.split('|')
  if (kind !== 'strum' || !list || rest.length) return undefined
  const chords = list === 'muted' ? [] : list.split(',')
  const shapes = chords.flatMap((c) => parseShapeId(c) ?? [])
  const spec = { steps: steps!, beatsPerBar: Number(beats), perBeat: Number(perBeat), swing: feel === 'swing', chords, shapes, barsEach: Number(each) }
  if (shapes.length !== chords.length || chords.length > MAX_CHORDS || !STRUM_BARS.includes(spec.barsEach)) return undefined
  try {
    checkStrum(spec)
  } catch {
    return undefined
  }
  // Anything written differently would split one history in two.
  return strumId(spec) === id ? spec : undefined
}

/** The hand keeps moving down and up, so each step has its own direction, also when it misses the strings. */
export const handGoes = (step: number, perBeat: number): 'd' | 'u' => (perBeat === 3 ? step % 3 : step) % 2 === 0 ? 'd' : 'u'

/** Where a step falls, in beats from the start */
export function stepBeat(step: number, { perBeat, swing }: Strumming): number {
  const [beat, part] = [Math.floor(step / perBeat), step % perBeat]
  if (!swing || !canSwing(perBeat)) return beat + part / perBeat
  return beat + (perBeat === 2 ? [0, 2 / 3] : [0, 1 / 3, 1 / 2, 5 / 6])[part]!
}

export function countName(step: number, { perBeat, beatsPerBar }: Strumming): string {
  const part = step % perBeat
  if (part === 0) return String((Math.floor(step / perBeat) % beatsPerBar) + 1)
  return { 2: ['', '&'], 3: ['', '&', 'a'], 4: ['', 'e', '&', 'a'] }[perBeat]![part]!
}

/** What a tap on a step changes it to: nothing, the natural direction, the other one, muted, and round again */
export function nextStroke(steps: string, step: number, perBeat: number): string {
  const [now, natural] = [steps[step]!, handGoes(step, perBeat)]
  const order = ['.', natural, natural === 'd' ? 'u' : 'd', 'x']
  const next = order[(order.indexOf(now.toLowerCase()) + 1) % order.length]!
  return put(steps, step, isAccent(now) ? next.toUpperCase() : next)
}
export const isAccent = (stroke: string) => stroke !== stroke.toLowerCase()
export const toggleAccent = (steps: string, step: number) =>
  put(steps, step, isAccent(steps[step]!) ? steps[step]!.toLowerCase() : steps[step]!.toUpperCase())
const put = (steps: string, step: number, stroke: string) => steps.slice(0, step) + stroke + steps.slice(step + 1)

/** Keeps strums at the same musical time where they still fit. */
export function reshape(s: Strumming, to: { beatsPerBar?: number; perBeat?: number; bars?: number }): Strumming {
  const { beatsPerBar = s.beatsPerBar, perBeat = s.perBeat, bars = barsOf(s) } = to
  const old = barsOf(s)
  const steps = Array.from({ length: bars * beatsPerBar * perBeat }, (_, i) => {
    const [bar, inBar] = [Math.floor(i / (beatsPerBar * perBeat)), i % (beatsPerBar * perBeat)]
    const from = (inBar * s.perBeat) / perBeat
    // An added bar begins as a copy of the first.
    return Number.isInteger(from) && from < s.beatsPerBar * s.perBeat
      ? s.steps[(bar % old) * s.beatsPerBar * s.perBeat + from]! : '.'
  })
  return { steps: steps.join(''), beatsPerBar, perBeat, swing: s.swing }
}

/** Seconds between neighboring strings */
const ACROSS = 0.006
/** An upstroke rarely reaches the low strings. */
const UP_STRINGS = 4
const LOUD = { accent: 1, down: 0.7, up: 0.6 }
/** Used without a chord */
const ALL_OPEN = [6, 5, 4, 3, 2, 1].map((string) => ({ string, fret: 0 }))

const ARROWS: Record<string, string> = { d: '↓', u: '↑', x: '✕', '.': '·' }
export const strumText = (s: Strumming) => [...s.steps].map((c) => ARROWS[c.toLowerCase()]!).join('')

/** The strum over `beats` beats. Each shape lasts `beatsEach` beats; without shapes all strings are muted. */
export function strumNotes(s: Strumming, shapes: readonly ChordShape[], beatsEach: number, beats: number): TabNote[] {
  const { steps, perBeat, beatsPerBar } = s
  const shapeAt = (beat: number): ChordShape | undefined => shapes[Math.floor(beat / beatsEach) % shapes.length]
  const notes: TabNote[] = []
  for (let i = 0; i < beats * perBeat; i++) {
    const stroke = steps[i % steps.length]!
    if (stroke === '.') continue
    const kind = stroke.toLowerCase()
    const direction = kind === 'x' ? handGoes(i % (beatsPerBar * perBeat), perBeat) : (kind as 'd' | 'u')
    const shape = shapeAt(Math.floor(i / perBeat))
    const held = shape ? shapePositions(shape) : ALL_OPEN
    const hit = direction === 'd' ? held : held.slice(-UP_STRINGS).reverse()
    const loud = isAccent(stroke) ? LOUD.accent : direction === 'd' ? LOUD.down : LOUD.up
    hit.forEach((p, n) => notes.push({
      ...p, beat: stepBeat(i, s), duration: 0, after: n * ACROSS, gain: chordGain(held.length) * loud,
      ...(n === 0 ? { stroke: direction === 'd' ? 'down' : 'up' } : {}), ...(kind === 'x' || !shape ? { muted: true } : {}),
    }))
  }
  // Every string rings until it is hit again, the whole chord is muted, or the chord changes.
  notes.forEach((note, i) => {
    let change = beats
    for (let b = (Math.floor(note.beat / beatsEach) + 1) * beatsEach; b < beats; b += beatsEach) {
      if (shapeAt(b)?.id === shapeAt(note.beat)?.id) continue
      change = b
      break
    }
    let next = i + 1
    while (next < notes.length && !(notes[next]!.beat > note.beat && (notes[next]!.string === note.string || notes[next]!.muted))) next++
    note.duration = Math.min(notes[next]?.beat ?? beats, change) - note.beat
  })
  return notes
}

export function strumPattern(spec: StrumSpec): Pattern {
  const parsed = parseStrumId(strumId(spec))
  if (!parsed) throw new Error('This strum cannot be played.')
  const { shapes, beatsPerBar, perBeat, barsEach } = parsed
  const round = Math.max(1, shapes.length) * barsEach
  // Repeated until both the chords and the strum come out even.
  let bars = round
  while (bars % barsOf(parsed) !== 0) bars += round
  const notes = strumNotes(parsed, shapes, barsEach * beatsPerBar, bars * beatsPerBar)
  const ready = findStrum(STRUMS_READY, parsed)
  return {
    id: strumId(spec),
    name: [ready?.name ?? `Strum ${strumText(parsed)}${parsed.swing ? ' swing' : ''}`,
      shapes.map(shapeSymbol).join(' – ') || 'muted strings', ...(barsEach > 1 ? [`${barsEach} bars each`] : [])].join(' · '),
    beatsPerBar, bars, notes, defaultTempo: perBeat === 4 ? 60 : 70,
    chords: shapes.length ? Array.from({ length: bars / barsEach }, (_, i) => (
      { beat: i * barsEach * beatsPerBar, name: shapeSymbol(shapes[i % shapes.length]!) })) : [],
  }
}

const example = (id: string, ...chords: string[]) =>
  strumPattern({ ...STRUMS_READY.find((s) => s.id === id)!, chords, barsEach: 1 })

/** What a practice session can choose from, alongside what the user has practiced */
export const STRUM_EXERCISES = {
  title: 'Strumming',
  patterns: [
    example('beats', 'E:min:open'), example('eighths', 'E:min:open'),
    example('folk', 'G:maj:open', 'D:maj:open', 'E:min:open', 'C:maj:open'), example('backbeat', 'A:min:open'),
    example('muted', 'E:min:open'), example('shuffle', 'E:7:open'), example('waltz', 'G:maj:open'),
    example('sixteenths', 'A:min:open'), example('funk'),
  ],
}
