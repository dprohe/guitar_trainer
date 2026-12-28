export interface ProgressionType {
  /** Doubles as the numeral text, so user-defined entries work the same way */
  id: string
  group: string
}

const group = (name: string, ...items: string[]): ProgressionType[] =>
  items.map((id) => ({ id, group: name }))

export const PROGRESSIONS: readonly ProgressionType[] = [
  ...group('Major', 'I -> IV', 'I -> V', 'I -> vi', 'I -> IV -> V -> I', 'I -> V -> vi -> IV',
    'I -> vi -> IV -> V', 'ii7 -> V7 -> Imaj7'),
  ...group('Minor', 'i -> iv', 'i -> V7', 'i -> iv -> v -> i', 'i -> bVI -> bIII -> bVII',
    'i -> bVII -> bVI -> V7', 'iiø7 -> V7 -> i7'),
  ...group('Modal', 'i -> IV', 'I -> bVII -> IV -> I', 'I -> II', 'i -> bII'),
  ...group('Blues and rock', 'I7 -> IV7 -> V7 -> I7', 'I -> bIII -> IV', 'I -> III -> IV -> iv'),
]
