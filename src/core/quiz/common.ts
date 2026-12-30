import type { NoteEvent } from '../events'
import type { ChordType } from '../theory/chords'
import { COMMON_ROOTS, parseDegree, parseNote, pitchName, spell, toMidi, type Note } from '../theory/notes'
import type { Option, Question, Rng } from './types'

export function pick<T>(list: readonly T[], rng: Rng): T {
  const item = list[Math.floor(rng() * list.length)]
  if (item === undefined) throw new Error('Nothing to choose from')
  return item
}

export function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

export function chosen(catalogue: readonly Option[], items: readonly string[], minimum: number): Option[] {
  const found = catalogue.filter((o) => items.includes(o.id))
  if (found.length < minimum) {
    throw new Error(minimum === 1 ? 'Choose at least one item.' : 'Choose at least two items.')
  }
  return found
}

export const named = (list: readonly { id: string; name: string }[]): Option[] =>
  list.map(({ id, name }) => ({ id, label: name }))

export function judge(question: Question, response: readonly string[]): boolean {
  if (question.accepts) return question.accepts(response)
  if (question.response === 'notes' || question.response === 'keys') {
    return response.length === question.answers.length && response.every((r) => question.answers.includes(r))
  }
  return response.length === 1 && question.answers.includes(response[0]!)
}

/** A random root whose spelling needs no double sharps or flats. */
export function readableRoot(degrees: readonly string[], rng: Rng): Note {
  const roots = COMMON_ROOTS.map((r) => parseNote(`${r}3`))
  return pick(roots.filter((r) => spell(r, degrees).every((n) => Math.abs(n.accidental) <= 1)), rng)
}

export const together = (midi: readonly number[]): NoteEvent[] =>
  midi.map((m) => ({ beat: 0, duration: 3, midi: m }))

export const inOrder = (midi: readonly number[], step = 0.5): NoteEvent[] =>
  midi.map((m, i) => ({ beat: i * step, duration: i === midi.length - 1 ? 1 : step, midi: m }))

/** Semitones of each chord type; asked for hundreds of times per question. */
const semitones = new Map<ChordType, { degree: string; above: number }[]>()

function pitchSet(root: number, type: ChordType, skip?: string): Set<number> {
  let parts = semitones.get(type)
  if (!parts) {
    parts = type.degrees.map((degree) => ({ degree, above: parseDegree(degree).semitones }))
    semitones.set(type, parts)
  }
  return new Set(parts.filter((p) => p.degree !== skip).map((p) => (root + p.above) % 12))
}

const CHOICES = 8
const chordId = (root: string, type: ChordType) => `${root}:${type.id}`

/**
 * The right chord among others that share as many notes as possible. Chords with
 * exactly the same notes (C6 and Am7) are left out, since both would be right. So are
 * those that `shown` could be without their fifth: D diminished is also F minor 6.
 */
export function chordChoices(root: Note, type: ChordType, types: readonly ChordType[], rng: Rng, shown?: ReadonlySet<number>) {
  const name = pitchName(root)
  const target = pitchSet(toMidi(root), type)
  const couldBe = (r: number, t: ChordType, full: ReadonlySet<number>) => {
    if (!shown) return false
    const bare = pitchSet(r, t, '5')
    return [...shown].every((p) => full.has(p)) && [...bare].every((p) => shown.has(p))
  }
  const others = COMMON_ROOTS.map((r) => ({ r, midi: toMidi(parseNote(r)) })).flatMap(({ r, midi }) => types.map((t) => {
    const set = pitchSet(midi, t)
    const shared = [...set].filter((p) => target.has(p)).length
    return { root: r as string, type: t, same: (shared === set.size && shared === target.size) || couldBe(midi, t, set), rank: shared + rng() }
  })).filter((c) => !c.same)
  others.sort((a, b) => b.rank - a.rank)
  const roots: readonly string[] = COMMON_ROOTS
  const all = [{ root: name, type }, ...others.slice(0, CHOICES - 1)].sort((a, b) =>
    roots.indexOf(a.root) - roots.indexOf(b.root) || types.indexOf(a.type) - types.indexOf(b.type))
  return {
    options: all.map((c): Option => ({ id: chordId(c.root, c.type), label: `${c.root} ${c.type.name.toLowerCase()}` })),
    answers: [chordId(name, type)],
    recordAs: ([answer]: readonly string[]) => {
      const [answeredRoot, answeredType] = answer!.split(':')
      return answeredRoot === name ? answeredType! : WRONG_ROOT
    },
  }
}

/** Kept as the answer when the chord was named with the wrong root. */
export const WRONG_ROOT = 'wrongRoot'
