import { useEffect, useState } from 'react'
import { BACKING_PROGRESSIONS, BASSES, CHORD_BARS, DRUMS, STYLES, type Backing } from '../../core/backing/backing'
import { findStrum, STRUMS_READY, strumText, type SavedStrum, type Strumming } from '../../core/technique/strumming'
import { COMMON_ROOTS } from '../../core/theory/notes'
import { PROGRESSIONS } from '../../core/theory/progressions'
import { Panel } from '../../ui/Panel'
import { repository } from '../../ui/services'

interface Props {
  value: Backing
  onChange: (value: Backing, bpm?: number) => void
}

const sameStrum = (a: Strumming, b: Strumming) => findStrum([a], b) !== undefined

export function BackingFields({ value, onChange }: Props) {
  const [own, setOwn] = useState<{ strums: SavedStrum[]; progressions: string[] }>({ strums: [], progressions: [] })
  useEffect(() => {
    let current = true
    Promise.all([repository.strums(), repository.customProgressions()]).then(
      ([strums, progressions]) => { if (current) setOwn({ strums, progressions }) }, console.error)
    return () => { current = false }
  }, [])
  const change = (part: Partial<Backing>, bpm?: number) => {
    const next = { ...value, ...part }
    // Half a bar is not possible with an odd number of beats.
    if (!Number.isInteger(next.bars * next.strum.beatsPerBar)) next.bars = 1
    onChange(next, bpm)
  }
  const style = STYLES.find((s) => s.bass === value.bass && s.drums === value.drums && sameStrum(s.strum, value.strum))
  const strums = [...STRUMS_READY, ...own.strums]
  const strum = findStrum(strums, value.strum)
  const names = new Set(BACKING_PROGRESSIONS.map((p) => p.text))
  const others = PROGRESSIONS.filter((p) => !names.has(p.id)).map((p) => p.id)
  const listed = [...names, ...others, ...own.progressions].includes(value.progression)
  const select = <T extends string | number>(label: string, now: T, options: readonly { id: T; name: string }[], set: (id: T) => void) => (
    <label>{label}
      <select value={now} onChange={(e) => set(options.find((o) => String(o.id) === e.target.value)!.id)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  )
  return (
    <>
      <div className="fields">
        <label>Style
          <select value={style?.id ?? ''} onChange={(e) => {
            const next = STYLES.find((s) => s.id === e.target.value)
            if (next) change({ strum: next.strum, bass: next.bass, drums: next.drums }, next.bpm)
          }}>
            {!style && <option value="">Your own mix</option>}
            {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {select('Key', value.key, COMMON_ROOTS.map((r) => ({ id: r as string, name: r })), (key) => change({ key }))}
        {select('Time on each chord', value.bars, CHORD_BARS.filter((c) => Number.isInteger(c.id * value.strum.beatsPerBar)), (bars) => change({ bars }))}
        <label>Ready-made chords
          <select value={listed ? value.progression : ''} onChange={(e) => { if (e.target.value) change({ progression: e.target.value }) }}>
            {!listed && <option value="">Your own chords</option>}
            {BACKING_PROGRESSIONS.map((p) => <option key={p.text} value={p.text}>{p.name}</option>)}
            <optgroup label="More">{others.map((p) => <option key={p}>{p}</option>)}</optgroup>
            {own.progressions.length > 0 && <optgroup label="From ear training">{own.progressions.map((p) => <option key={p}>{p}</option>)}</optgroup>}
          </select>
        </label>
      </div>
      <label className="line">Chords in roman numerals
        <input className="wide" value={value.progression} onChange={(e) => change({ progression: e.target.value })} />
      </label>
      <p className="hint">Capitals are major and small letters minor, such as I → vi → ii7 → V7. Use b for flat: bVII. Repeat a chord to stay on it.</p>
      <Panel id="backing-parts" title="Advanced: strum, bass and drums" open={false}>
        <div className="fields">
          {select('Strum', strum?.id ?? '', [...(strum ? [] : [{ id: '', name: strumText(value.strum) }]), ...strums.map((s) => ({ id: s.id, name: s.name }))], (id) => {
            const next = strums.find((s) => s.id === id)
            if (next) change({ strum: { steps: next.steps, beatsPerBar: next.beatsPerBar, perBeat: next.perBeat, swing: next.swing } })
          })}
          {select('Bass', value.bass, BASSES, (bass) => change({ bass }))}
          {select('Drums', value.drums, DRUMS, (drums) => change({ drums }))}
        </div>
        <p className="hint">The strum also decides the beats per bar and the swing. Strums you save in Technique appear here.</p>
      </Panel>
    </>
  )
}
