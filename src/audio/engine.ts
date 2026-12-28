import type { NoteEvent } from '../core/events'
import { renderPluck } from './pluck'
import { Scheduler } from './scheduler'

const TICK_MS = 100
/** Small delay so the first notes are never scheduled in the past */
const START_DELAY = 0.08
const FADE = 0.06

export interface Playback {
  /** performance.now() time at which the last note is heard */
  lastOnset: number
}

export class AudioEngine {
  private readonly buffers = new Map<number, AudioBuffer>()
  private readonly master: GainNode
  private readonly active = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>()
  private readonly scheduler: Scheduler<NoteEvent>
  private timer: ReturnType<typeof setInterval> | undefined
  private secondsPerBeat = 0.5
  private request = 0

  constructor(private readonly context: AudioContext = new AudioContext()) {
    const limiter = context.createDynamicsCompressor()
    this.master = context.createGain()
    this.master.connect(limiter).connect(context.destination)
    this.scheduler = new Scheduler(() => context.currentTime, (e, when) => this.pluck(e, when))
  }

  setVolume(volume: number): void {
    this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.01)
  }

  get lateEvents(): number {
    return this.scheduler.late
  }

  /** Returns null if stop() or another play() happened before sound started. */
  async play(events: readonly NoteEvent[], tempo: number): Promise<Playback | null> {
    this.stop()
    const request = this.request
    if (this.context.state !== 'running') await this.context.resume()
    if (request !== this.request) return null
    for (const e of events) this.buffer(e.midi)

    this.secondsPerBeat = 60 / tempo
    const start = this.context.currentTime + START_DELAY
    this.scheduler.start(events, tempo, start)
    this.timer = setInterval(() => {
      if (!this.scheduler.tick()) clearInterval(this.timer)
    }, TICK_MS)

    const lastBeat = Math.max(0, ...events.map((e) => e.beat))
    const delay = START_DELAY + lastBeat * this.secondsPerBeat + (this.context.outputLatency || 0)
    return { lastOnset: performance.now() + delay * 1000 }
  }

  stop(): void {
    this.request++
    clearInterval(this.timer)
    this.scheduler.stop()
    const now = this.context.currentTime
    for (const { source, gain } of this.active) {
      gain.gain.cancelScheduledValues(now)
      gain.gain.setTargetAtTime(0, now, 0.01)
      source.stop(now + FADE)
    }
    this.active.clear()
  }

  private buffer(midi: number): AudioBuffer {
    let buffer = this.buffers.get(midi)
    if (!buffer) {
      const samples = renderPluck(midi, this.context.sampleRate)
      buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate)
      buffer.copyToChannel(samples, 0)
      this.buffers.set(midi, buffer)
    }
    return buffer
  }

  private pluck(event: NoteEvent, when: number): void {
    const source = this.context.createBufferSource()
    const gain = this.context.createGain()
    source.buffer = this.buffer(event.midi)
    source.connect(gain).connect(this.master)
    const end = when + event.duration * this.secondsPerBeat
    gain.gain.setValueAtTime(0.3, when)
    gain.gain.setTargetAtTime(0, end, FADE / 3)
    source.start(when)
    source.stop(end + FADE * 3)
    const voice = { source, gain }
    this.active.add(voice)
    source.onended = () => this.active.delete(voice)
  }
}
