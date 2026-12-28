import type { PlayStyle } from '../../core/quiz/types'

export const STYLE_LABELS: Record<PlayStyle, string> = {
  ascending: 'One at a time, going up',
  descending: 'One at a time, going down',
  together: 'All together',
}

export function dimensionLabel(name: string, value: string): string {
  if (name === 'style') return STYLE_LABELS[value as PlayStyle] ?? value
  return `Octave ${value}`
}
