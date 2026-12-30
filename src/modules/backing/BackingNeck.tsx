import { useState } from 'react'
import type { Advice } from '../../core/backing/advice'
import type { BackingChord } from '../../core/backing/backing'
import { pitchAt, type Neck } from '../../core/theory/fretboard'
import { parseNote, pitchName, spell, toMidi } from '../../core/theory/notes'
import { Fretboard } from '../../ui/Fretboard'
import { Keyboard } from '../../ui/Keyboard'

const FRETS = [0, 15] as const

/** Three octaves from C3 */
const KEYS = [48, 83] as const

/** The notes to improvise with, on a neck or else on piano keys. Those of the chord that is playing stand out. */
export function BackingNeck({ neck, keyNote, advice, chord }: { neck?: Neck | undefined; keyNote: string; advice: Advice; chord: BackingChord }) {
  const [chosen, setChosen] = useState<string>()
  const scale = advice.scales.find((s) => s.id === chosen) ?? advice.scales[0]!
  const names = new Map(spell(parseNote(keyNote), scale.degrees).map((n) => [toMidi(n) % 12, pitchName(n)]))
  const tones = new Map(chord.tones.map((t) => [t.pitch, t.name]))
  return (
    <>
      <h3>Notes to improvise with</h3>
      <div className="row">
        <label>Scale{' '}
          <select value={scale.id} onChange={(e) => setChosen(e.target.value)}>
            {advice.scales.map((s) => <option key={s.id} value={s.id}>{keyNote} {s.name.toLowerCase()}</option>)}
          </select>
        </label>
        <span className="hint">{advice.exact ? 'These scales fit every chord.' : 'No scale holds every note of these chords. These come close; let the chord notes guide you.'}</span>
      </div>
      <p>{neck ? 'Filled notes' : 'Dark blue keys'} belong to <strong>{chord.name}</strong>: <span data-testid="chord-tones">{chord.tones.map((t) => t.name).join(' ')}</span></p>
      {!neck && <Keyboard range={KEYS} label="Notes to improvise with" mark={(midi) => {
        const inChord = tones.get(midi % 12)
        const name = inChord ?? names.get(midi % 12)
        return name ? { text: name, look: inChord ? 'strong' : 'plain', says: inChord ? `${name}, in the chord` : name } : undefined
      }} />}
      {neck && <Fretboard neck={neck} strings={neck.strings} frets={FRETS} label="Notes to improvise with" cell={(string, fret) => {
        const pitch = pitchAt({ string, fret }, neck) % 12
        const inChord = tones.get(pitch)
        const name = inChord ?? names.get(pitch)
        if (!name) return null
        return <span className={inChord ? 'marker' : 'marker plain'} role="img"
          aria-label={`${neck.names[string]} string, fret ${fret}: ${name}${inChord ? ', in the chord' : ''}`}>{name}</span>
      }} />}
    </>
  )
}
