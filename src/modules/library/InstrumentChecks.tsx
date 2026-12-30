import { INSTRUMENTS } from '../../core/instrument'
import { isFor, setFor, type MediaItem } from '../../core/library/media'

/** Which instruments something is played on. The last one cannot be switched off. */
export function InstrumentChecks({ item, of = '', onChange }: { item: MediaItem; of?: string; onChange: (item: MediaItem) => void }) {
  const only = INSTRUMENTS.filter((i) => isFor(item, i.id)).length === 1
  return INSTRUMENTS.map((i) => {
    const on = isFor(item, i.id)
    return (
      <label key={i.id} className="nowrap"><input type="checkbox" aria-label={of ? `${i.name}: ${of}` : `Played on ${i.name.toLowerCase()}`} checked={on} disabled={on && only}
        onChange={(e) => onChange(setFor(item, i.id, e.target.checked))} /> {i.name}{' '}</label>
    )
  })
}
