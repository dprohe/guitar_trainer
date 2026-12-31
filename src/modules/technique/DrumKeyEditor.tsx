import type { DrumKind } from '../../core/events'
import {
  ALWAYS, DRUM_KINDS, drumKind, headName, HEADS, HIGHEST_LINE, inKit, lineName, LOWEST_LINE, placeOf, sameLooking, setPlace, USUAL_KEY, type Head,
} from '../../core/technique/drumKey'
import { useDrumKey } from '../../ui/drumKey'
import { audio } from '../../ui/services'
import { DrumSign } from './DrumStaff'

const LINES = Array.from({ length: LOWEST_LINE - HIGHEST_LINE + 1 }, (_, i) => HIGHEST_LINE + i)

/** Which drums there are, and where each is written */
export function DrumKeyEditor() {
  const { key, change } = useDrumKey()
  const alike = sameLooking(key)
  const toggle = (id: DrumKind, on: boolean) => change({ ...key, missing: on ? key.missing.filter((d) => d !== id) : [...key.missing, id] })
  return (
    <>
      <p>Choose the drums and cymbals you have, and where each is written. This changes all exercises, your own patterns and the drums in
        tab files. In a song you can also choose to see them as in the file.</p>
      <p className="hint">Exercises use another drum in place of one you do not have.</p>
      {alike.map((group) => (
        <p key={group.join()} role="alert">{group.map((d) => drumKind(d).name).join(' and ')} look the same. Give one of them another place or notehead.</p>
      ))}
      <div className="scroll"><table className="drum-key">
        <thead><tr><th>In my kit</th><th /><th>Place</th><th>Notehead</th></tr></thead>
        <tbody>
          {DRUM_KINDS.map(({ id, name }) => {
            const place = placeOf(key, id)
            const on = inKit(key, id)
            return (
              <tr key={id}>
                <td><label><input type="checkbox" checked={on} disabled={ALWAYS.includes(id)} onChange={(e) => toggle(id, e.target.checked)} /> {name}</label></td>
                <td>{on && <button className="sign" aria-label={`Listen to ${name}`} onClick={() => audio().hit(id)}><DrumSign drum={id} drumKey={key} /></button>}</td>
                <td>{on && (
                  <select aria-label={`Place of ${name}`} value={place.line} onChange={(e) => change(setPlace(key, id, { ...place, line: Number(e.target.value) }))}>
                    {LINES.map((l) => <option key={l} value={l}>{lineName(l)}</option>)}
                  </select>
                )}</td>
                <td>{on && (
                  <select aria-label={`Notehead of ${name}`} value={place.head} onChange={(e) => change(setPlace(key, id, { ...place, head: e.target.value as Head }))}>
                    {HEADS.map((h) => <option key={h.id} value={h.id}>{headName(id, h.id)}</option>)}
                  </select>
                )}</td>
              </tr>
            )
          })}
        </tbody>
      </table></div>
      <div className="row"><button onClick={() => change(USUAL_KEY)}>Back to the usual key</button></div>
    </>
  )
}
