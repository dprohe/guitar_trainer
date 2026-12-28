import type { NoteEvent } from '../core/events'
import { Scheduler } from './scheduler'
import { renderNote, type Tone } from './tones'

const TICK_MS = 100
/** Small delay so the first notes are never scheduled in the past */
const START_DELAY = 0.08
const FADE = 0.06
/** Leaves room for several notes at once; see TARGET_LOUDNESS in tones.ts */
const NOTE_GAIN = 0.93

export interface Playback {
  /** performance.now() time at which the last note is heard */
  lastOnset: number
  /** performance.now() time at which the last note has finished */
  end: number
}

export class AudioEngine {
  private readonly buffers = new Map<string, AudioBuffer>()
  private readonly master: GainNode
  private readonly active = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>()
  private readonly scheduler: Scheduler<NoteEvent>
  private timer: ReturnType<typeof setInterval> | undefined
  private secondsPerBeat = 0.5
  private request = 0
  private tone: Tone = 'pluck'

  constructor(private readonly context: AudioContext = new AudioContext()) {
    const limiter = context.createDynamicsCompressor()
    this.master = context.createGain()
    this.master.connect(limiter).connect(context.destination)
    this.scheduler = new Scheduler(() => context.currentTime, (e, when) => this.pluck(e, when))
  }

  setVolume(volume: number): void {
    this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.01)
  }

  /** Applies from the next play(); anything sounding now is stopped. */
  setTone(tone: Tone): void {
    if (tone === this.tone) return
    this.stop()
    this.tone = tone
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

    const heardAt = (beat: number) =>
      performance.now() + (START_DELAY + beat * this.secondsPerBeat + (this.context.outputLatency || 0)) * 1000
    return {
      lastOnset: heardAt(Math.max(0, ...events.map((e) => e.beat))),
      end: heardAt(Math.max(0, ...events.map((e) => e.beat + e.duration))),
    }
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
    const key = `${this.tone}/${midi}`
    let buffer = this.buffers.get(key)
    if (!buffer) {
      const samples = renderNote(this.tone, midi, this.context.sampleRate)
      buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate)
      buffer.copyToChannel(samples, 0)
      this.buffers.set(key, buffer)
    }
    return buffer
  }

  private pluck(event: NoteEvent, when: number): void {
    const source = this.context.createBufferSource()
    const gain = this.context.createGain()
    source.buffer = this.buffer(event.midi)
    source.connect(gain).connect(this.master)
    const end = when + event.duration * this.secondsPerBeat
    gain.gain.setValueAtTime(NOTE_GAIN, when)
    gain.gain.setTargetAtTime(0, end, FADE / 3)
    source.start(when)
    source.stop(end + FADE * 3)
    const voice = { source, gain }
    this.active.add(voice)
    source.onended = () => this.active.delete(voice)
  }
}
