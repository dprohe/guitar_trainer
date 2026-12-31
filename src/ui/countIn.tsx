import { useSyncExternalStore } from 'react'
import { repository } from './services'

/** A number to choose from a list, kept for each device */
class Choice {
  private readonly watchers = new Set<() => void>()
  constructor(private readonly key: string, private value: number, readonly all: readonly number[]) {}

  readonly now = () => this.value
  readonly watch = (watcher: () => void) => {
    this.watchers.add(watcher)
    return () => { this.watchers.delete(watcher) }
  }
  private set(next: number) {
    this.value = next
    for (const watcher of [...this.watchers]) watcher()
  }
  async load(): Promise<void> {
    const saved = await repository.localSetting<unknown>(this.key, this.value)
    if (typeof saved === 'number' && this.all.includes(saved)) this.set(saved)
  }
  change(next: number): void {
    this.set(next)
    repository.saveLocalSetting(this.key, next).catch(console.error)
  }
}

/** Bars of clicks after pressing Play, to get from the computer to the instrument */
const bars = new Choice('countInBars', 1, [1, 2, 3, 4, 6, 8])
/** The same in seconds, for recordings, whose tempo is not known */
const seconds = new Choice('startWait', 0, [0, 2, 3, 5, 8, 10, 15, 20])

export const countInBars = bars.now
export const startWait = seconds.now
export const loadCountIn = () => Promise.all([bars.load(), seconds.load()])

function Picker({ choice, label, text }: { choice: Choice; label: string; text: (n: number) => string }) {
  const now = useSyncExternalStore(choice.watch, choice.now)
  return (
    <label>{label}{' '}
      <select value={now} onChange={(e) => {
        choice.change(Number(e.target.value))
        e.target.blur() // gives the keys back to the player
      }}>
        {choice.all.map((n) => <option key={n} value={n}>{text(n)}</option>)}
      </select>
    </label>
  )
}
export const CountInLength = () => <Picker choice={bars} label="Count-in length" text={(n) => (n === 1 ? '1 bar' : `${n} bars`)} />
export const StartWait = () => <Picker choice={seconds} label="Wait before starting" text={(n) => (n === 0 ? 'None' : `${n} s`)} />

/** The beat of a count-in, and how many bars are still to come. `left` is the number of beats that are left, and 0 shows nothing. */
export function Countdown({ left, beatsPerBar }: { left: number; beatsPerBar: number }) {
  if (left <= 0) return null
  const more = Math.ceil(left / beatsPerBar) - 1
  return <><strong className="count">{beatsPerBar - ((left - 1) % beatsPerBar)}</strong>{more > 0 && <span className="hint"> and {more} more {more === 1 ? 'bar' : 'bars'}</span>}</>
}
