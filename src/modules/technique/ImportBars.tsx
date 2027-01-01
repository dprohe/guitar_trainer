import { useRef, useState, type ChangeEvent } from 'react'
import type { model } from '@coderline/alphatab'
import { instrumentOf } from '../../core/instrument'
import type { CustomPattern } from '../../core/technique/customPattern'
import { importBars, MAX_BARS } from '../../core/technique/importPattern'
import { Panel } from '../../ui/Panel'
import { errorText } from '../../ui/services'
import { bestTrack, readScore, trackName } from '../library/tabFile'
import { writtenBars } from '../library/tabBars'

interface Props {
  draft: CustomPattern
  onImport: (next: CustomPattern) => void
  /** Takes back the last import; missing if there is none */
  onUndo?: (() => void) | undefined
}
const count = (n: number) => (n === 1 ? '1 note' : `${n} notes`)

/** Copies some bars of a tab file into the editor. Nothing stays connected to the file. */
export function ImportBars({ draft, onImport, onUndo }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<{ name: string; score: model.Score }>()
  const [track, setTrack] = useState(0)
  const [[from, to], setBars] = useState<readonly [number, number]>([1, 1])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const last = file?.score.masterBars.length ?? 1

  const open = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    setError('')
    setMessage('')
    try {
      const score = await readScore(new Uint8Array(await chosen.arrayBuffer()))
      setFile({ name: chosen.name, score })
      setTrack(bestTrack(score, instrumentOf(draft)))
      setBars([1, Math.min(2, score.masterBars.length)])
    } catch (problem) {
      setFile(undefined)
      setError(errorText(problem))
    }
  }
  const copy = () => {
    setError('')
    setMessage('')
    try {
      const bars = writtenBars(file!.score, track, { from, to })
      const { pattern, moved, left } = importBars(draft, bars)
      const copied = Object.keys(pattern.cells).length
      if (copied === 0) throw new Error('There are no notes in these bars that can be copied. Is it the right track?')
      const without = left + bars.skipped
      onImport(pattern)
      setMessage([`Copied ${count(copied)}.`, moved > 0 && `${count(moved)} moved to the nearest step, because the grid goes no finer than sixteenth notes and triplets.`,
        without > 0 && `${count(without)} could not be copied, such as grace notes, muted strings, or notes that this instrument does not have.`].filter(Boolean).join(' '))
    } catch (problem) {
      setError(errorText(problem))
    }
  }
  const valid = Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= from && to <= last && to - from < MAX_BARS

  return (
    <Panel id="import-bars" title="Copy it from a Guitar Pro or MusicXML file" open={false}>
      <div className="row">
        <button onClick={() => input.current?.click()}>{file ? 'Choose another file' : 'Choose a file'}</button>
        <input ref={input} type="file" hidden aria-label="Tab file" onChange={(e) => void open(e)} />
        {file && <span>{file.name}</span>}
      </div>
      {file && <>
        <div className="row">
          <label>Track{' '}
            <select aria-label="Track" value={track} onChange={(e) => setTrack(Number(e.target.value))}>
              {file.score.tracks.map((t, i) => <option key={t.index} value={i}>{trackName(file.score, i)}</option>)}
            </select>
          </label>
          <label>Bars{' '}<input type="number" aria-label="First bar" min={1} max={last} value={from || ''} onChange={(e) => setBars([Number(e.target.value), to])} /></label>
          <label>to{' '}<input type="number" aria-label="Last bar" min={1} max={last} value={to || ''} onChange={(e) => setBars([from, Number(e.target.value)])} /></label>
          <span className="hint">of {last}, at most {MAX_BARS} at a time</span>
        </div>
        <div className="row">
          <button className="primary" disabled={!valid} onClick={copy}>Copy the notes</button>
          <button disabled={!onUndo} onClick={() => { setMessage(''); onUndo?.() }}>Undo the copy</button>
        </div>
        <p className="hint">This takes the place of what is in the pattern. You can then change it like any other, and the file is not needed any more.</p>
      </>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </Panel>
  )
}
