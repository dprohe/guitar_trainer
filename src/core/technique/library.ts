import { chordChangePattern, COMMON_CHANGES, parseChordChangeId } from './chordChanges'
import { customToPattern, type CustomPattern } from './customPattern'
import { TECHNIQUE_EXERCISES } from './exercises'
import { parsePickId, PICK_EXERCISES, pickPattern } from './fingerpicking'
import type { Pattern } from './patterns'
import { parseScalePatternId, scalePattern } from './scalePatterns'
import { parseStrumId, STRUM_EXERCISES, strumPattern } from './strumming'

/** Groups of exercises without a picker of their own */
export const PLAIN_EXERCISES = TECHNIQUE_EXERCISES.filter((g) => g !== COMMON_CHANGES && g !== STRUM_EXERCISES && g !== PICK_EXERCISES)

/** Every part of Technique that has patterns. Saved sessions refer to these ids, so they must not change. */
export const PATTERN_SECTIONS: readonly { id: string; title: string }[] = [
  { id: 'scales', title: 'Scales' },
  { id: 'chords', title: 'Chord changes' },
  { id: 'strumming', title: STRUM_EXERCISES.title },
  { id: 'picking', title: PICK_EXERCISES.title },
  ...PLAIN_EXERCISES.map((g) => ({ id: g.title, title: g.title })),
  { id: 'custom', title: 'Your patterns' },
]

/** The part of Technique that a pattern belongs to: one with a picker of its own, or the title of a group of exercises */
export function sectionOf(id: string): string | undefined {
  if (parseScalePatternId(id)) return 'scales'
  if (parseChordChangeId(id)) return 'chords'
  if (parseStrumId(id)) return 'strumming'
  if (parsePickId(id)) return 'picking'
  if (id.startsWith('custom|')) return 'custom'
  return TECHNIQUE_EXERCISES.find((g) => g.patterns.some((p) => p.id === id))?.title
}

/** Finds the pattern behind a saved id, or undefined if it no longer exists. */
export function findPattern(id: string, custom: readonly CustomPattern[]): Pattern | undefined {
  const spec = parseScalePatternId(id)
  if (spec) return scalePattern(spec)
  const changes = parseChordChangeId(id)
  if (changes) return chordChangePattern(changes)
  const strum = parseStrumId(id)
  if (strum) return strumPattern(strum)
  const picking = parsePickId(id)
  if (picking) return pickPattern(picking)
  const own = custom.find((c) => `custom|${c.id}` === id && !c.deleted)
  if (own) return customToPattern(own)
  return TECHNIQUE_EXERCISES.flatMap((g) => g.patterns).find((p) => p.id === id)
}
