import { useEffect, useMemo, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { Pattern } from '../../core/technique/patterns'
import { handsOf, type KeyNote, type PianoPart } from '../../core/technique/piano'
import { spell, parseNote, pitchName, toMidi } from '../../core/theory/notes'
import { Keyboard, keyRange } from '../../ui/Keyboard'

const HAND = { R: { look: 'right', name: 'right hand' }, L: { look: 'left', name: 'left hand' } } as const

/** The notes held at a beat. Before the music starts these are the first ones, to put the hands in place. */
export const heldAt = (part: PianoPart, beat: number): KeyNote[] => (beat < 0
  ? handsOf(part).flatMap((h) => { const own = part.notes.filter((n) => n.hand === h); return own.filter((n) => n.beat === own[0]!.beat) })
  : part.notes.filter((n) => n.beat <= beat + 1e-6 && n.beat + n.duration > beat + 1e-6))

/** The keys to press now, with the finger for each */
export function PianoKeys({ pattern, part, position, pressed }: {
  pattern: Pattern; part: PianoPart; position: () => PassInfo | null
  /** Keys held on a real keyboard, and whether each was wrong */
  pressed: ReadonlyMap<number, boolean>
}) {
  /** The place in `times` that is heard now; -1 before the first */
  const [at, setAt] = useState(-1)
  const times = useMemo(() => [...new Set(part.notes.flatMap((n) => [n.beat, n.beat + n.duration]))].sort((a, b) => a - b), [part])
  const range = useMemo(() => {
    const all = part.notes.map((n) => toMidi(n.note))
    return keyRange(Math.min(...all), Math.max(...all))
  }, [part])
  useEffect(() => {
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const now = position()
      const beat = now ? now.beat - now.lead : -1
      setAt(beat < 0 ? -1 : times.findLastIndex((t) => t <= beat + 1e-6))
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [pattern, position, times])
  const held = new Map(heldAt(part, at < 0 ? -1 : times[at]!).map((n) => [toMidi(n.note), n]))
  return (
    <Keyboard range={range} label="Keys to press" mark={(midi) => {
      const n = held.get(midi)
      const wrong = pressed.get(midi)
      if (wrong || (!n && wrong !== undefined)) return { text: wrong ? '✗' : '', look: wrong ? 'bad' : 'plain', held: true, says: wrong ? 'pressed, but not written here' : 'pressed' }
      return n && { held: wrong !== undefined, text: n.finger, look: HAND[n.hand].look, says: `${pitchName(n.note)}, ${HAND[n.hand].name}${n.finger ? `, finger ${n.finger}` : ''}` }
    }} />
  )
}

/** The notes of a scale or chord over two octaves. The root stands out. */
export function NoteKeys({ root, degrees, label }: { root: string; degrees: readonly string[]; label: string }) {
  const names = new Map(spell(parseNote(root), degrees).map((n) => [toMidi(n) % 12, pitchName(n)]))
  const home = toMidi(parseNote(root)) % 12
  return (
    <Keyboard range={[60, 83]} label={label} mark={(midi) => {
      const name = names.get(midi % 12)
      if (!name) return undefined
      return { text: name, look: midi % 12 === home ? 'strong' : 'plain', says: midi % 12 === home ? `${name}, root` : name }
    }} />
  )
}
