import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { makeCode, readCode } from '../core/sync/code'
import {
  joinProfiles, makeSnapshot, mergeTables, readSnapshot, unknownProfiles, type ProfileRow, type Tables,
} from '../core/sync/merge'
import { dayKey } from '../core/stats/stats'
import type { Received } from '../data/repository'
import { listFiles, possibleCopies, type Copy } from '../data/songFiles'
import { answerPhone, ComputerLink } from '../data/sync'
import { CopyFiles, type CopyResult } from './CopyFiles'
import { fileStore, tidyCopies } from './files'
import { errorText, repository } from './services'
import { isPhone, postTo, saveFile } from './syncDevice'

const count = (n: number, one: string, many: string) => `${n} new ${n === 1 ? one : many}`
const describe = ({ results, songs }: Received) => (results + songs === 0
  ? 'This device already had everything.'
  : `This device received ${count(results, 'result', 'results')}${songs ? ` and ${count(songs, 'or changed song or lick', 'or changed songs and licks')}` : ''}.`)

/** Data from elsewhere, waiting to be combined with what is here */
interface Waiting {
  mine: Tables
  theirs: Tables
  /** The computer, unless this came from a file */
  link?: ComputerLink
}

export function SyncScreen({ onChange }: { onChange: () => Promise<void> }) {
  const [waiting, setWaiting] = useState<Waiting>()
  /** Song files that could follow, on the phone */
  const [copying, setCopying] = useState<{ link: ComputerLink; copies: Copy[] }>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
    } catch (e) {
      setWaiting(undefined)
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const received = async (news: Received) => {
    setMessage(`Done. ${describe(news)}`)
    await onChange()
  }
  const combine = async ({ theirs, link }: Waiting, mine: Tables) => {
    await link?.send(mine)
    // Includes which profiles belong together.
    await received(await repository.receive(mergeTables(theirs, mine)))
    setWaiting(undefined)
    await tidyCopies()
    if (!link?.canCopy) return
    const computer = await link.files()
    const copies = await possibleCopies(repository, await listFiles(repository, fileStore), computer)
    if (copies.length > 0) setCopying({ link, copies })
    else await link.bye(0)
  }
  const copied = ({ copied: n, problems }: CopyResult) => {
    setCopying(undefined)
    if (n > 0) setMessage(`Done. Copied ${n} ${n === 1 ? 'file' : 'files'}.`)
    setError(problems.join(' '))
  }
  /** Asks who is who only when both sides have someone the other has never seen. */
  const begin = async (next: Omit<Waiting, 'mine'>) => {
    const mine = await repository.allTables()
    const unknown = unknownProfiles(mine, next.theirs)
    if (unknown.mine.length > 0 && unknown.theirs.length > 0) setWaiting({ mine, ...next })
    else await combine({ mine, ...next }, mine)
  }

  const save = () => run(async () => {
    const now = Date.now()
    const text = JSON.stringify(makeSnapshot(await repository.allTables(), now))
    if (await saveFile(`Guitar Trainer ${dayKey(now)}.json`, new Blob([text], { type: 'application/json' })) && isPhone()) setMessage('Saved.')
  })
  const load = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // So that the same file can be chosen again.
    event.target.value = ''
    if (!file) return
    void run(async () => {
      let data: unknown
      try {
        data = JSON.parse(await file.text())
      } catch {
        data = null
      }
      await begin({ theirs: readSnapshot(data).tables })
    })
  }

  if (waiting) {
    return <WhoIsWho {...unknownProfiles(waiting.mine, waiting.theirs)} busy={busy} onCancel={() => setWaiting(undefined)}
      onDone={(pairs) => void run(() => combine(waiting, pairs.reduce(
        (tables, [a, b]) => joinProfiles(tables, a, b, Date.now()), waiting.mine)))} />
  }
  if (copying) return <CopyFiles {...copying} onDone={copied} />
  return (
    <>
      {error && <p role="alert" className="error">{error}</p>}
      {message && <p role="status">{message}</p>}
      {window.desktop && <Computer onReceived={(news) => void received(news)}
        onCopied={(n) => setMessage(`Done. Copied ${n} ${n === 1 ? 'file' : 'files'}. Those from the phone are in the folder “Guitar Trainer” inside Music.`)} onError={setError} onStart={() => { setError(''); setMessage('') }} />}
      {isPhone() && (
        <PhoneForm busy={busy} onCode={(code, address) => void run(async () => {
          const link = new ComputerLink(code, postTo(address))
          await begin({ theirs: await link.tables(), link })
        })} />
      )}
      <section>
        <h2>Use a file</h2>
        <p>Save all progress to a file, as a backup or to move it by USB or an online drive. Loading a file adds what is in
          it. What you deleted stays deleted.</p>
        <div className="row">
          <button disabled={busy} onClick={() => void save()}>Save to a file</button>
          <button disabled={busy} onClick={() => fileInput.current?.click()}>Load from a file</button>
          <input ref={fileInput} type="file" hidden onChange={load} />
        </div>
      </section>
      <p className="hint">Results, tempos, songs, sections, setlists and your own patterns are combined. After syncing with
        your phone, you can also copy audio and tab files. A saved file does not hold those: add them on the other device with
        “Add audio or tab files”, and songs with the same file name find them.</p>
    </>
  )
}

