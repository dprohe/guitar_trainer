import { useSyncExternalStore } from 'react'
import { readRelease, readStroke, type Stroke } from '../core/technique/midiKit'

export interface MidiState {
  /** 'missing' means that this device cannot do it at all */
  status: 'off' | 'asking' | 'ready' | 'refused' | 'missing'
  devices: readonly string[]
}
/** `at` is on the clock of performance.now() */
export type TimedStroke = Stroke & { at: number }

const LOG = 80

/** Listens to every MIDI device that is connected, also when it is plugged in later. */
class MidiInput {
  state: MidiState = { status: 'off', devices: [] }
  private readonly log: string[] = []
  private access: MIDIAccess | undefined
  private readonly watchers = new Set<() => void>()
  private readonly listeners = new Set<(s: TimedStroke) => void>()
  private readonly releases = new Set<(note: number) => void>()

  async connect(): Promise<void> {
    if (this.state.status === 'asking' || this.state.status === 'ready') return
    if (!('requestMIDIAccess' in navigator)) return this.change({ status: 'missing', devices: [] })
    this.change({ status: 'asking', devices: [] })
    try {
      this.access = await navigator.requestMIDIAccess()
      this.access.onstatechange = () => this.attach()
      this.attach()
    } catch (e) {
      this.note(`Refused: ${String(e)}`)
      this.change({ status: 'refused', devices: [] })
    }
  }

  onStroke(listener: (s: TimedStroke) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  onRelease(listener: (note: number) => void): () => void {
    this.releases.add(listener)
    return () => { this.releases.delete(listener) }
  }

  watch = (watcher: () => void) => {
    this.watchers.add(watcher)
    return () => { this.watchers.delete(watcher) }
  }

  /** The latest messages, to find out what a kit does */
  get messages(): string { return this.log.join('\n') }

  private attach(): void {
    const inputs = [...this.access!.inputs.values()].filter((i) => i.state === 'connected')
    for (const input of inputs) input.onmidimessage = (e) => this.receive(e)
    const devices = inputs.map((i) => i.name ?? 'Unnamed device')
    if (this.state.status === 'ready' && devices.join() === this.state.devices.join()) return
    this.note(`Devices: ${devices.join(', ') || 'none'}`)
    this.change({ status: 'ready', devices })
  }

  private receive({ data, timeStamp }: MIDIMessageEvent): void {
    // Some devices say several times a second that they are still there.
    if (!data || data[0]! >= 0xf8) return
    this.note(`${Math.round(timeStamp)} ms: ${[...data].join(' ')}`)
    const stroke = readStroke(data)
    if (stroke) for (const listener of [...this.listeners]) listener({ ...stroke, at: timeStamp })
    const released = readRelease(data)
    if (released !== null) for (const listener of [...this.releases]) listener(released)
  }

  private note(line: string): void {
    this.log.push(line)
    if (this.log.length > LOG) this.log.shift()
  }

  private change(state: MidiState): void {
    this.state = state
    for (const watcher of [...this.watchers]) watcher()
  }
}

export const midi = new MidiInput()
export const useMidi = () => useSyncExternalStore(midi.watch, () => midi.state)
