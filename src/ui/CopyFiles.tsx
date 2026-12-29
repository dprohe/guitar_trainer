import { useEffect, useRef, useState } from 'react'
import { copyFile, type Copy } from '../data/songFiles'
import type { ComputerLink } from '../data/sync'
import { useBack } from './back'
import { useKeepAwake } from './device'
import { fileStore } from './files'
import { errorText, repository } from './services'

export interface CopyResult {
  copied: number
  /** What went wrong, if anything */
  problems: string[]
}

const megabytes = (bytes: number) => (bytes < 100_000 ? 'under 0.1 MB' : `${(bytes / 1e6).toFixed(bytes < 1e8 ? 1 : 0)} MB`)
const total = (copies: readonly Copy[]) => copies.reduce((sum, c) => sum + c.size, 0)
const GROUPS = [{ to: 'phone', title: 'To this phone' }, { to: 'computer', title: 'To the computer' }] as const

/** On the phone, after syncing: offers the song files that one of the two devices does not have. */
export function CopyFiles({ link, copies, onDone }: { link: ComputerLink; copies: Copy[]; onDone: (result: CopyResult) => void }) {
  const [chosen, setChosen] = useState(() => new Set(copies))
  /** While copying: the file on its way and the bytes so far, of all files */
  const [now, setNow] = useState<{ title: string; number: number; bytes: number }>()
  const [stopping, setStopping] = useState(false)
  const stopped = useRef(false)
  const started = useRef(false)
  useKeepAwake(now !== undefined)

  // Also when another screen is opened. The computer should not be left waiting.
  useEffect(() => {
    stopped.current = false
    return () => {
      stopped.current = true
      // Not at once: while developing, React closes and opens every screen once more.
      setTimeout(() => { if (stopped.current && !started.current) void link.bye(0).catch(() => undefined) })
    }
  }, [link])

  const list = copies.filter((c) => chosen.has(c))
  const finish = (result: CopyResult) => {
    started.current = true
    link.bye(result.copied).catch(() => undefined).finally(() => onDone(result))
  }
  const start = async () => {
    started.current = true
    const problems: string[] = []
    let copied = 0
    let bytes = 0
    for (const [i, copy] of list.entries()) {
      if (stopped.current) break
      const before = bytes
      setNow({ title: copy.title, number: i + 1, bytes })
      try {
        const complete = await copyFile(repository, fileStore, link, copy, (n) => {
          bytes += n
          setNow({ title: copy.title, number: i + 1, bytes })
          return !stopped.current
        })
        if (complete) copied++
      } catch (e) {
        problems.push(`“${copy.title}” was not copied: ${errorText(e)}`)
        bytes = before + copy.size
        // One bad file is no reason to stop, but a lost connection is.
        if (!(await link.files().then(() => true, () => false))) break
      }
    }
    finish({ copied, problems })
  }
  const stop = () => { stopped.current = true; setStopping(true) }
  const skip = () => finish({ copied: 0, problems: [] })
  useBack(now ? stop : skip)

  if (now) {
    return (
      <section>
        <h2>Copying songs</h2>
        <p role="status">{now.number} of {list.length}: {now.title}</p>
        <progress className="wide" aria-label="Copied" max={total(list)} value={now.bytes} />
        <p className="hint">{megabytes(now.bytes)} of {megabytes(total(list))}. Keep the app open on both devices.</p>
        <button disabled={stopping} onClick={stop}>{stopping ? 'Stopping…' : 'Stop'}</button>
      </section>
    )
  }
  const set = (group: readonly Copy[], on: boolean) => {
    const next = new Set(chosen)
    for (const c of group) if (on) next.add(c); else next.delete(c)
    setChosen(next)
  }
  return (
    <section>
      <h2>Copy songs too?</h2>
      <p>Your progress is synced. These audio and tab files are only on one of the devices.</p>
      {GROUPS.map(({ to, title }) => {
        const group = copies.filter((c) => c.to === to)
        const on = group.filter((c) => chosen.has(c))
        return group.length > 0 && (
          <fieldset key={to}>
            <legend>{title} ({on.length} of {group.length}, {megabytes(total(on))})</legend>
            <div className="row">
              <button onClick={() => set(group, true)}>All</button>
              <button onClick={() => set(group, false)}>None</button>
            </div>
            {group.map((c) => (
              <label key={c.id} className="line">
                <input type="checkbox" checked={chosen.has(c)} onChange={(e) => set([c], e.target.checked)} /> {c.title}
                {' '}<span className="hint">{megabytes(c.size)}</span>
              </label>
            ))}
          </fieldset>
        )
      })}
      <p className="hint">If a song is already on the other device under the same file name, leave it out here and use “Add audio or tab
        files” there.</p>
      <div className="row">
        <button className="primary" disabled={list.length === 0} onClick={() => void start()}>
          Copy {list.length} {list.length === 1 ? 'file' : 'files'}</button>
        <button onClick={skip}>Not now</button>
      </div>
    </section>
  )
}