function Computer({ onReceived, onCopied, onError, onStart }: {
  onReceived: (news: Received) => void
  onCopied: (files: number) => void
  onError: (text: string) => void
  onStart: () => void
}) {
  /** One code for each address of this computer */
  const [codes, setCodes] = useState<string[]>()
  const [chosen, setChosen] = useState(0)
  const use = useRef<(index: number) => void>(() => undefined)
  const running = useRef(false)
  /** Set once progress is synced and song files may follow; holds the title of the one on its way */
  const [following, setFollowing] = useState<string>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const stop = () => {
    running.current = false
    clearTimeout(timer.current)
    setCodes(undefined)
    setFollowing(undefined)
    void window.desktop!.stopSync()
  }
  useEffect(() => () => {
    clearTimeout(timer.current)
    if (running.current) void window.desktop!.stopSync()
  }, [])
  // Nobody should be able to connect to a computer that was left waiting.
  const wait = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(stop, 10 * 60_000)
  }

  const start = async () => {
    onStart()
    const random = crypto.getRandomValues(new Uint32Array(1))[0]! >>> 8
    const answers = new Map<string, ReturnType<typeof answerPhone>>()
    let current = ''
    try {
      running.current = true
      const addresses = await window.desktop!.startSync((bytes) => answers.get(current)?.(bytes) ?? Promise.resolve(null))
      if (addresses.length === 0) throw new Error('This computer is not connected to a home network.')
      if (!running.current) return
      const all = addresses.map((address) => makeCode(address, random))
      for (const code of all) {
        answers.set(code, answerPhone(repository, code, {
          received: (news, more) => {
            if (more) { wait(); setFollowing('') } else stop()
            onReceived(news)
          },
          tooManyGuesses: () => { stop(); onError('Too many wrong codes were tried. Start again for a new one.') },
          copying: (id) => {
            wait()
            void repository.usedFiles().then((used) => { if (running.current) setFollowing(used.get(id)?.title ?? '') })
          },
          finished: (files) => { stop(); if (files > 0) onCopied(files) },
        }, fileStore))
      }
      use.current = (index) => { current = all[index]! }
      use.current(0)
      setChosen(0)
      setCodes(all)
      wait()
    } catch (e) {
      stop()
      onError(/EADDRINUSE/.test(errorText(e)) ? 'Another program is using the connection that syncing needs (port 41739).' : errorText(e))
    }
  }

  return (
    <section>
      <h2>Sync with your phone</h2>
      {!codes ? (
        <>
          <p>Combines the progress on both. The phone has to be on the same Wi-Fi or network as this computer.</p>
          <button className="primary" onClick={() => void start()}>Show a code</button>
          <p className="hint">{window.desktop?.isMac
            ? 'The first time, your Mac may ask whether to accept incoming network connections. Choose Allow.'
            : `The first time, Windows may ask whether to allow this app on your network. If your Wi-Fi is set up as a
              public network in Windows, public networks have to be ticked too.`}</p>
        </>
      ) : following !== undefined ? (
        <>
          <p data-testid="following">{following ? `Copying “${following}”…` : 'Progress is synced. You can choose on the phone which songs to copy.'}</p>
          <button onClick={stop}>Stop</button>
        </>
      ) : (
        <>
          <p>On your phone, open the menu, choose <strong>Sync or back up</strong> and enter:</p>
          <p className="sync-code" data-testid="code">{codes[chosen]}</p>
          <p role="status">Waiting for the phone…</p>
          <div className="row">
            <button onClick={stop}>Cancel</button>
            {codes.length > 1 && (
              <button onClick={() => { const next = (chosen + 1) % codes.length; use.current(next); setChosen(next) }}>
                Phone can’t connect? Try another code ({chosen + 1} of {codes.length})</button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function PhoneForm({ busy, onCode }: { busy: boolean; onCode: (code: string, address: string) => void }) {
  const [typed, setTyped] = useState('')
  const [wrong, setWrong] = useState(false)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const read = readCode(typed)
    setWrong(!read)
    if (read) onCode(read.code, read.address)
  }
  return (
    <section>
      <h2>Sync with your computer</h2>
      <p>On the computer, open the menu at the top right, choose <strong>Sync or back up</strong>, then <strong>Show a code</strong>.
        Both have to be on the same Wi-Fi or network.</p>
      <form className="row" onSubmit={submit}>
        <input aria-label="Code" className="sync-code" placeholder="XXXXX-XXXXX" size={11} maxLength={14} value={typed}
          autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} onChange={(e) => setTyped(e.target.value)} />
        <button type="submit" className="primary" disabled={busy}>{busy ? 'Syncing…' : 'Sync'}</button>
      </form>
      {wrong && <p role="alert" className="error">A code has ten letters and digits.</p>}
    </section>
  )
}

function WhoIsWho({ mine, theirs, busy, onCancel, onDone }: {
  mine: ProfileRow[]
  theirs: ProfileRow[]
  busy: boolean
  onCancel: () => void
  onDone: (pairs: [ProfileRow, ProfileRow][]) => void
}) {
  const [choice, setChoice] = useState<Record<string, string>>(() => Object.fromEntries(mine.map((p) =>
    [p.id, (mine.length === 1 && theirs.length === 1 ? theirs[0] : theirs.find((t) => t.name === p.name))?.id ?? ''])))
  return (
    <section>
      <h2>Who is who?</h2>
      <p>These profiles have not been synced before. Choose which ones are the same person.</p>
      {mine.map((p) => (
        <p key={p.id}><label>“{p.name}” on this device is{' '}
          <select value={choice[p.id]} onChange={(e) => setChoice({ ...choice, [p.id]: e.target.value })}>
            {theirs.map((t) => <option key={t.id} value={t.id}>the same as “{t.name}” on the other</option>)}
            <option value="">someone else</option>
          </select></label></p>
      ))}
      <p className="hint">Profiles of the same person become one, which cannot be undone. It keeps the name of the older profile.</p>
      <div className="row">
        <button className="primary" disabled={busy} onClick={() => onDone(mine.flatMap((p) => {
          const other = theirs.find((t) => t.id === choice[p.id])
          return other ? [[p, other] as [ProfileRow, ProfileRow]] : []
        }))}>{busy ? 'Syncing…' : 'Continue'}</button>
        <button disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </section>
  )
}
