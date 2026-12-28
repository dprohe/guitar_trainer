import { chordChangePattern, parseChordChangeId } from './chordChanges'
import { customToPattern, type CustomPattern } from './customPattern'
import { TECHNIQUE_EXERCISES } from './exercises'
import type { Pattern } from './patterns'
import { parseScalePatternId, scalePattern } from './scalePatterns'

/** Finds the pattern behind a saved id, or undefined if it no longer exists. */
export function findPattern(id: string, custom: readonly CustomPattern[]): Pattern | undefined {
  const spec = parseScalePatternId(id)
  if (spec) return scalePattern(spec)
  const changes = parseChordChangeId(id)
  if (changes) return chordChangePattern(changes)
  const own = custom.find((c) => `custom|${c.id}` === id && !c.deleted)
  if (own) return customToPattern(own)
  return TECHNIQUE_EXERCISES.flatMap((g) => g.patterns).find((p) => p.id === id)
}
